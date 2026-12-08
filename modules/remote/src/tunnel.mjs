/**
 * cloudflared 隧道守护进程。
 *
 * quick 模式：免 Cloudflare 账号，临时域名，URL 变化即重新分发链接；
 * named 模式：固定域名，隧道 token 支持由 refreshCommand 动态取最新值（token 自动续期），
 *             token 变化时重启 connector 使其生效。
 */
import { exec, execFile, spawn } from 'node:child_process'
import { closeSync, existsSync, openSync, readFile } from 'node:fs'
import { chmod, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'
import { ensureDir, httpRequest, readJson, sleep, writeJsonAtomic } from './util.mjs'

const execAsync = promisify(exec)
const execFileAsync = promisify(execFile)
// Quick Tunnel 分配的临时域名始终是带连字符的多词子域（如 foo-bar-baz-qux.trycloudflare.com），
// 必须排除 cloudflared 报错日志里的 https://api.trycloudflare.com/tunnel，防止把 API 域名当成隧道地址！
const URL_RE = /https:\/\/[a-z0-9]+(?:-[a-z0-9]+)+\.trycloudflare\.com/giu
const METRICS_RE = /Starting metrics server on\s+((?:127\.0\.0\.1|localhost|\[::1\]):\d+)\/metrics/giu
const FAKE_IP_RE = /\b198\.1[89]\.\d{1,3}\.\d{1,3}\b/u
const QUIC_FAIL_LINE_RE = /(?:failed to dial a quic connection|unable to establish connection with cloudflare edge|quic.*(?:timeout|deadline exceeded|no recent network activity|handshake)|no recent network activity)/iu
const RATE_LIMIT_RE = /(?:provisioning\s+failed\s+with\s+status\s+429|status\s+429\b|429\s+Too\s+Many\s+Requests|rate\s*limit(?:ed)?)/iu
const LOCAL_NETWORK_ERROR_RE = /(?:ENOTFOUND|EAI_AGAIN|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|UND_ERR_CONNECT_TIMEOUT|UND_ERR_SOCKET|before secure TLS connection|socket disconnected|abort(?:ed)?|fetch failed)/iu

/** 从 cloudflared 日志中提取本地 metrics 地址（如 127.0.0.1:20241）。 */
export function parseMetricsOrigin(text) {
  const raw = String(text ?? '')
  if (!raw) return null
  const matches = [...raw.matchAll(METRICS_RE)]
  return matches.length > 0 ? matches[matches.length - 1][1] : null
}

/** 判断公网回环探活报错是否属于本机网络/DNS/TLS/代理层面问题（而非 Cloudflare 边缘明确返回的死隧道状态）。 */
export function isLocalNetworkHealthError(error) {
  const msg = String(error?.message ?? error ?? '')
  if (!msg) return false
  if (/^HTTP \d{3}\b/u.test(msg)) return false
  return LOCAL_NETWORK_ERROR_RE.test(msg)
}

/** 探测 cloudflared 本地 /ready 端点：直接反映到 Cloudflare 边缘的真实连接健康度，不受本机 DNS/代理回环干扰。 */
export async function probeCloudflaredReady(metricsOrigin, timeoutMs = 3000) {
  if (!metricsOrigin) return { reachable: false, ready: false }
  try {
    const response = await httpRequest(`http://${metricsOrigin}/ready`, { timeoutMs })
    let readyConnections = null
    try {
      const parsed = JSON.parse(response.body.toString('utf8'))
      if (typeof parsed?.readyConnections === 'number') readyConnections = parsed.readyConnections
    } catch {}
    const ready = response.status === 200 && (readyConnections === null || readyConnections > 0)
    return { reachable: true, ready, status: response.status, readyConnections }
  } catch {
    return { reachable: false, ready: false }
  }
}

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

/** 检测 cloudflared 日志中是否出现 198.18.0.0/15（常见 VPN/TUN Fake-IP 保留网段）拦截特征。 */
export function detectFakeIpInterception(text) {
  return FAKE_IP_RE.test(String(text ?? ''))
}

/** 按行统计日志中 QUIC 建连失败次数（单行最多计一次）。 */
export function countQuicFailures(text) {
  const raw = String(text ?? '')
  if (!raw) return 0
  return raw.split(/\r?\n/u).filter((line) => QUIC_FAIL_LINE_RE.test(line)).length
}

/** 检测 cloudflared 日志中是否命中 Cloudflare Quick Tunnel 429 限流。 */
export function detectRateLimitError(text) {
  return RATE_LIMIT_RE.test(String(text ?? ''))
}

/** 从本次 cloudflared 日志尾部提炼可读的故障原因，避免只报笼统的“等待 URL 超时”。 */
export function summarizeTunnelLogError(text, { protocol = 'http2', timeoutMs = 45_000, logPath = '' } = {}) {
  const raw = String(text ?? '')
  const rateLimited = detectRateLimitError(raw)
  const fakeIp = detectFakeIpInterception(raw)
  const quicFails = countQuicFailures(raw)
  const errLines = raw
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter((line) => /\bERR\b|\bFTL\b|failed|error|timeout|unauthorized|429/iu.test(line))
  const lastErr = errLines.length > 0 ? errLines[errLines.length - 1].slice(0, 220) : ''

  if (rateLimited) {
    return 'Cloudflare 临时隧道限流（HTTP 429）：当前出口 IP / 代理节点短时间内创建隧道过于频繁，已自动放缓重试间隔；建议切换代理节点或等待 1~2 分钟后再点「重启映射」（或改用固定 Named Tunnel）'
  }
  if (fakeIp) {
    if (protocol === 'http2') {
      return `cloudflared 建连超时：检测到 198.18.x（Fake-IP/VPN 透明代理）拦截，已自动切换 HTTP/2 仍无法直连，请将 cloudflared 设为直连或绕过 TUN 代理`
    }
    return `cloudflared QUIC 建连超时：检测到 198.18.x（Fake-IP/VPN 透明代理）拦截，正在切换 HTTP/2 重试`
  }
  if (quicFails > 0) {
    if (protocol === 'http2') {
      return `cloudflared 建连超时（已切换 HTTP/2 仍未成功）：${lastErr || '请检查本机网络或代理设置'}`
    }
    return `cloudflared QUIC 建连超时（UDP 7844 可能被防火墙或代理拦截），正在切换 HTTP/2 重试`
  }
  if (lastErr) {
    return `等待 cloudflared URL 超时（${timeoutMs}ms）：${lastErr}`
  }
  return `等待 cloudflared URL 超时（${timeoutMs}ms）${logPath ? `，见 ${logPath}` : ''}`
}

export function cloudflaredBinaryName(platform = process.platform) {
  return platform === 'win32' ? 'cloudflared.exe' : 'cloudflared'
}

export function cloudflaredAssetName(platform = process.platform, arch = process.arch) {
  if (platform === 'linux') {
    if (arch === 'x64') return { asset: 'cloudflared-linux-amd64', archive: false }
    if (arch === 'arm64') return { asset: 'cloudflared-linux-arm64', archive: false }
    if (arch === 'arm') return { asset: 'cloudflared-linux-arm', archive: false }
    if (arch === 'ia32') return { asset: 'cloudflared-linux-386', archive: false }
  }
  if (platform === 'darwin') {
    if (arch === 'arm64') return { asset: 'cloudflared-darwin-arm64.tgz', archive: true }
    if (arch === 'x64') return { asset: 'cloudflared-darwin-amd64.tgz', archive: true }
  }
  if (platform === 'win32') {
    if (arch === 'x64' || arch === 'arm64') return { asset: 'cloudflared-windows-amd64.exe', archive: false }
    if (arch === 'ia32') return { asset: 'cloudflared-windows-386.exe', archive: false }
  }
  return null
}

function systemCloudflaredCandidates(platform = process.platform, env = process.env) {
  if (platform === 'darwin') {
    return ['/opt/homebrew/bin/cloudflared', '/usr/local/bin/cloudflared', '/usr/bin/cloudflared']
  }
  if (platform === 'linux') {
    return ['/usr/local/bin/cloudflared', '/usr/bin/cloudflared']
  }
  if (platform === 'win32') {
    const pf = env.ProgramFiles || 'C:\\Program Files'
    const pf86 = env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)'
    const list = [
      join(pf, 'cloudflared', 'cloudflared.exe'),
      join(pf86, 'cloudflared', 'cloudflared.exe'),
    ]
    if (env.LOCALAPPDATA) list.push(join(env.LOCALAPPDATA, 'cloudflared', 'cloudflared.exe'))
    return list
  }
  return []
}

async function isRunnableBinary(cmd) {
  try {
    await execFileAsync(cmd, ['--version'], { timeout: 5_000, windowsHide: true })
    return true
  } catch {
    return false
  }
}

export function cloudflaredDownloadUrls(asset, source = 'mirror') {
  const direct = `https://github.com/cloudflare/cloudflared/releases/latest/download/${asset}`
  const mirrors = [
    `https://cdn.gh-proxy.com/${direct}`,
    `https://hk.gh-proxy.com/${direct}`,
    `https://gh-proxy.com/${direct}`,
    `https://ghfast.top/${direct}`,
    `https://v6.gh-proxy.com/${direct}`,
  ]
  if (source === 'official') return [direct]
  if (source === 'mirror') return mirrors
  return [...mirrors, direct]
}

/** 读取环境变量或 macOS 系统代理（scutil --proxy），让 Electron GUI 进程也能走系统代理。 */
export async function detectSystemProxy(platform = process.platform, env = process.env) {
  const fromEnv = env.HTTPS_PROXY || env.https_proxy || env.ALL_PROXY || env.all_proxy || env.HTTP_PROXY || env.http_proxy
  if (fromEnv && String(fromEnv).trim()) return String(fromEnv).trim()
  if (platform === 'darwin') {
    try {
      const { stdout } = await execFileAsync('/usr/sbin/scutil', ['--proxy'], { timeout: 3_000 })
      const text = String(stdout ?? '')
      const pick = (key) => new RegExp(`\\b${key}\\s*:\\s*([^\\s\\n]+)`).exec(text)?.[1] ?? ''
      if (pick('HTTPSEnable') === '1' && pick('HTTPSProxy') && pick('HTTPSPort')) {
        return `http://${pick('HTTPSProxy')}:${pick('HTTPSPort')}`
      }
      if (pick('HTTPEnable') === '1' && pick('HTTPProxy') && pick('HTTPPort')) {
        return `http://${pick('HTTPProxy')}:${pick('HTTPPort')}`
      }
      if (pick('SOCKSEnable') === '1' && pick('SOCKSProxy') && pick('SOCKSPort')) {
        return `socks5h://${pick('SOCKSProxy')}:${pick('SOCKSPort')}`
      }
    } catch {}
  } else if (platform === 'win32') {
    try {
      const { stdout: enOut } = await execFileAsync(
        'reg.exe',
        ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings', '/v', 'ProxyEnable'],
        { timeout: 3_000, windowsHide: true },
      )
      if (/ProxyEnable\s+REG_DWORD\s+0x1\b/i.test(String(enOut ?? ''))) {
        const { stdout: srvOut } = await execFileAsync(
          'reg.exe',
          ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings', '/v', 'ProxyServer'],
          { timeout: 3_000, windowsHide: true },
        )
        const match = /ProxyServer\s+REG_SZ\s+([^\r\n]+)/i.exec(String(srvOut ?? ''))
        const rawSrv = match ? match[1].trim() : ''
        if (rawSrv) {
          const picked = rawSrv.includes('=')
            ? (rawSrv.split(';').map(s => s.trim()).find(s => /^https=/i.test(s)) || rawSrv.split(';')[0] || '').replace(/^[a-z]+=/i, '')
            : rawSrv
          if (picked) return /^https?:\/\/|^socks/i.test(picked) ? picked : `http://${picked}`
        }
      }
    } catch {}
  }
  return null
}

/** 仅检测本机是否已有可用 cloudflared（不触发任何下载）。 */
export async function findInstalledCloudflared({ configured = 'cloudflared', home } = {}) {
  const defaultName = cloudflaredBinaryName()
  const preferred = String(configured || defaultName).trim() || defaultName
  if (await isRunnableBinary(preferred)) return preferred
  if (preferred !== defaultName && (await isRunnableBinary(defaultName))) return defaultName

  for (const candidate of systemCloudflaredCandidates()) {
    if (existsSync(candidate) && (await isRunnableBinary(candidate))) return candidate
  }

  if (home) {
    const localBin = join(home, 'bin', defaultName)
    if (existsSync(localBin) && (await isRunnableBinary(localBin))) return localBin
  }
  return null
}

async function downloadToFile(url, destPath, { proxy = null, maxTimeSec = 180 } = {}) {
  const curlBin = process.platform === 'win32'
    ? 'curl.exe'
    : (existsSync('/usr/bin/curl') ? '/usr/bin/curl' : 'curl')
  const curlArgs = [
    '-fsSL',
    '--connect-timeout', '10',
    '--speed-limit', '10240',
    '--speed-time', '18',
    '--max-time', String(maxTimeSec),
  ]
  if (proxy) curlArgs.push('-x', proxy)
  curlArgs.push('-o', destPath, url)
  try {
    await execFileAsync(curlBin, curlArgs, { timeout: (maxTimeSec + 10) * 1000, windowsHide: true })
    const info = await stat(destPath).catch(() => null)
    if (info && info.size > 100_000) return
    throw new Error(`下载文件不完整 (${info?.size ?? 0} bytes)`)
  } catch (curlError) {
    await rm(destPath, { force: true }).catch(() => {})
    // 只有宿主机根本没有 curl 时才回退 Node fetch；网络错误直接暴露给上层切换镜像源，避免重复干等超时
    if (curlError?.code !== 'ENOENT') {
      const detail = String(curlError?.stderr || curlError?.message || curlError).trim().split('\n').pop()
      throw new Error(detail || 'curl 下载失败')
    }
    const response = await fetch(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(maxTimeSec * 1000),
    })
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`)
    }
    const bytes = Buffer.from(await response.arrayBuffer())
    if (bytes.length <= 100_000) {
      throw new Error(`下载文件不完整 (${bytes.length} bytes)`)
    }
    await writeFile(destPath, bytes)
  }
}

/**
 * 解析可用的 cloudflared 可执行文件；宿主机未预装时按用户选择的源（`mirror` 国内镜像源 / `official` GitHub 官方源）
 * 自动下载到 `<home>/bin/cloudflared(.exe)`，兼容 Linux / macOS / Windows 三端及 macOS 系统代理。
 */
export async function ensureCloudflaredBinary({
  configured = 'cloudflared',
  home,
  source = 'mirror',
  allowAutoInstall = true,
  logger,
} = {}) {
  const existing = await findInstalledCloudflared({ configured, home })
  if (existing) return existing

  const defaultName = cloudflaredBinaryName()
  const preferred = String(configured || defaultName).trim() || defaultName
  if (!allowAutoInstall || process.env.DSH_REMOTE_AUTO_INSTALL_CLOUDFLARED === '0') return preferred

  const spec = cloudflaredAssetName()
  if (!spec) {
    throw new Error(`未找到 cloudflared 且当前平台暂不支持自动下载 (${process.platform}/${process.arch})`)
  }
  const binDir = join(home, 'bin')
  const localBin = join(binDir, defaultName)
  ensureDir(binDir)
  const normalizedSource = source === 'official' ? 'official' : (source === 'auto' ? 'auto' : 'mirror')
  const urls = cloudflaredDownloadUrls(spec.asset, normalizedSource)
  const systemProxy = await detectSystemProxy()
  const tmpDownload = `${localBin}.${process.pid}.${Date.now()}.${spec.archive ? 'tgz' : 'tmp'}`
  let downloadedUrl = null
  const errors = []
  for (const url of urls) {
    // 官方源优先走系统代理（若存在），国内镜像源优先直连（失败后再尝试系统代理）
    const proxyPlans = normalizedSource === 'official'
      ? (systemProxy ? [systemProxy, null] : [null])
      : (systemProxy ? [null, systemProxy] : [null])
    for (const proxy of proxyPlans) {
      logger?.info?.('cloudflared not found; downloading automatically', {
        url,
        source: normalizedSource,
        proxy: proxy ? 'system' : 'direct',
        target: localBin,
      })
      try {
        await downloadToFile(url, tmpDownload, { proxy, maxTimeSec: 180 })
        downloadedUrl = url
        break
      } catch (error) {
        errors.push(`${url}${proxy ? ' (proxy)' : ''} -> ${String(error?.message ?? error).slice(0, 120)}`)
        await rm(tmpDownload, { force: true }).catch(() => {})
      }
    }
    if (downloadedUrl) break
  }
  if (!downloadedUrl) {
    const label = normalizedSource === 'official' ? 'GitHub 官方源' : '国内镜像源'
    throw new Error(`从${label}下载 cloudflared 失败（可尝试切换另一个下载源）：${errors.slice(0, 3).join(' | ')}`)
  }
  if (spec.archive) {
    const tarBin = existsSync('/usr/bin/tar') ? '/usr/bin/tar' : 'tar'
    try {
      await execFileAsync(tarBin, ['-xzf', tmpDownload, '-C', binDir], { timeout: 30_000, windowsHide: true })
    } finally {
      await rm(tmpDownload, { force: true }).catch(() => {})
    }
    if (process.platform !== 'win32') {
      await chmod(localBin, 0o755).catch(() => {})
    }
    if (process.platform === 'darwin') {
      await execFileAsync('/usr/bin/xattr', ['-d', 'com.apple.quarantine', localBin], { timeout: 5_000 }).catch(() => {})
    }
  } else {
    if (process.platform !== 'win32') {
      await chmod(tmpDownload, 0o755).catch(() => {})
    } else {
      await rm(localBin, { force: true }).catch(() => {})
    }
    await rename(tmpDownload, localBin)
  }
  if (!(await isRunnableBinary(localBin))) {
    throw new Error(`已下载 cloudflared 至 ${localBin} 但无法执行`)
  }
  logger?.info?.('cloudflared ready', { path: localBin, source: downloadedUrl })
  return localBin
}

export class Tunnel {
  constructor({ config, logger, onUrl = () => {}, onState = () => {} }) {
    this.config = config
    this.logger = logger
    this.onUrl = onUrl
    this.onState = onState
    this.child = null
    this.currentUrl = null
    this.state = 'idle'
    this.failures = 0
    this.restarts = 0
    this.lastError = null
    this.stopped = false
    this.restartTimer = null
    this.healthTimer = null
    this.tokenRefreshAt = 0
    this.token = config.public.tunnelToken ?? null
    this.readyWaiters = []
    this.attached = false
    this.owner = null
    this.configuredProtocol = config.public.protocol || 'http2'
    this.activeProtocol = this.configuredProtocol === 'auto' ? null : this.configuredProtocol
    this.pendingRestartDelayMs = null
    this.statePath = join(config.stateDir, 'tunnel.json')
    this.logPath = join(config.logs.dir, 'tunnel.log')
    this.logOffset = 0
    this.metricsOrigin = null
    this.urlAssignedAt = 0
    this.hairpinWarned = false
    this.rateLimitHits = 0
    this.nextRetryAt = 0
  }

  /** 落盘隧道身份，供 relay 重启后 attach；quick 的 URL 只有原进程还活着才有意义。 */
  #persist(extra = {}) {
    try {
      ensureDir(this.config.stateDir)
      writeJsonAtomic(this.statePath, {
        mode: this.config.public.mode,
        protocol: this.activeProtocol || this.configuredProtocol || 'auto',
        port: this.config.listen.port,
        url: this.currentUrl,
        metricsOrigin: this.metricsOrigin,
        // attach 场景没有 child 句柄，真正的 pid 存在 owner 里，否则会写出 pid:null 导致之后无法收隧道
        pid: this.child?.pid ?? this.owner ?? null,
        startedAt: new Date().toISOString(),
        attached: this.attached,
        ...extra,
      })
    } catch (error) {
      this.logger.warn('persist tunnel state failed', { error: String(error?.message ?? error) })
    }
  }

  status() {
    return {
      mode: this.config.public.mode,
      protocol: this.activeProtocol || this.configuredProtocol || 'auto',
      state: this.state,
      url: this.currentUrl,
      hostname: this.config.public.hostname,
      metricsOrigin: this.metricsOrigin,
      pid: this.child?.pid ?? this.owner ?? null,
      attached: this.attached,
      persistAcrossRestart: this.config.tunnel.persistAcrossRestart !== false,
      restarts: this.restarts,
      failures: this.failures,
      rateLimited: this.rateLimitHits > 0,
      nextRetryAt: this.nextRetryAt > Date.now() ? new Date(this.nextRetryAt).toISOString() : null,
      tokenSource: this.config.public.refreshCommand ? 'refreshCommand' : this.token ? 'config' : null,
      lastError: this.lastError,
    }
  }

  async start() {
    this.stopped = false
    const mode = this.config.public.mode
    if (mode === 'none') {
      this.state = 'disabled'
      return null
    }
    if (mode === 'funnel') {
      await this.#startFunnel()
      return this.currentUrl
    }
    if (mode === 'quick' && (await this.#tryAttach())) return this.currentUrl
    await this.#spawn()
    return this.currentUrl
  }

  /** relay 重启后复用仍在运行的 cloudflared，域名保持不变。 */
  async #tryAttach() {
    const saved = readJson(this.statePath, null)
    if (!saved || saved.mode !== 'quick' || !saved.url || !saved.pid) return false
    if (Number(saved.port) !== Number(this.config.listen.port)) return false
    if (!isPidAlive(saved.pid)) return false
    this.currentUrl = saved.url
    this.metricsOrigin = saved.metricsOrigin ?? null
    this.urlAssignedAt = Date.parse(saved.startedAt) || Date.now()
    this.hairpinWarned = false
    this.attached = true
    this.owner = saved.pid
    this.state = 'running'
    this.onState(this.state)

    if (!this.metricsOrigin) {
      const logTail = await readLogTail(this.logPath, 64 * 1024, 0)
      this.metricsOrigin = parseMetricsOrigin(logTail)
    }
    // 优先通过 cloudflared 本地 /ready 验证边缘连接：避免国内 DNS/代理回环探测误杀仍在健康工作的隧道
    const localReady = await probeCloudflaredReady(this.metricsOrigin)
    let healthy = localReady.reachable ? localReady.ready : false
    if (!localReady.reachable) {
      healthy = await probe(`${saved.url}/__dsh/health`)
    }
    if (!healthy) {
      this.logger.warn('existing tunnel process is alive but unhealthy; replacing it', {
        pid: saved.pid,
        url: saved.url,
        metricsOrigin: this.metricsOrigin,
      })
      try {
        process.kill(saved.pid, 'SIGTERM')
      } catch {}
      this.currentUrl = null
      this.metricsOrigin = null
      this.attached = false
      this.owner = null
      await sleep(800)
      return false
    }
    this.logger.info('attached to running cloudflared', {
      pid: saved.pid,
      url: saved.url,
      metricsOrigin: this.metricsOrigin,
      verifiedBy: localReady.reachable ? 'local-ready' : 'public-probe',
    })
    this.#persist()
    this.onUrl(saved.url)
    this.#startHealthLoop()
    return true
  }

  /** Tailscale Funnel：域名固定在 <machine>.<tailnet>.ts.net，relay 重启不影响入口。 */
  async #startFunnel() {
    const dns = await selfDnsName()
    if (!dns) throw new Error('无法从 `tailscale status --json` 读取本机 DNSName')
    this.currentUrl = `https://${dns}`
    this.state = 'starting'
    this.onState(this.state)
    this.logger.info('enabling tailscale funnel', { port: this.config.listen.port, url: this.currentUrl })
    try {
      await execFileAsync('tailscale', ['funnel', '--bg', String(this.config.listen.port)], {
        timeout: 25_000,
        maxBuffer: 1024 * 1024,
      })
    } catch (error) {
      const detail = `${String(error?.stdout ?? '')}${String(error?.stderr ?? '')}`.trim()
      if (/not enabled|enable, visit/i.test(detail)) {
        const enableUrl = /https:\/\/login\.tailscale\.com\S+/u.exec(detail)?.[0] ?? '(见 tailscale 输出)'
        throw new Error(`Tailscale Funnel 未在 tailnet 启用，先打开 ${enableUrl} 启用一次`)
      }
      if (error?.killed || error?.signal) {
        // 命令在启用前会阻塞等待，超时按「未启用」处理
        throw new Error('tailscale funnel 未完成（可能需要在管理后台启用 Funnel）')
      }
      throw new Error(`tailscale funnel 失败：${detail || String(error?.message ?? error)}`)
    }
    this.state = 'running'
    this.onState(this.state)
    this.attached = false
    this.#persist()
    const ok = await waitHealthy(`${this.currentUrl}/__dsh/health`, this.config.tunnel.urlWaitMs)
    if (!ok) this.logger.warn('funnel enabled but health check failed yet', { url: this.currentUrl })
    this.onUrl(this.currentUrl)
    this.#startHealthLoop()
  }

  async #refreshToken() {
    if (!this.config.public.refreshCommand) return this.token
    try {
      const { stdout } = await execAsync(this.config.public.refreshCommand, { timeout: 30_000, maxBuffer: 1024 * 1024 })
      const value = stdout.trim().split('\n').filter(Boolean).pop() ?? null
      if (value && value !== this.token) {
        this.logger.info('tunnel token refreshed', { length: value.length })
        this.token = value
      }
      this.tokenRefreshAt = Date.now()
    } catch (error) {
      this.logger.warn('tunnel token refresh failed', { error: String(error?.message ?? error) })
    }
    return this.token
  }

  /**
   * quick 模式的隔离配置路径。
   * cloudflared 任何模式都会先读全局 ~/.cloudflared/config.yml；里面若残留 named tunnel 的 ingress，
   * 临时隧道 URL 的请求会全部落到 catch-all `http_status:404`——隧道显示建立成功，但对外打不开。
   * 因此 quick 模式必须显式指定一份自己的配置（该文件不能为空，否则 cloudflared 报 "was empty" 后退出）。
   */
  #quickConfigFile() {
    return join(this.config.stateDir || join(this.config.home, 'state'), 'cloudflared-quick.yml')
  }

  async #ensureQuickConfigFile() {
    const file = this.#quickConfigFile()
    try { ensureDir(dirname(file)) } catch {}
    await writeFile(
      file,
      '# dsh-remote quick tunnel — isolated cloudflared config\n'
        + '# 显式隔离全局 ~/.cloudflared/config.yml 的 named tunnel ingress，避免临时隧道被 404 兜底规则吃掉。\n'
        + 'no-autoupdate: true\n',
      { mode: 0o600 },
    ).catch(() => {})
    return file
  }

  #args({ quickConfigFile = null } = {}) {
    const target = `http://${this.config.listen.host}:${String(this.config.listen.port)}`
    const protoArgs = this.activeProtocol ? ['--protocol', this.activeProtocol] : []
    // 边缘 IP 版本：默认强制 IPv4。很多机器 IPv6 到 CF 7844 不通，auto 会优先试 IPv6 导致首次建连超时
    const edgeIp = String(this.config.public?.edgeIpVersion ?? '4').trim()
    const ipArgs = ['4', '6'].includes(edgeIp) ? ['--edge-ip-version', edgeIp] : []
    if (this.config.public.mode === 'quick') {
      const args = ['tunnel', ...protoArgs, ...ipArgs, '--url', target, '--no-autoupdate']
      if (quickConfigFile) args.push('--config', quickConfigFile)
      return { args, env: {} }
    }
    const args = ['tunnel', ...protoArgs, ...ipArgs, '--no-autoupdate', 'run']
    const env = {}
    if (this.config.public.configFile) args.push('--config', this.config.public.configFile)
    if (this.token) args.push('--token', this.token)
    return { args, env }
  }

  async #spawn() {
    if (this.stopped) return
    this.state = 'starting'
    this.onState(this.state)
    if (this.config.public.mode === 'named' && this.config.public.refreshCommand) await this.#refreshToken()
    const quickConfigFile = this.config.public.mode === 'quick' ? await this.#ensureQuickConfigFile() : null
    const { args, env } = this.#args({ quickConfigFile })
    let command
    try {
      command = await ensureCloudflaredBinary({
        configured: this.config.public.cloudflared || 'cloudflared',
        home: this.config.home,
        source: this.config.public.downloadSource || 'mirror',
        logger: this.logger,
      })
    } catch (error) {
      this.lastError = String(error?.message ?? error)
      this.state = 'error'
      this.logger.error('cloudflared preparation failed', { error: this.lastError })
      this.onState(this.state)
      this.#scheduleRestart()
      return
    }
    this.logger.info('starting cloudflared', { command, mode: this.config.public.mode })
    ensureDir(this.config.logs.dir)
    const logPath = this.logPath
    let logOffset = 0
    try {
      logOffset = (await stat(logPath)).size
    } catch {}
    this.logOffset = logOffset
    this.metricsOrigin = null
    this.urlAssignedAt = 0
    this.hairpinWarned = false
    // 日志落文件而不是管道：relay 退出后 cloudflared 继续存活，管道关闭不会把它带走
    const fd = openSync(logPath, 'a')
    let child
    try {
      ensureDir(this.config.home)
      child = spawn(command, args, {
        cwd: this.config.home,
        stdio: ['ignore', fd, fd],
        detached: true,
        windowsHide: true,
        env: { ...process.env, ...stripUndefined(env) },
      })
    } finally {
      closeSync(fd)
    }
    child.unref()
    this.child = child
    this.attached = false
    this.owner = null
    this.#persist()
    child._dshWaitingQuickUrl = this.config.public.mode === 'quick'
    child.on('exit', (code, signal) => {
      if (this.child === child) this.child = null
      if (this.stopped) return
      const expected = Boolean(child._dshExpectedRestart)
      if (child._dshWaitingQuickUrl && !expected) {
        // Quick URL 等待协程会立刻感知退出并按日志分类（429 限流 / QUIC 拦截）调度退避，避免重复计数与短间隔轰炸
        return
      }
      if (!expected) {
        this.state = 'exited'
        this.lastError = `cloudflared exited code=${code} signal=${signal}`
        this.logger.warn('cloudflared exited', { code, signal })
        this.onState(this.state)
      }
      this.#scheduleRestart()
    })
    child.on('error', (error) => {
      this.lastError = String(error?.message ?? error)
      this.logger.error('cloudflared spawn failed', { error: this.lastError })
      this.#scheduleRestart()
    })
    this.failures = 0
    this.state = 'running'
    this.onState(this.state)
    if (this.config.public.mode === 'quick') {
      try {
        const { url, metricsOrigin } = await this.#waitForUrlFromLog(logPath, logOffset, this.config.tunnel.urlWaitMs, child)
        child._dshWaitingQuickUrl = false
        if (this.child !== child || child.exitCode !== null) {
          throw new Error('cloudflared exited before tunnel became ready')
        }
        this.currentUrl = url
        this.metricsOrigin = metricsOrigin
        this.urlAssignedAt = Date.now()
        this.rateLimitHits = 0
        this.nextRetryAt = 0
        this.lastError = null
        this.#persist()
        this.onUrl(url)
        this.#startHealthLoop()
      } catch (error) {
        child._dshWaitingQuickUrl = false
        this.lastError = String(error?.message ?? error)
        if (error?.rateLimited) {
          this.rateLimitHits += 1
          const baseCooldown = Number(this.config.tunnel.rateLimitBackoffMs) > 0
            ? Number(this.config.tunnel.rateLimitBackoffMs)
            : 15_000
          const maxCooldown = Math.max(baseCooldown, Number(this.config.tunnel.maxRateLimitBackoffMs) || 180_000)
          const jitter = Math.floor(Math.random() * Math.min(2_000, Math.max(100, baseCooldown / 5)))
          this.pendingRestartDelayMs = Math.min(maxCooldown, baseCooldown * 2 ** Math.min(this.rateLimitHits - 1, 3)) + jitter
          this.logger.warn('quick tunnel hit Cloudflare HTTP 429 rate limit; backing off before retry', {
            hits: this.rateLimitHits,
            delayMs: this.pendingRestartDelayMs,
            error: this.lastError,
          })
          this.#restart('rate-limited-429')
          return
        }
        const shouldFallbackHttp2 = this.configuredProtocol === 'auto' && this.activeProtocol !== 'http2'
        if (shouldFallbackHttp2) {
          this.activeProtocol = 'http2'
          this.pendingRestartDelayMs = 500
          this.logger.warn('quick tunnel failed under default/quic; switching to http2', {
            reason: error?.quicBlocked ? 'quic-blocked' : 'no-url',
            error: this.lastError,
          })
        } else {
          this.logger.error('cloudflared did not yield a URL', {
            protocol: this.activeProtocol || 'auto',
            error: this.lastError,
          })
        }
        this.#restart(shouldFallbackHttp2 ? 'fallback-http2' : 'no-url')
      }
    } else if (this.config.public.hostname) {
      this.currentUrl = `https://${this.config.public.hostname}`
      this.urlAssignedAt = Date.now()
      this.lastError = null
      this.#persist()
      this.onUrl(this.currentUrl)
      this.#startHealthLoop()
    }
  }

  /** 从 cloudflared 日志文件里等 quick 域名（子进程已 detach，不能依赖管道）。 */
  async #waitForUrlFromLog(logPath, offset = 0, timeoutMs = this.config.tunnel.urlWaitMs, child = null) {
    const startedAt = Date.now()
    const deadline = startedAt + timeoutMs
    const fastFallbackAfterMs = Math.min(10_000, Math.max(2_000, Math.floor(timeoutMs / 4)))
    let latestText = ''
    while (Date.now() < deadline) {
      if (this.stopped) throw new Error('tunnel stopped before URL was assigned')
      latestText = await readLogTail(logPath, undefined, offset)
      if (child && (this.child !== child || child.exitCode !== null)) {
        const err = new Error(summarizeTunnelLogError(latestText, {
          protocol: this.activeProtocol || 'auto',
          timeoutMs,
          logPath,
        }))
        if (detectRateLimitError(latestText)) err.rateLimited = true
        throw err
      }
      const matches = [...latestText.matchAll(URL_RE)]
      if (matches.length > 0) {
        return {
          url: matches[matches.length - 1][0].replace(/\/+$/u, ''),
          metricsOrigin: parseMetricsOrigin(latestText),
        }
      }
      // 命中 Cloudflare Quick Tunnel HTTP 429 限流时立刻快速失败并进入退避，避免干等 45s 且高频重试加重封禁
      if (detectRateLimitError(latestText)) {
        const err = new Error(summarizeTunnelLogError(latestText, {
          protocol: this.activeProtocol || 'auto',
          timeoutMs,
          logPath,
        }))
        err.rateLimited = true
        throw err
      }
      // auto 模式下如果日志已明确出现 QUIC 建连失败（例如 198.18.x Fake-IP / VPN 拦截 UDP 7844），提前切 HTTP/2，避免干等 45s
      if (this.configuredProtocol === 'auto' && this.activeProtocol !== 'http2') {
        const quicFails = countQuicFailures(latestText)
        const fakeIp = detectFakeIpInterception(latestText)
        const elapsed = Date.now() - startedAt
        if ((fakeIp && quicFails >= 1 && elapsed >= 2_500) || (quicFails >= 2 && elapsed >= fastFallbackAfterMs)) {
          const err = new Error(summarizeTunnelLogError(latestText, {
            protocol: this.activeProtocol || 'auto',
            timeoutMs,
            logPath,
          }))
          err.quicBlocked = true
          throw err
        }
      }
      await sleep(400)
    }
    throw new Error(summarizeTunnelLogError(latestText, {
      protocol: this.activeProtocol || 'auto',
      timeoutMs,
      logPath,
    }))
  }

  async #refreshMetricsOrigin() {
    if (this.metricsOrigin || this.config.public.mode === 'funnel') return this.metricsOrigin
    const tail = await readLogTail(this.logPath, 64 * 1024, this.logOffset)
    const origin = parseMetricsOrigin(tail)
    if (origin) {
      this.metricsOrigin = origin
      this.#persist()
    }
    return this.metricsOrigin
  }

  #startHealthLoop() {
    if (this.healthTimer) clearInterval(this.healthTimer)
    this.healthTimer = setInterval(() => {
      this.#healthCheck().catch((error) => {
        this.logger.warn('health check error', { error: String(error?.message ?? error) })
      })
    }, this.config.tunnel.healthIntervalMs)
    this.healthTimer.unref?.()
  }

  async #healthCheck() {
    if (this.state !== 'running' || !this.currentUrl || this.stopped) return
    const mode = this.config.public.mode
    const pid = this.child?.pid ?? this.owner ?? null
    if (mode !== 'funnel' && pid && !isPidAlive(pid)) {
      this.lastError = `cloudflared process ${pid} exited`
      this.logger.warn('cloudflared process not alive during health check', { pid })
      this.#restart('process-exited')
      return
    }

    const elapsedMs = this.urlAssignedAt > 0 ? Date.now() - this.urlAssignedAt : Infinity
    const startupGraceMs = Number.isFinite(this.config.tunnel.startupGraceMs)
      ? this.config.tunnel.startupGraceMs
      : (mode === 'quick' ? 60_000 : 15_000)

    let localReady = { reachable: false, ready: false }
    if (mode !== 'funnel') {
      await this.#refreshMetricsOrigin()
      if (this.metricsOrigin) {
        localReady = await probeCloudflaredReady(this.metricsOrigin, Math.min(3000, this.config.tunnel.healthTimeoutMs))
      }
    }

    if (localReady.reachable) {
      if (!localReady.ready) {
        // 刚启动时给 cloudflared 留出边缘建连缓冲，超时仍未 ready 才累计失败
        if (elapsedMs < 30_000) return
        this.failures += 1
        this.lastError = `cloudflared /ready HTTP ${localReady.status ?? 'unready'}`
        this.logger.warn('tunnel local ready check failed', {
          failures: this.failures,
          metricsOrigin: this.metricsOrigin,
          status: localReady.status,
          readyConnections: localReady.readyConnections,
        })
        if (this.failures >= this.config.tunnel.unhealthyThreshold) this.#restart('unhealthy')
        return
      }
      // 本地 /ready 已确认隧道与 Cloudflare 边缘保持健康连接：
      // 1) 新建 quick 隧道前 60s 内不做公网回环 DNS 请求，避免在 Cloudflare DNS 尚未全球传播前污染本机 mDNSResponder / ISP 负缓存；
      if (elapsedMs < startupGraceMs) {
        this.failures = 0
        this.lastError = null
        return
      }
    } else if (elapsedMs < startupGraceMs) {
      return
    }

    const target = `${this.currentUrl}/__dsh/health`
    try {
      const response = await httpRequest(target, { timeoutMs: this.config.tunnel.healthTimeoutMs })
      if (response.status === 200) {
        this.failures = 0
        this.lastError = null
        return
      }
      throw new Error(`HTTP ${response.status}`)
    } catch (error) {
      // 2) 若本机回环探测因国内 DNS/代理/TLS 干扰失败，但 cloudflared 本地 /ready=200 且边缘连接活跃，
      // 绝不误杀健康的隧道进程（否则刚下发的 trycloudflare.com 链接会在 60s 内反复失效）
      if (localReady.reachable && localReady.ready && isLocalNetworkHealthError(error)) {
        this.failures = 0
        this.lastError = null
        if (!this.hairpinWarned) {
          this.hairpinWarned = true
          this.logger.info('tunnel healthy via local cloudflared /ready; ignoring local hairpin probe error', {
            metricsOrigin: this.metricsOrigin,
            readyConnections: localReady.readyConnections,
            probeError: String(error?.message ?? error),
          })
        }
        return
      }
      this.failures += 1
      this.lastError = String(error?.message ?? error)
      this.logger.warn('tunnel health failed', { failures: this.failures, error: this.lastError })
      if (this.failures >= this.config.tunnel.unhealthyThreshold) this.#restart('unhealthy')
    }
  }

  #scheduleRestart() {
    if (this.stopped) return
    const delay = this.pendingRestartDelayMs != null
      ? this.pendingRestartDelayMs
      : Math.min(
        this.config.tunnel.maxBackoffMs,
        this.config.tunnel.restartBackoffMs * 2 ** Math.min(this.restarts, 6),
      )
    this.pendingRestartDelayMs = null
    this.restarts += 1
    this.nextRetryAt = Date.now() + delay
    this.state = 'backoff'
    this.onState(this.state)
    if (this.restartTimer) clearTimeout(this.restartTimer)
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null
      this.nextRetryAt = 0
      this.#spawn().catch((error) => this.logger.error('restart failed', { error: String(error?.message ?? error) }))
    }, delay)
    this.restartTimer.unref?.()
  }

  #restart(reason) {
    if (this.stopped) return
    this.logger.warn('restarting tunnel', { reason })
    this.currentUrl = null
    this.metricsOrigin = null
    this.urlAssignedAt = 0
    this.hairpinWarned = false
    this.state = 'backoff'
    this.onState(this.state)
    const child = this.child
    const ownerPid = this.owner
    this.attached = false
    this.owner = null
    if (child) {
      child._dshExpectedRestart = true
      try {
        child.kill('SIGTERM')
      } catch {}
    } else {
      if (ownerPid && ownerPid !== process.pid && isPidAlive(ownerPid)) {
        try {
          process.kill(ownerPid, 'SIGTERM')
        } catch {}
      }
      this.#scheduleRestart()
    }
  }

  async stop({ keepProcess = this.config.tunnel.persistAcrossRestart !== false } = {}) {
    this.stopped = true
    clearInterval(this.healthTimer)
    clearTimeout(this.restartTimer)
    if (this.config.public.mode === 'funnel') {
      // Funnel 配置留在 tailscaled 里，重启 relay 直接复用；真正关闭用 `dsh-remote tunnel stop --all`
      if (!keepProcess) {
        await execFileAsync('tailscale', ['funnel', 'reset'], { timeout: 15_000 }).catch(() => {})
        this.#persist({ url: null })
      }
      this.child = null
      return
    }
    const child = this.child
    const ownerPid = this.owner
    this.child = null
    this.owner = null
    if (keepProcess) {
      if (!this.attached && child) {
        // 保留 cloudflared（以及它的固定域名），只退出 relay
        this.logger.info('keeping cloudflared alive for link reuse', { pid: child.pid, url: this.currentUrl })
      }
      return
    }
    if (child) {
      try { child.kill('SIGTERM') } catch {}
      const exited = await Promise.race([
        new Promise((resolve) => child.once('exit', () => resolve(true))),
        sleep(5000).then(() => false),
      ])
      if (!exited) {
        try { child.kill('SIGKILL') } catch {}
      }
    } else if (Number.isInteger(ownerPid) && ownerPid > 0 && ownerPid !== process.pid) {
      try { process.kill(ownerPid, 'SIGTERM') } catch {}
      for (let i = 0; i < 30; i += 1) {
        try {
          process.kill(ownerPid, 0)
        } catch {
          break
        }
        await sleep(100)
      }
      try {
        process.kill(ownerPid, 0)
        process.kill(ownerPid, 'SIGKILL')
      } catch {}
    }
    this.currentUrl = null
    this.attached = false
    await rm(this.statePath, { force: true }).catch(() => {})
  }
}

async function probe(url, timeoutMs = 4000) {
  try {
    const response = await httpRequest(url, { timeoutMs })
    return response.status === 200
  } catch {
    return false
  }
}

async function waitHealthy(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await probe(url)) return true
    await sleep(1500)
  }
  return false
}

/** 读取本机 Tailscale DNSName（去掉结尾点）。 */
export async function selfDnsName() {
  try {
    const { stdout } = await execFileAsync('tailscale', ['status', '--json'], { timeout: 10_000, maxBuffer: 4 * 1024 * 1024 })
    const name = JSON.parse(stdout)?.Self?.DNSName
    return typeof name === 'string' && name.length > 0 ? name.replace(/\.$/u, '').toLowerCase() : null
  } catch {
    return null
  }
}

async function readLogTail(path, bytes = 256 * 1024, offset = 0) {
  try {
    const info = await stat(path)
    const from = Math.max(Number(offset) || 0, info.size - bytes, 0)
    const buffer = await new Promise((resolve, reject) => {
      readFile(path, (error, data) => (error ? reject(error) : resolve(data)))
    })
    return buffer.subarray(from).toString('utf8')
  } catch {
    return ''
  }
}

function stripUndefined(object) {
  const out = {}
  for (const [key, value] of Object.entries(object)) {
    if (value !== undefined) out[key] = value
  }
  return out
}