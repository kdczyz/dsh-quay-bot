/**
 * 桌面端「Remote」入口：本地安全中继（127.0.0.1:44691，端到端加密 / 密码会话 / 上游 Cookie 自动维护）
 * + 中心化 Cloudflare Workers 反向 WebSocket 中转（免用户登录 Cloudflare，免安装 cloudflared，多用户独立 DO 强隔离）。
 *
 * 进程调用一律 execFile / spawn + 参数数组，不经过 shell。
 */
import { execFile, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { closeSync, existsSync, mkdirSync, openSync, readdirSync } from 'node:fs'
import { chmod, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { qrDataUrl, qrSvg } from './qr.js'
import { loadConfig } from './src/config.mjs'
import { KeyRing, keyRingPath } from './src/keys.mjs'
import { ConnectPassword } from './src/password.mjs'
import { startSupervisor } from './src/supervisor.mjs'
import { createServiceManager } from './src/service.mjs'
import { ensureCloudflaredBinary, findInstalledCloudflared, probeCloudflaredReady } from './src/tunnel.mjs'
import { createGatewayAgent } from './src/gateway-agent.mjs'
import { createLogger as createRemoteLogger } from './src/util.mjs'

const execFileAsync = promisify(execFile)
const HERE = dirname(fileURLToPath(import.meta.url))
const BUNDLED_BIN = join(HERE, 'bin', 'dsh-remote.mjs')

export const DEFAULT_GATEWAY_URL = 'https://mibaot.us.ci'

const DEFAULT_HOME = process.env.DSH_REMOTE_HOME || join(homedir(), '.dsh-remote')
const BIN_CANDIDATES = [
  process.env.DSH_REMOTE_BIN,
  BUNDLED_BIN,
  join(process.cwd(), 'bin', 'dsh-remote.mjs'),
  join(homedir(), 'dsh-remote', 'bin', 'dsh-remote.mjs'),
].filter(Boolean)

function listNvmNodeCandidates(homeDir, platform) {
  const results = []
  try {
    const versionsRoot = join(homeDir, '.nvm', 'versions', 'node')
    if (!existsSync(versionsRoot)) return results
    const entries = readdirSync(versionsRoot)
      .filter((name) => /^v?\d+/u.test(name))
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
    for (const ver of entries) {
      results.push(platform === 'win32'
        ? join(versionsRoot, ver, 'node.exe')
        : join(versionsRoot, ver, 'bin', 'node'))
    }
  } catch {}
  return results
}

function looksLikeElectronExecPath(execPath) {
  const raw = String(execPath ?? '').trim()
  if (!raw) return false
  const lower = raw.toLowerCase()
  if (lower.includes('.app/contents/macos/') || lower.includes('electron')) return true
  const base = lower.split(/[/\\]/u).pop() || ''
  return base !== 'node' && base !== 'node.exe' && base !== 'nodejs' && !/^node\d*(\.exe)?$/u.test(base)
}

function systemNodeCandidates(platform = process.platform, env = process.env) {
  const list = []
  const homeDir = env.HOME || env.USERPROFILE || homedir()
  if (env.DSH_NODE_BIN) list.push(env.DSH_NODE_BIN)
  if (env.NVM_BIN) {
    list.push(join(env.NVM_BIN, platform === 'win32' ? 'node.exe' : 'node'))
  }
  if (platform === 'win32') {
    const pf = env.ProgramFiles || 'C:\\Program Files'
    const pf86 = env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)'
    const localAppData = env.LOCALAPPDATA
    list.push(join(pf, 'nodejs', 'node.exe'))
    list.push(join(pf86, 'nodejs', 'node.exe'))
    if (localAppData) {
      list.push(join(localAppData, 'Programs', 'nodejs', 'node.exe'))
      list.push(join(localAppData, 'fnm_multishells', 'node.exe'))
    }
    if (env.NVM_SYMLINK) list.push(join(env.NVM_SYMLINK, 'node.exe'))
    if (env.VOLTA_HOME) list.push(join(env.VOLTA_HOME, 'bin', 'node.exe'))
    list.push(join(homeDir, 'scoop', 'shims', 'node.exe'))
    list.push('node.exe', 'node')
  } else if (platform === 'darwin') {
    list.push(
      '/opt/homebrew/bin/node',
      '/usr/local/bin/node',
      '/opt/local/bin/node',
      '/opt/homebrew/opt/node@24/bin/node',
      '/opt/homebrew/opt/node@22/bin/node',
      '/opt/homebrew/opt/node@20/bin/node',
      '/usr/local/opt/node@24/bin/node',
      '/usr/local/opt/node@22/bin/node',
      '/usr/local/opt/node@20/bin/node',
      ...listNvmNodeCandidates(homeDir, platform),
      join(homeDir, 'Library', 'Application Support', 'fnm', 'aliases', 'default', 'bin', 'node'),
      join(homeDir, '.local', 'share', 'fnm', 'aliases', 'default', 'bin', 'node'),
      join(homeDir, '.fnm', 'aliases', 'default', 'bin', 'node'),
      join(homeDir, '.volta', 'bin', 'node'),
      join(homeDir, '.local', 'share', 'mise', 'shims', 'node'),
      join(homeDir, '.local', 'share', 'rtx', 'shims', 'node'),
      join(homeDir, '.asdf', 'shims', 'node'),
      join(homeDir, '.nodenv', 'shims', 'node'),
      'node',
    )
  } else {
    list.push(
      '/usr/local/bin/node',
      '/usr/bin/node',
      ...listNvmNodeCandidates(homeDir, platform),
      join(homeDir, '.local', 'share', 'fnm', 'aliases', 'default', 'bin', 'node'),
      join(homeDir, '.fnm', 'aliases', 'default', 'bin', 'node'),
      join(homeDir, '.volta', 'bin', 'node'),
      join(homeDir, '.local', 'share', 'mise', 'shims', 'node'),
      join(homeDir, '.local', 'share', 'rtx', 'shims', 'node'),
      join(homeDir, '.asdf', 'shims', 'node'),
      join(homeDir, '.nodenv', 'shims', 'node'),
      'node',
    )
  }
  return [...new Set(list.filter(Boolean))]
}

async function probeNodeMajor(command, extraEnv = {}) {
  try {
    const { stdout } = await execFileAsync(command, ['-p', 'process.versions.node + "\\n" + process.execPath'], {
      timeout: 5_000,
      windowsHide: true,
      env: { ...process.env, ...extraEnv },
    })
    const lines = String(stdout ?? '').trim().split(/\r?\n/u)
    const match = /^(\d+)\./.exec(lines[0] || '')
    const major = match ? Number(match[1]) : 0
    const resolvedPath = (lines[1] || '').trim()
    return { major, execPath: resolvedPath || command }
  } catch {
    return { major: 0, execPath: null }
  }
}

let cachedNodeRuntime = null

function attachRuntimeMeta(runtime, runnable) {
  Object.defineProperty(runtime, 'runnable', {
    value: Boolean(runnable),
    enumerable: false,
    configurable: true,
  })
  return runtime
}

export async function resolveNodeRuntime({
  execPath = process.execPath,
  isElectron = Boolean(process.versions?.electron),
  platform = process.platform,
  env = process.env,
  probe = probeNodeMajor,
  useCache = true,
} = {}) {
  const treatAsElectron = Boolean(isElectron) || looksLikeElectronExecPath(execPath)
  if (!treatAsElectron) {
    return attachRuntimeMeta({ command: execPath, extraEnv: {} }, true)
  }
  if (useCache && cachedNodeRuntime) return cachedNodeRuntime
  const unpack = (res, fallbackCmd) => {
    if (res && typeof res === 'object') {
      return { major: Number(res.major) || 0, command: res.execPath || fallbackCmd }
    }
    return { major: Number(res) || 0, command: fallbackCmd }
  }
  for (const candidate of systemNodeCandidates(platform, env)) {
    const { major, command } = unpack(await probe(candidate, {}), candidate)
    if (major >= 20) {
      // 若 candidate 本身已是绝对路径（如 /opt/homebrew/bin/node 软链），优先保留稳定的软链路径而非 Cellar 版本号路径；
      // 仅当 candidate 是裸命令名（如 'node'）时采用探测到的绝对 execPath，避免 launchd/systemd 报 exit 78。
      const finalCmd = (candidate.includes('/') || candidate.includes('\\')) ? candidate : command
      const resolved = attachRuntimeMeta({ command: finalCmd, extraEnv: {} }, true)
      if (useCache) cachedNodeRuntime = resolved
      return resolved
    }
  }
  const electronFallback = { command: execPath, extraEnv: { ELECTRON_RUN_AS_NODE: '1' } }
  const { major: fallbackMajor } = unpack(await probe(execPath, electronFallback.extraEnv), execPath)
  attachRuntimeMeta(electronFallback, fallbackMajor >= 20)
  if (useCache && fallbackMajor >= 20) cachedNodeRuntime = electronFallback
  return electronFallback
}

async function atomicWriteFile(filePath, content, { mode = 0o600 } = {}) {
  await mkdir(dirname(filePath), { recursive: true })
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`
  await writeFile(tmp, content, { encoding: 'utf8', mode })
  if (process.platform !== 'win32') {
    await chmod(tmp, mode).catch(() => {})
  }
  try {
    await rename(tmp, filePath)
  } catch (error) {
    if (process.platform === 'win32' && (error?.code === 'EPERM' || error?.code === 'EEXIST')) {
      await rm(filePath, { force: true }).catch(() => {})
      await rename(tmp, filePath)
    } else {
      await rm(tmp, { force: true }).catch(() => {})
      throw error
    }
  }
}

function hasRelayCookie(cookieHeader) {
  if (typeof cookieHeader !== 'string' || !cookieHeader.trim()) return false
  return cookieHeader
    .split(';')
    .some((part) => part.trim().startsWith('dsh-auth-relay='))
}

function normalizeSocketHost(raw) {
  const s = String(raw ?? '').trim().replace(/^::ffff:/i, '')
  if (!s || s === '::' || s === '::1' || s === '0.0.0.0') return '127.0.0.1'
  return s
}

function extractDshAuthCookie(cookieHeader) {
  if (typeof cookieHeader !== 'string' || !cookieHeader.trim()) return ''
  const parts = cookieHeader.split(';')
  for (const part of parts) {
    const trimmed = part.trim()
    const eq = trimmed.indexOf('=')
    if (eq <= 0) continue
    const name = trimmed.slice(0, eq).trim()
    // 跳过 dsh-remote 自身的 relay 与中转路由 cookie，避免自循环；只取宿主机真实 dsh-auth-* cookie
    if (name.startsWith('dsh-auth-') && name !== 'dsh-auth-relay' && name !== 'dsh-auth-gw-host') {
      return trimmed
    }
  }
  return ''
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function readJson(path) {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch {
    return null
  }
}

async function readText(path) {
  try {
    return (await readFile(path, 'utf8')).trim()
  } catch {
    return null
  }
}

async function probe(url, timeoutMs = 1500) {
  if (!url) return false
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, { signal: controller.signal, redirect: 'manual' })
    return response.status === 200
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

function isAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

export function normalizeGatewayUrl(raw) {
  const trimmed = String(raw ?? '').trim()
  if (!trimmed) return DEFAULT_GATEWAY_URL
  const parsed = new URL(trimmed)
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('中转地址必须以 https:// 或 http:// 开头')
  }
  return `${parsed.protocol}//${parsed.host}`
}

/** 构造每台主机的公网根地址：自定义泛域名优先用独立子域（完美兼容 public-bot App 与浏览器 Origin 隔离），workers.dev/本地地址回退路径模式。 */
export function buildHostPublicUrl(gatewayUrl, hostId) {
  const base = normalizeGatewayUrl(gatewayUrl)
  const parsed = new URL(base)
  const host = parsed.hostname.toLowerCase()
  const isIp = /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(':')
  const isLocal = host === 'localhost' || host.endsWith('.local')
  const isWorkersDev = host.endsWith('.workers.dev')
  if (!isIp && !isLocal && !isWorkersDev && !parsed.port) {
    return `${parsed.protocol}//${hostId}.${host}`
  }
  return `${base}/${hostId}`
}

export function newHostId() {
  return `h${randomBytes(8).toString('hex')}`
}

export function newAgentSecret() {
  return randomBytes(24).toString('base64url')
}

export function parseGatewayLink(link) {
  if (typeof link !== 'string' || link.trim() === '') return null
  const value = link.trim()
  const keyMatch = /#k=([A-Za-z0-9_-]{16,})/.exec(value)
  const tokenMatch = /[?&]token=([^&\s]+)/.exec(value)
  let url = null
  try {
    url = new URL(value)
  } catch {
    return null
  }
  if (!/^https?:$/.test(url.protocol)) return null
  return {
    url: `${url.origin}${url.pathname === '/' ? '/' : url.pathname}`,
    origin: url.origin,
    key: keyMatch ? keyMatch[1] : null,
    token: tokenMatch ? decodeURIComponent(tokenMatch[1]) : null,
    full: value,
  }
}

/** 校验用户输入的链接（二维码 / 手动输入共用）。 */
export function inspectLink(text) {
  const value = String(text ?? '').trim()
  if (!value) return { valid: false, kind: null, reason: 'empty' }
  if (/^ssh:\/\//i.test(value) || /^[A-Za-z0-9._-]+@[A-Za-z0-9.:[\]-]+$/.test(value)) {
    return { valid: true, kind: 'ssh', full: value }
  }
  const parsed = parseGatewayLink(value)
  if (!parsed) return { valid: false, kind: null, reason: 'unsupported' }
  return {
    valid: Boolean(parsed.key || parsed.token),
    kind: 'gateway',
    hasKey: Boolean(parsed.key),
    hasToken: Boolean(parsed.token),
    origin: parsed.origin,
    full: parsed.full,
    reason: parsed.key || parsed.token ? null : 'missing-credential',
  }
}

export class RemoteGateway {
  #inProcessSupervisor = null
  #inProcessAgent = null
  #upInFlight = null
  #resolveRuntime = null
  #serviceInstalledCache = null
  #serviceInstalledAt = 0

  constructor({
    home = DEFAULT_HOME,
    bin,
    logger = console,
    serviceName = 'dsh-remote.service',
    useSystemd,
    useSystemService,
    resolveRuntime,
    gatewayUrl,
  } = {}) {
    this.home = home
    this.bin = bin || BIN_CANDIDATES.find((candidate) => existsSync(candidate)) || BUNDLED_BIN
    this.logger = logger
    this.serviceName = serviceName
    this.useSystemd = useSystemd ?? (home === DEFAULT_HOME && !bin && process.platform === 'linux')
    this.#resolveRuntime = typeof resolveRuntime === 'function' ? resolveRuntime : () => resolveNodeRuntime()
    const serviceEnabled = useSystemService ?? (home === DEFAULT_HOME && !bin)
    this.service = serviceEnabled
      ? createServiceManager({ home, bin: this.bin, configPath: join(home, 'config.json'), logger, resolveRuntime: this.#resolveRuntime })
      : null
    this.explicitGatewayUrl = gatewayUrl !== undefined ? gatewayUrl : (process.env.DSH_GATEWAY_URL || undefined)
    this.runtimePath = join(home, 'state', 'runtime.json')
    this.tunnelStatePath = join(home, 'state', 'tunnel.json')
    this.hintPath = join(home, 'state', 'upstream-hint.json')
    this.configPath = join(home, 'config.json')
    this.linkPath = join(home, 'link.txt')
    this.gatewayAgentPath = join(HERE, 'src', 'gateway-agent.mjs')
    this.gatewayIdentityPath = join(home, 'state', 'gateway-identity.json')
    this.gatewayConfigPath = join(home, 'state', 'gateway-config.json')
    this.gatewayAgentPidPath = join(home, 'state', 'gateway-agent.pid.json')
    this.gatewayAgentStatusPath = join(home, 'state', 'gateway-agent-status.json')
    this.gatewayAgentLogPath = join(home, 'logs', 'gateway-agent.log')
    this.lastAction = null
    this.#serviceInstalledCache = null
    this.#serviceInstalledAt = 0
  }

  async #serviceManaged() {
    if (this.useSystemd) return this.#hasSystemdService()
    if (!this.service) return false
    if (this.#serviceInstalledCache !== null && Date.now() - this.#serviceInstalledAt < 5_000) {
      return this.#serviceInstalledCache
    }
    const installed = await this.service.isInstalled().catch(() => false)
    this.#serviceInstalledCache = installed
    this.#serviceInstalledAt = Date.now()
    return installed
  }

  #loadRemoteConfig() {
    return loadConfig({
      configPath: existsSync(this.configPath) ? this.configPath : undefined,
      env: { ...process.env, DSH_REMOTE_HOME: this.home },
    })
  }

  async #effectiveGatewayUrl() {
    if (this.explicitGatewayUrl === null) return null
    if (this.explicitGatewayUrl) return normalizeGatewayUrl(this.explicitGatewayUrl)
    const cfg = await readJson(this.gatewayConfigPath)
    if (cfg?.gatewayUrl) {
      try { return normalizeGatewayUrl(cfg.gatewayUrl) } catch {}
    }
    return DEFAULT_GATEWAY_URL
  }

  /**
   * 判定当前远程连接模式：
   * - 'worker'：长期使用（中心 Cloudflare Workers 固定中转，免 cloudflared）
   * - 'quick' ：临时使用（Cloudflare Quick Tunnel 临时隧道）
   * - 'offline'：离线测试模式（单测显式配置 public.mode=none + proxy.publicUrl 且无 gateway 配置）
   */
  async #resolveRemoteMode() {
    if (this.explicitGatewayUrl === null) return 'quick'
    const gwCfg = await readJson(this.gatewayConfigPath)
    if (gwCfg?.mode === 'quick' || gwCfg?.mode === 'worker') return gwCfg.mode
    const identity = await readJson(this.gatewayIdentityPath)
    if (identity?.hostId && identity?.secret) return 'worker'
    const cfg = await readJson(this.configPath)
    if (cfg?.public?.mode === 'none' && cfg?.proxy?.publicUrl) return 'offline'
    if (cfg?.public?.mode === 'quick') return 'quick'
    const runtime = await readJson(this.runtimePath)
    if (runtime?.tunnel?.mode === 'quick') return 'quick'
    return 'worker'
  }

  /** 判断当前 home 是否启用中心 Worker 反向中转模式。 */
  async #usesWorkerRelay() {
    return (await this.#resolveRemoteMode()) === 'worker'
  }

  /** 切换远程模式：'quick'（临时使用，CF 临时隧道）或 'worker'（长期使用，中心 Workers 固定中转）。 */
  async setMode({ mode, source } = {}) {
    const normalized = mode === 'quick' ? 'quick' : (mode === 'worker' ? 'worker' : null)
    if (!normalized) {
      throw new Error('模式仅支持 quick（临时使用）或 worker（长期使用）')
    }
    const currentUrl = (await this.#effectiveGatewayUrl()) || DEFAULT_GATEWAY_URL
    await atomicWriteFile(
      this.gatewayConfigPath,
      `${JSON.stringify({ mode: normalized, gatewayUrl: currentUrl, updatedAt: new Date().toISOString() }, null, 2)}\n`,
      { mode: 0o600 },
    )

    // 同步更新本地 relay config.json 的 public.mode
    await this.#ensureDefaultConfig().catch(() => {})
    const cfg = (await readJson(this.configPath)) || {}
    if (normalized === 'quick') {
      await this.#stopGatewayAgent()
      const nextCfg = {
        ...cfg,
        public: {
          ...(cfg.public || {}),
          mode: 'quick',
          protocol: cfg.public?.protocol || 'http2',
          edgeIpVersion: cfg.public?.edgeIpVersion || '4',
          hostname: null,
          tunnelToken: null,
          refreshCommand: null,
        },
      }
      await atomicWriteFile(this.configPath, `${JSON.stringify(nextCfg, null, 2)}\n`, { mode: 0o600 })
      const cf = await this.detectCloudflared()
      if (cf.needsDownload && !source) {
        await this.down().catch(() => {})
        return { ok: true, mode: 'quick', needsCloudflared: true, status: await this.status() }
      }
      const status = await this.up({ source, restart: true })
      return { ok: true, mode: 'quick', status }
    }

    // normalized === 'worker'
    const nextCfg = {
      ...cfg,
      public: {
        ...(cfg.public || {}),
        mode: 'none',
        hostname: null,
        tunnelToken: null,
        refreshCommand: null,
      },
    }
    await atomicWriteFile(this.configPath, `${JSON.stringify(nextCfg, null, 2)}\n`, { mode: 0o600 })
    const runtime = await readJson(this.runtimePath)
    const needRelayRestart = Boolean(runtime?.tunnel?.mode && runtime.tunnel.mode !== 'none')
    const status = await this.up({ restart: needRelayRestart })
    return { ok: true, mode: 'worker', status }
  }

  /** 读取或生成本机持久中转身份（hostId + secret，0600 落盘）。 */
  async ensureGatewayIdentity({ reset = false, gatewayUrl } = {}) {
    const resolvedUrl = gatewayUrl ? normalizeGatewayUrl(gatewayUrl) : (await this.#effectiveGatewayUrl())
    if (!resolvedUrl) return null
    if (!reset) {
      const existing = await readJson(this.gatewayIdentityPath)
      if (
        existing
        && typeof existing.hostId === 'string'
        && /^[a-zA-Z0-9_-]{8,64}$/.test(existing.hostId)
        && typeof existing.secret === 'string'
        && existing.secret.length >= 16
      ) {
        if (existing.gatewayUrl !== resolvedUrl) {
          const updated = { ...existing, gatewayUrl: resolvedUrl, updatedAt: new Date().toISOString() }
          await atomicWriteFile(this.gatewayIdentityPath, `${JSON.stringify(updated, null, 2)}\n`, { mode: 0o600 })
          return updated
        }
        return existing
      }
    }
    const created = {
      hostId: newHostId(),
      secret: newAgentSecret(),
      gatewayUrl: resolvedUrl,
      createdAt: new Date().toISOString(),
    }
    await atomicWriteFile(this.gatewayIdentityPath, `${JSON.stringify(created, null, 2)}\n`, { mode: 0o600 })
    return created
  }

  /** 记录当前活跃 `dsh web` / Electron 内嵌网关的真实监听地址与鉴权信息到 `state/upstream-hint.json`。 */
  async recordUpstreamHintFromRequest(req) {
    try {
      const port = Number(req?.socket?.localPort)
      if (!Number.isInteger(port) || port <= 0) return false
      const host = normalizeSocketHost(req?.socket?.localAddress)
      const cookieHeader = req?.headers?.cookie
      const cookie = extractDshAuthCookie(cookieHeader)
      if (!cookie && hasRelayCookie(cookieHeader)) return false
      if (!cookie) {
        const existing = await readJson(this.hintPath)
        if (existing && existing.port === port && existing.host === host && existing.cookie) {
          return false
        }
      }
      const payload = {
        host,
        port,
        cookie: cookie || null,
        authMode: cookie ? 'cookie' : 'none',
        pid: process.pid,
        updatedAt: Date.now(),
      }
      await atomicWriteFile(this.hintPath, `${JSON.stringify(payload, null, 2)}\n`, { mode: 0o600 })
      return true
    } catch {
      return false
    }
  }

  async #ensureDefaultConfig() {
    if (existsSync(this.configPath)) return this.configPath
    const homeDir = homedir()
    const defaults = {
      version: 1,
      listen: { host: '127.0.0.1', port: 44691 },
      // 中心 Cloudflare Worker 反向中转模式：本地 relay 仅监听 127.0.0.1，不再依赖 cloudflared
      public: { mode: 'none' },
      upstream: {
        mode: 'auto',
        log: null,
        logs: [
          join(homeDir, 'logs', 'dsh-web.log'),
          join(homeDir, '.dsh', 'logs', 'dsh-web.log'),
          join(homeDir, '.dsh-app-remote', 'web.log'),
        ],
        discoverIntervalMs: 3000,
      },
      proxy: { appBridge: true, hostRewrite: true },
      tunnel: { persistAcrossRestart: true },
    }
    await atomicWriteFile(this.configPath, `${JSON.stringify(defaults, null, 2)}\n`, { mode: 0o600 })
    return this.configPath
  }

  async #hasSystemdUserBus() {
    if (!this.useSystemd || !this.serviceName) return false
    try {
      await execFileAsync('systemctl', ['--user', 'show-environment'], { timeout: 3000 })
      return true
    } catch {
      return false
    }
  }

  async #hasSystemdService() {
    if (!this.useSystemd || !this.serviceName) return false
    try {
      await execFileAsync('systemctl', ['--user', 'cat', this.serviceName], { timeout: 3000 })
      return true
    } catch {
      return false
    }
  }

  async #ensureSystemdService() {
    if (!this.useSystemd || !this.serviceName) return false
    const unitDir = join(homedir(), '.config', 'systemd', 'user')
    const unitPath = join(unitDir, this.serviceName)
    if (await this.#hasSystemdService()) {
      const existing = await readText(unitPath)
      const isAutoManaged = Boolean(existing && /auto-managed by dsh-(botmode|quay-bot)/u.test(existing))
      if (!isAutoManaged || !this.bin || existing.includes(`"${this.bin}"`)) {
        return true
      }
    }
    if (!(await this.#hasSystemdUserBus())) return false
    if (!this.bin || !existsSync(this.bin)) return false
    try {
      const runtime = await this.#resolveRuntime()
      if (runtime.runnable === false) return false
      const logDir = join(this.home, 'logs')
      await mkdir(unitDir, { recursive: true })
      await mkdir(logDir, { recursive: true })
      const workDir = dirname(dirname(this.bin))
      const envLines = [
        `Environment=HOME=${homedir()}`,
        'Environment=NODE_ENV=production',
        `Environment=DSH_REMOTE_HOME=${this.home}`,
      ]
      if (runtime.extraEnv.ELECTRON_RUN_AS_NODE) {
        envLines.push(`Environment=ELECTRON_RUN_AS_NODE=${runtime.extraEnv.ELECTRON_RUN_AS_NODE}`)
      }
      const unitBody = [
        '[Unit]',
        'Description=dsh-remote — DSH Gateway Local Relay (auto-managed by dsh-botmode)',
        'After=network-online.target',
        'Wants=network-online.target',
        '',
        '[Service]',
        'Type=simple',
        ...envLines,
        `WorkingDirectory=${workDir}`,
        `ExecStart="${runtime.command}" "${this.bin}" up --foreground --config "${this.configPath}"`,
        'Restart=always',
        'RestartSec=3',
        `StandardOutput=append:${join(logDir, 'relay.log')}`,
        `StandardError=append:${join(logDir, 'relay.log')}`,
        '',
        '[Install]',
        'WantedBy=default.target',
        '',
      ].join('\n')
      await writeFile(unitPath, unitBody, 'utf8')
      await execFileAsync('systemctl', ['--user', 'daemon-reload'], { timeout: 10_000 })
      await execFileAsync('systemctl', ['--user', 'enable', this.serviceName], { timeout: 10_000 }).catch(() => {})
      return true
    } catch (error) {
      this.logger?.warn?.(`botmode: auto-install ${this.serviceName} failed, falling back: ${String(error?.message ?? error)}`)
      return false
    }
  }

  async #startInProcessSupervisor() {
    if (this.#inProcessSupervisor) {
      const prev = this.#inProcessSupervisor
      this.#inProcessSupervisor = null
      await prev.shutdown('restart').catch(() => {})
    }
    const startedAt = Date.now()
    const config = this.#loadRemoteConfig()
    this.#inProcessSupervisor = await startSupervisor({
      config,
      logger: createRemoteLogger({ name: 'dsh-remote' }),
      registerSignals: false,
    })
    this.lastAction = {
      args: ['up', '--in-process'],
      ok: true,
      at: new Date().toISOString(),
      ms: Date.now() - startedAt,
      mode: 'in-process',
    }
  }

  async #resolveWorkDir() {
    await mkdir(this.home, { recursive: true }).catch(() => {})
    if (existsSync(this.home)) return this.home
    return homedir()
  }

  async #runDetachedUp({ timeoutMs = 120_000 } = {}) {
    await this.#ensureDefaultConfig().catch(() => {})
    if (await this.#ensureSystemdService()) {
      const startedAt = Date.now()
      await execFileAsync('systemctl', ['--user', 'start', this.serviceName], { timeout: 30_000 })
      this.lastAction = { args: ['systemctl', '--user', 'start', this.serviceName], ok: true, at: new Date().toISOString(), ms: Date.now() - startedAt }
      return
    }
    if (this.service) {
      const startedAt = Date.now()
      const installed = await this.service.ensure().catch((error) => {
        this.logger?.warn?.(`botmode: ${this.service.kind} ensure failed, falling back: ${String(error?.message ?? error)}`)
        return false
      })
      if (installed) {
        await this.service.start().catch((error) => {
          this.logger?.warn?.(`botmode: ${this.service.kind} start failed: ${String(error?.message ?? error)}`)
        })
        this.lastAction = { args: [this.service.kind, 'start'], ok: true, at: new Date().toISOString(), ms: Date.now() - startedAt, mode: this.service.kind }
        return
      }
    }
    const runtime = await this.#resolveRuntime()
    if (runtime.runnable === false) {
      this.logger?.warn?.('botmode: no runnable Node runtime found (Electron RunAsNode unavailable), using in-process supervisor')
      await this.#startInProcessSupervisor()
      return
    }
    if (this.useSystemd) {
      try {
        const unit = `dsh-remote-detached-${Date.now()}`
        const env = { ...process.env, ...runtime.extraEnv, DSH_REMOTE_HOME: this.home }
        const cwd = await this.#resolveWorkDir()
        const startedAt = Date.now()
        await execFileAsync(
          'systemd-run',
          ['--user', '--scope', `--unit=${unit}`, '--', runtime.command, this.bin, 'up'],
          { timeout: timeoutMs, env, cwd, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
        )
        this.lastAction = { args: ['systemd-run', 'up'], ok: true, at: new Date().toISOString(), ms: Date.now() - startedAt }
        return
      } catch (error) {
        this.logger?.warn?.(`botmode: systemd-run scope launch failed, falling back to direct up: ${String(error?.message ?? error)}`)
      }
    }
    try {
      await this.#run(['up'], { timeoutMs, runtime })
    } catch (error) {
      const msg = String(error?.message ?? error)
      if (!/ENOENT|EACCES|spawn/i.test(msg)) throw error
      this.logger?.warn?.(`botmode: detached dsh-remote up failed (${msg}), falling back to in-process supervisor`)
      await this.#startInProcessSupervisor()
    }
  }

  async #run(args, { timeoutMs = 90_000, runtime: providedRuntime = null } = {}) {
    const startedAt = Date.now()
    if (!this.bin || !existsSync(this.bin)) {
      const message = `未找到内置 dsh-remote 脚本（${this.bin ?? '未配置'}）`
      this.lastAction = { args, ok: false, at: new Date().toISOString(), ms: 0, error: message }
      throw new Error(`dsh-remote ${args.join(' ')} 失败：${message}`)
    }
    const runtime = providedRuntime || (await this.#resolveRuntime())
    const env = { ...process.env, ...runtime.extraEnv, DSH_REMOTE_HOME: this.home }
    const cwd = await this.#resolveWorkDir()
    try {
      const { stdout, stderr } = await execFileAsync(runtime.command, [this.bin, ...args], {
        timeout: timeoutMs,
        env,
        cwd,
        windowsHide: true,
        maxBuffer: 4 * 1024 * 1024,
      })
      this.lastAction = { args, ok: true, at: new Date().toISOString(), ms: Date.now() - startedAt }
      return { ok: true, stdout: String(stdout ?? '').trim(), stderr: String(stderr ?? '').trim() }
    } catch (error) {
      if (error?.code === 'ENOENT' || error?.code === 'EACCES') {
        cachedNodeRuntime = null
      }
      this.lastAction = {
        args,
        ok: false,
        at: new Date().toISOString(),
        ms: Date.now() - startedAt,
        error: String(error?.stderr || error?.message || error),
      }
      throw new Error(`dsh-remote ${args.join(' ')} 失败：${String(error?.stderr || error?.message || error).slice(0, 500)}`)
    }
  }

  async detectCloudflared() {
    const remoteMode = await this.#resolveRemoteMode()
    if (remoteMode === 'worker' || remoteMode === 'offline') {
      return { installed: true, path: null, needsDownload: false, source: null }
    }
    const cfg = await readJson(this.configPath)
    if (cfg?.public?.mode === 'none' || cfg?.public?.mode === 'funnel') {
      return { installed: true, path: null, needsDownload: false, source: cfg?.public?.downloadSource || null }
    }
    const configured = cfg?.public?.cloudflared || 'cloudflared'
    const found = await findInstalledCloudflared({ configured, home: this.home })
    return {
      installed: Boolean(found),
      path: found || null,
      needsDownload: !found,
      source: cfg?.public?.downloadSource || null,
    }
  }

  async installCloudflared(source = 'mirror') {
    const normalized = source === 'official' ? 'official' : 'mirror'
    const cfgPath = await this.#ensureDefaultConfig()
    const cfg = (await readJson(cfgPath)) || {}
    const binPath = await ensureCloudflaredBinary({
      configured: cfg?.public?.cloudflared || 'cloudflared',
      home: this.home,
      source: normalized,
      allowAutoInstall: true,
      logger: this.logger,
    })
    const nextCfg = {
      ...cfg,
      public: { ...(cfg.public || {}), downloadSource: normalized },
    }
    await atomicWriteFile(cfgPath, `${JSON.stringify(nextCfg, null, 2)}\n`, { mode: 0o600 }).catch(() => {})
    return { ok: true, installed: true, path: binPath, source: normalized }
  }

  /** 启动/复用本机 gateway-agent（主动反向连接中心 Cloudflare Worker）。 */
  async #ensureGatewayAgent({ localPort = 44691, forceRestart = false } = {}) {
    const identity = await this.ensureGatewayIdentity()
    if (!identity) return { ok: false, error: 'gateway-disabled' }

    if (!forceRestart && this.#inProcessAgent) {
      return { ok: true, pid: process.pid, reused: true, mode: 'in-process', identity }
    }

    const meta = await readJson(this.gatewayAgentPidPath)
    if (!forceRestart && meta?.pid > 0 && isAlive(meta.pid)) {
      if (
        meta.hostId === identity.hostId
        && meta.gatewayUrl === identity.gatewayUrl
        && Number(meta.localPort) === Number(localPort)
      ) {
        return { ok: true, pid: meta.pid, reused: true, identity }
      }
    }

    await this.#stopGatewayAgent()

    const runtime = await this.#resolveRuntime()
    if (runtime.runnable === false) {
      const agent = createGatewayAgent({
        gatewayUrl: identity.gatewayUrl,
        hostId: identity.hostId,
        secret: identity.secret,
        localPort,
        statusPath: this.gatewayAgentStatusPath,
        logger: this.logger,
      })
      agent.start()
      this.#inProcessAgent = agent
      await atomicWriteFile(
        this.gatewayAgentPidPath,
        `${JSON.stringify({ pid: process.pid, hostId: identity.hostId, gatewayUrl: identity.gatewayUrl, localPort, mode: 'in-process' })}\n`,
        { mode: 0o600 },
      )
      return { ok: true, pid: process.pid, reused: false, mode: 'in-process', identity }
    }

    const logDir = dirname(this.gatewayAgentLogPath)
    mkdirSync(logDir, { recursive: true })
    const logFd = openSync(this.gatewayAgentLogPath, 'a', 0o600)
    try {
      const child = spawn(runtime.command, [this.gatewayAgentPath, this.home, String(localPort)], {
        cwd: await this.#resolveWorkDir(),
        detached: true,
        windowsHide: true,
        stdio: ['ignore', logFd, logFd],
        env: { ...process.env, ...(runtime.extraEnv || {}), DSH_REMOTE_HOME: this.home },
      })
      child.unref()
      await atomicWriteFile(
        this.gatewayAgentPidPath,
        `${JSON.stringify({ pid: child.pid, hostId: identity.hostId, gatewayUrl: identity.gatewayUrl, localPort })}\n`,
        { mode: 0o600 },
      )
      return { ok: true, pid: child.pid, reused: false, identity }
    } finally {
      try { closeSync(logFd) } catch {}
    }
  }

  async #stopGatewayAgent() {
    if (this.#inProcessAgent) {
      try { this.#inProcessAgent.stop() } catch {}
      this.#inProcessAgent = null
    }
    const meta = await readJson(this.gatewayAgentPidPath)
    if (meta?.pid > 0 && meta.pid !== process.pid && isAlive(meta.pid)) {
      await this.#stopPid(meta.pid)
    }
    const legacyPid = Number(await readText(join(this.home, 'state', 'gateway-agent.pid')))
    if (Number.isInteger(legacyPid) && legacyPid > 0 && legacyPid !== process.pid && isAlive(legacyPid)) {
      await this.#stopPid(legacyPid)
    }
    await rm(this.gatewayAgentPidPath, { force: true }).catch(() => {})
    await rm(join(this.home, 'state', 'gateway-agent.pid'), { force: true }).catch(() => {})
    await rm(this.gatewayAgentStatusPath, { force: true }).catch(() => {})
  }

  /** DSH 启动时自动恢复中心网关连接（若本机已有运行中的 relay 或已初始化网关身份）。 */
  async resumeGatewayAgent() {
    if (!(await this.#usesWorkerRelay())) return false
    const runtime = await readJson(this.runtimePath)
    const relayAlive = Boolean(runtime && isAlive(runtime.pid))
    const identity = await readJson(this.gatewayIdentityPath)
    if (!relayAlive && !identity) return false
    const localPort = runtime?.listen?.port || this.#loadRemoteConfig().listen?.port || 44691
    const ag = await this.#ensureGatewayAgent({ localPort })
    if (ag.ok) {
      this.logger?.info?.(`botmode: central gateway agent ready (pid=${ag.pid}, host=${ag.identity.hostId})`)
      return true
    }
    return false
  }

  /** 设置自定义中转 Worker 地址（传空字符串恢复默认中心地址，同时切入长期使用模式）。 */
  async gatewaySetUrl({ gatewayUrl } = {}) {
    const raw = String(gatewayUrl ?? '').trim()
    const nextUrl = raw ? normalizeGatewayUrl(raw) : DEFAULT_GATEWAY_URL
    await atomicWriteFile(
      this.gatewayConfigPath,
      `${JSON.stringify({ mode: 'worker', gatewayUrl: nextUrl, updatedAt: new Date().toISOString() }, null, 2)}\n`,
      { mode: 0o600 },
    )
    await this.ensureGatewayIdentity({ gatewayUrl: nextUrl })
    const runtime = await readJson(this.runtimePath)
    if (runtime && isAlive(runtime.pid)) {
      await this.#ensureGatewayAgent({ localPort: runtime.listen?.port || 44691, forceRestart: true })
      await this.#waitForAgent({ timeoutMs: 12_000 })
    }
    return { ok: true, gatewayUrl: nextUrl, status: await this.status() }
  }

  /** 重置本机专属中转地址（生成全新 hostId + secret 并重连，旧地址立即失效）。 */
  async gatewayReset() {
    await this.#stopGatewayAgent()
    const nextIdentity = await this.ensureGatewayIdentity({ reset: true })
    const runtime = await readJson(this.runtimePath)
    if (runtime && isAlive(runtime.pid)) {
      await this.#ensureGatewayAgent({ localPort: runtime.listen?.port || 44691, forceRestart: true })
      await this.#waitForAgent({ timeoutMs: 12_000 })
    }
    return {
      ok: true,
      hostId: nextIdentity?.hostId ?? null,
      publicUrl: nextIdentity ? buildHostPublicUrl(nextIdentity.gatewayUrl, nextIdentity.hostId) : null,
      status: await this.status(),
    }
  }

  async #waitForAgent({ timeoutMs = 15_000 } = {}) {
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      const st = await readJson(this.gatewayAgentStatusPath)
      const meta = await readJson(this.gatewayAgentPidPath)
      const alive = Boolean((this.#inProcessAgent) || (meta?.pid && isAlive(meta.pid)))
      if (alive && st?.state === 'connected') return true
      await sleep(300)
    }
    return false
  }

  /** 读取中心中转链接（基于本地密钥环与连接密码实时组装，不硬编码任何密码）。 */
  #buildGatewayLinks(gwBase) {
    const config = this.#loadRemoteConfig()
    let link = null
    let appLink = null
    let pskKid = null
    try {
      const keyring = new KeyRing({
        statePath: keyRingPath(config.stateDir),
        rotateHours: config.tokens.rotateHours,
        graceMinutes: config.tokens.graceMinutes,
        relayRotateHours: config.e2e.relayKeyRotateHours,
      })
      link = keyring.link(gwBase)
      pskKid = keyring.activePsk()?.kid ?? null
      if (config.proxy.appBridge) {
        appLink = keyring.appLink(gwBase)
      }
    } catch {}
    let connectLink = null
    let connectEnabled = false
    try {
      const cp = new ConnectPassword({
        stateDir: config.stateDir,
        configPassword: config.proxy?.connectPassword ?? null,
      })
      connectEnabled = cp.enabled()
      const secret = cp.plaintext()
      if (connectEnabled && secret) {
        connectLink = `${gwBase}/__dsh/connect?password=${encodeURIComponent(secret)}`
      }
    } catch {}
    return { link, appLink, pskKid, connectLink, connectEnabled }
  }

  /** 运行态 + 中心中转状态 + 链接 + 二维码。 */
  async status({ qr = true } = {}) {
    const [runtime, savedTunnel, identity, agentMeta, agentStatus, cloudflared] = await Promise.all([
      readJson(this.runtimePath),
      readJson(this.tunnelStatePath),
      readJson(this.gatewayIdentityPath),
      readJson(this.gatewayAgentPidPath),
      readJson(this.gatewayAgentStatusPath),
      this.detectCloudflared(),
    ])
    const running = Boolean(runtime && isAlive(runtime.pid))
    const port = runtime?.listen?.port ?? null
    const localHealthy = running && port ? await probe(`http://127.0.0.1:${port}/__dsh/health`) : false

    const remoteMode = await this.#resolveRemoteMode()
    const publicMode = remoteMode === 'worker' ? 'worker' : 'quick'
    const hasGatewayIdentity = Boolean(identity?.hostId && identity?.secret && identity?.gatewayUrl)
    const workerRelayEnabled = remoteMode === 'worker'
    const configuredGatewayUrl = await this.#effectiveGatewayUrl()

    // 分支 A：长期使用模式（中心化 Cloudflare Workers 固定中转）
    // 无论是否已生成 gateway-identity，都严格走此分支，绝不落入分支 B 把旧的 trycloudflare.com 临时隧道地址泄露到长期模式
    if (workerRelayEnabled) {
      const agentPid = agentMeta?.pid ?? null
      const agentAlive = hasGatewayIdentity && Boolean(this.#inProcessAgent || (agentPid && isAlive(agentPid)))
      const agentState = !hasGatewayIdentity
        ? 'stopped'
        : (!agentAlive ? (running ? 'disconnected' : 'stopped') : (agentStatus?.state || 'connecting'))
      const agentConnected = agentAlive && agentState === 'connected'
      const gwBase = hasGatewayIdentity ? buildHostPublicUrl(identity.gatewayUrl, identity.hostId) : null
      const ready = Boolean(running && localHealthy && agentConnected && gwBase)

      const links = gwBase && running && agentAlive
        ? this.#buildGatewayLinks(gwBase)
        : (() => {
          let connectEnabled = Boolean(runtime?.connectEnabled)
          try {
            const cfg = this.#loadRemoteConfig()
            connectEnabled = new ConnectPassword({
              stateDir: cfg.stateDir,
              configPassword: cfg.proxy?.connectPassword ?? null,
            }).enabled()
          } catch {}
          return {
            link: null,
            appLink: null,
            pskKid: runtime?.pskKid ?? null,
            connectLink: null,
            connectEnabled,
          }
        })()

      const activeLink = ready ? links.link : null
      const activeAppLink = ready ? links.appLink : null
      const activeConnectLink = ready ? links.connectLink : null
      const parsed = parseGatewayLink(activeLink)

      const gateway = {
        mode: 'worker-relay',
        gatewayUrl: hasGatewayIdentity ? identity.gatewayUrl : configuredGatewayUrl,
        defaultGatewayUrl: DEFAULT_GATEWAY_URL,
        hostId: hasGatewayIdentity ? identity.hostId : null,
        publicUrl: gwBase,
        state: agentState,
        connected: agentConnected,
        pid: agentAlive ? agentPid : null,
        connectedAt: agentAlive ? (agentStatus?.connectedAt ?? null) : null,
        reconnects: agentAlive ? (agentStatus?.reconnects ?? 0) : 0,
        lastError: agentAlive ? (agentStatus?.lastError ?? null) : (running && hasGatewayIdentity ? '中转代理未运行' : null),
      }

      const payload = {
        ok: true,
        mode: 'worker',
        running,
        healthy: ready,
        localHealthy,
        tunnelReady: agentConnected,
        pid: runtime?.pid ?? null,
        port,
        publicUrl: ready ? gwBase : null,
        link: activeLink,
        appLink: activeAppLink,
        appBridge: Boolean(activeAppLink),
        connectLink: activeConnectLink,
        connectEnabled: links.connectEnabled,
        gateway,
        cloudflared,
        token: parsed?.key || parsed?.token || null,
        keyKind: parsed?.key ? 'psk' : parsed?.token ? 'legacy-token' : null,
        pskKid: links.pskKid ?? runtime?.pskKid ?? null,
        tunnel: {
          mode: 'worker-relay',
          protocol: 'wss',
          state: agentConnected ? 'running' : agentState,
          url: ready ? gwBase : null,
          pid: agentAlive ? agentPid : null,
          restarts: agentStatus?.reconnects ?? 0,
          lastError: gateway.lastError,
        },
        startedAt: runtime?.startedAt ?? null,
        bin: this.bin,
        home: this.home,
        supervisor: {
          kind: this.useSystemd ? 'systemd' : (this.service?.kind ?? 'detached'),
          managed: await this.#serviceManaged(),
        },
        lastAction: this.lastAction,
        checkedAt: new Date().toISOString(),
      }
      this.#attachQrs(payload, { qr, activeLink })
      return payload
    }

    // 分支 B：兼容直接读取旧 runtime.json / 离线单测模式
    const tunnelMode = runtime?.tunnel?.mode ?? null
    const tunnelState = runtime?.tunnel?.state ?? null
    const tunnelManaged = Boolean(tunnelMode && tunnelMode !== 'none')
    const tunnelPid = runtime?.tunnel?.pid ?? savedTunnel?.pid ?? null
    const tunnelNeedsPidCheck = Boolean(tunnelManaged && tunnelMode !== 'funnel' && Number.isInteger(tunnelPid) && tunnelPid > 0)
    const tunnelPidAlive = !tunnelNeedsPidCheck || isAlive(tunnelPid)
    let tunnelReady = !tunnelManaged || (
      tunnelState === 'running'
      && Boolean(runtime?.tunnel?.url || runtime?.publicUrl)
      && tunnelPidAlive
    )
    const metricsOrigin = runtime?.tunnel?.metricsOrigin ?? savedTunnel?.metricsOrigin ?? null
    if (running && tunnelReady && tunnelManaged && tunnelMode !== 'funnel' && metricsOrigin) {
      const readyProbe = await probeCloudflaredReady(metricsOrigin, 1000)
      if (readyProbe.reachable && !readyProbe.ready) {
        tunnelReady = false
      }
    }
    const activeLink = running && tunnelReady ? (runtime?.link || null) : null
    const activeAppLink = running && tunnelReady ? (runtime?.appLink ?? null) : null
    const activePublicUrl = running && tunnelReady ? (runtime?.publicUrl ?? null) : null
    const activeConnectLink = running && tunnelReady ? (runtime?.connectLink ?? null) : null
    const health = localHealthy && tunnelReady
    const parsed = parseGatewayLink(activeLink)
    const effectiveTunnelState = running && tunnelManaged && !tunnelPidAlive
      ? 'exited'
      : (runtime?.tunnel?.state ?? null)

    const payload = {
      ok: true,
      mode: publicMode,
      running,
      healthy: health,
      localHealthy,
      tunnelReady: running ? tunnelReady : false,
      pid: runtime?.pid ?? null,
      port,
      publicUrl: activePublicUrl ?? parsed?.origin ?? null,
      link: activeLink || null,
      appLink: activeAppLink,
      appBridge: Boolean(activeAppLink),
      connectLink: activeConnectLink,
      connectEnabled: Boolean(activeConnectLink && runtime?.connectEnabled),
      gateway: workerRelayEnabled ? {
        mode: 'worker-relay',
        gatewayUrl: configuredGatewayUrl,
        defaultGatewayUrl: DEFAULT_GATEWAY_URL,
        hostId: null,
        publicUrl: null,
        state: 'stopped',
        connected: false,
        pid: null,
        connectedAt: null,
        reconnects: 0,
        lastError: null,
      } : null,
      cloudflared,
      token: parsed?.key || parsed?.token || null,
      keyKind: parsed?.key ? 'psk' : parsed?.token ? 'legacy-token' : null,
      pskKid: runtime?.pskKid ?? null,
      tunnel: runtime?.tunnel
        ? {
          mode: runtime.tunnel.mode,
          protocol: runtime.tunnel.protocol ?? null,
          state: effectiveTunnelState,
          url: tunnelReady ? runtime.tunnel.url : null,
          pid: tunnelPid,
          metricsOrigin,
          restarts: runtime.tunnel.restarts,
          lastError: runtime.tunnel.lastError ?? (!tunnelPidAlive ? '隧道进程已退出' : null),
        }
        : null,
      startedAt: runtime?.startedAt ?? null,
      bin: this.bin,
      home: this.home,
      supervisor: {
        kind: this.useSystemd ? 'systemd' : (this.service?.kind ?? 'detached'),
        managed: await this.#serviceManaged(),
      },
      lastAction: this.lastAction,
      checkedAt: new Date().toISOString(),
    }
    this.#attachQrs(payload, { qr, activeLink })
    return payload
  }

  #attachQrs(payload, { qr, activeLink }) {
    if (!qr) return
    // 按需仅生成前端当前实际展示的那 1 张二维码（避免一次塞入 5 份 40KB+ SVG 拖慢远程接口）
    if (payload.connectLink) {
      try {
        payload.connectQrDataUrl = qrDataUrl(payload.connectLink)
      } catch (error) {
        payload.connectQrError = String(error?.message ?? error)
      }
      return
    }
    if (payload.appLink) {
      try {
        payload.appQrDataUrl = qrDataUrl(payload.appLink)
      } catch (error) {
        payload.appQrError = String(error?.message ?? error)
      }
      return
    }
    if (activeLink) {
      try {
        payload.svg = qrSvg(activeLink)
        payload.qrDataUrl = qrDataUrl(activeLink)
      } catch (error) {
        payload.qrError = String(error?.message ?? error)
      }
    }
  }

  /** 启动/恢复远程中转服务（本地 relay + 中心 Cloudflare Worker 反向连接），并发自动去重。 */
  async up({ source, restart = false } = {}) {
    if (this.#upInFlight) return this.#upInFlight
    const task = this.#doUp({ source, restart }).finally(() => {
      if (this.#upInFlight === task) this.#upInFlight = null
    })
    this.#upInFlight = task
    return task
  }

  async #doUp({ source, restart = false } = {}) {
    let before = await this.status({ qr: false })
    const useWorker = await this.#usesWorkerRelay()
    const alreadyReady = useWorker
      ? Boolean(before.running && before.localHealthy && before.gateway?.connected && before.link && before.appLink)
      : Boolean(before.running && before.healthy && before.link && before.appLink)
    if (!restart && alreadyReady) {
      return { ...(await this.status()), started: false, message: '网关已在线' }
    }
    if (!this.bin || !existsSync(this.bin)) {
      await this.#run(['up'], { timeoutMs: 30_000 })
    }
    if (!useWorker && before.cloudflared?.needsDownload) {
      if (!source) {
        return { ...(await this.status()), started: false, needsCloudflared: true }
      }
      await this.installCloudflared(source)
      if (before.running) {
        await this.down().catch(() => {})
        before = await this.status({ qr: false })
      }
    } else if (restart && before.running) {
      await this.down().catch(() => {})
      before = await this.status({ qr: false })
    } else if (before.running) {
      const tunnelState = before.tunnel?.state
      const tunnelBroken = !useWorker && (tunnelState === 'backoff' || tunnelState === 'error' || tunnelState === 'exited')
      if (tunnelBroken || !before.localHealthy) {
        this.logger?.warn?.(`botmode: remote gateway running but unhealthy/degraded (tunnel=${tunnelState ?? 'unknown'}), restarting cleanly`)
        await this.down().catch(() => {})
        before = await this.status({ qr: false })
      }
    }

    // 1) 确保本地 relay（127.0.0.1:44691）在运行；长期使用模式下禁止残留旧的 cloudflared 临时隧道进程
    if (useWorker) {
      await this.#ensureDefaultConfig().catch(() => {})
      const cfg = (await readJson(this.configPath)) || {}
      if (cfg?.public?.mode && cfg.public.mode !== 'none') {
        const nextCfg = {
          ...cfg,
          public: { ...(cfg.public || {}), mode: 'none', hostname: null, tunnelToken: null, refreshCommand: null },
        }
        await atomicWriteFile(this.configPath, `${JSON.stringify(nextCfg, null, 2)}\n`, { mode: 0o600 }).catch(() => {})
        if (before.running) {
          await this.down().catch(() => {})
          before = await this.status({ qr: false })
        }
      }
    }
    if (!before.running || !before.localHealthy) {
      await this.#runDetachedUp({ timeoutMs: 120_000 })
      const deadline = Date.now() + 30_000
      while (Date.now() < deadline) {
        const runtime = await readJson(this.runtimePath)
        const port = runtime?.listen?.port
        if (runtime && isAlive(runtime.pid) && port && (await probe(`http://127.0.0.1:${port}/__dsh/health`))) {
          break
        }
        await sleep(300)
      }
    }

    // 2) 中心 Cloudflare Worker 模式：启动/重连 gateway-agent
    if (useWorker) {
      const runtime = await readJson(this.runtimePath)
      const localPort = runtime?.listen?.port || this.#loadRemoteConfig().listen?.port || 44691
      await this.#ensureGatewayAgent({ localPort, forceRestart: restart })
      await this.#waitForAgent({ timeoutMs: 20_000 })
      return { ...(await this.status()), started: true }
    }

    return this.#waitFor({ timeoutMs: 90_000 }).then((state) => ({ ...state, started: true }))
  }

  async #waitFor({ timeoutMs = 90_000 } = {}) {
    const deadline = Date.now() + timeoutMs
    let last = null
    while (Date.now() < deadline) {
      last = await this.status({ qr: false })
      if (last.running && last.healthy && last.link && last.appLink) return this.status()
      await sleep(1000)
    }
    return { ...(last ?? (await this.status())), timeout: true }
  }

  /** 轮换对外 E2E 密钥（进程内原子写入密钥环与运行态）。 */
  async rotate() {
    const startedAt = Date.now()
    const before = await this.status({ qr: false })
    try {
      const config = this.#loadRemoteConfig()
      await mkdir(config.stateDir, { recursive: true })
      const keyring = new KeyRing({
        statePath: keyRingPath(config.stateDir),
        rotateHours: config.tokens.rotateHours,
        graceMinutes: config.tokens.graceMinutes,
        relayRotateHours: config.e2e.relayKeyRotateHours,
      })
      const next = keyring.rotatePsk(Date.now(), { force: true })
      const runtime = await readJson(this.runtimePath)
      const base = before.publicUrl ?? runtime?.publicUrl ?? config.proxy.publicUrl
      const nextLink = base ? keyring.link(base) : null
      if (runtime && nextLink) {
        await atomicWriteFile(
          this.runtimePath,
          `${JSON.stringify({ ...runtime, link: nextLink, pskKid: next.kid }, null, 2)}\n`,
          { mode: 0o600 },
        )
      }
      if (nextLink) {
        await atomicWriteFile(this.linkPath, `${nextLink}\n`, { mode: 0o600 })
      }
      this.lastAction = { args: ['rotate', '--psk'], ok: true, at: new Date().toISOString(), ms: Date.now() - startedAt, mode: 'in-process' }
      const latest = await this.status()
      return { ...latest, rotated: Boolean(latest.link && latest.link !== before.link) }
    } catch (error) {
      const detail = String(error?.message || error).slice(0, 500)
      this.lastAction = { args: ['rotate', '--psk'], ok: false, at: new Date().toISOString(), ms: Date.now() - startedAt, error: detail, mode: 'in-process' }
      throw new Error(`dsh-remote rotate --psk 失败：${detail}`)
    }
  }

  /** 轮换 App 直连令牌（旧令牌立即失效）。 */
  async rotateApp() {
    const startedAt = Date.now()
    const before = await this.status({ qr: false })
    if (!before.appLink) {
      const reason = before.running && !before.tunnelReady
        ? 'tunnel-not-ready'
        : 'app-bridge-disabled'
      return { ...before, rotated: false, error: reason }
    }
    try {
      const config = this.#loadRemoteConfig()
      if (!config.proxy.appBridge) {
        return { ...before, rotated: false, error: 'app-bridge-disabled' }
      }
      await mkdir(config.stateDir, { recursive: true })
      const keyring = new KeyRing({
        statePath: keyRingPath(config.stateDir),
        rotateHours: config.tokens.rotateHours,
        graceMinutes: config.tokens.graceMinutes,
        relayRotateHours: config.e2e.relayKeyRotateHours,
      })
      const token = keyring.rotateAppToken()
      const runtime = await readJson(this.runtimePath)
      const base = before.publicUrl ?? runtime?.publicUrl ?? config.proxy.publicUrl
      const nextAppLink = base && token ? `${String(base).replace(/\/+$/u, '')}/?token=${token}` : null
      if (runtime && nextAppLink) {
        await atomicWriteFile(
          this.runtimePath,
          `${JSON.stringify({ ...runtime, appLink: nextAppLink }, null, 2)}\n`,
          { mode: 0o600 },
        )
      }
      this.lastAction = { args: ['rotate', '--app'], ok: true, at: new Date().toISOString(), ms: Date.now() - startedAt, mode: 'in-process' }
      const latest = await this.status()
      return { ...latest, rotated: Boolean(latest.appLink && latest.appLink !== before.appLink) }
    } catch (error) {
      const detail = String(error?.message || error).slice(0, 500)
      this.lastAction = { args: ['rotate', '--app'], ok: false, at: new Date().toISOString(), ms: Date.now() - startedAt, error: detail, mode: 'in-process' }
      throw new Error(`dsh-remote rotate --app 失败：${detail}`)
    }
  }

  /** 设置自托管连接密码（长驻 relay 通过 mtime 监听 1.5s 内生效）。 */
  async setConnectPassword(password) {
    const startedAt = Date.now()
    const config = this.#loadRemoteConfig()
    await mkdir(config.stateDir, { recursive: true })
    const cp = new ConnectPassword({
      stateDir: config.stateDir,
      configPassword: config.proxy?.connectPassword ?? null,
    })
    try {
      if (typeof password !== 'string' || password.length === 0) {
        cp.set('')
        const runtime = await readJson(this.runtimePath)
        if (runtime) {
          await atomicWriteFile(
            this.runtimePath,
            `${JSON.stringify({ ...runtime, connectEnabled: false, connectLink: null }, null, 2)}\n`,
            { mode: 0o600 },
          )
        }
        this.lastAction = { args: ['password', 'clear'], ok: true, at: new Date().toISOString(), ms: Date.now() - startedAt, mode: 'in-process' }
        return { ...(await this.status()), connectEnabled: false }
      }
      if (!cp.set(password)) throw new Error('写入连接密码失败')
      const before = await this.status({ qr: false })
      const runtime = await readJson(this.runtimePath)
      const base = before.publicUrl ?? runtime?.publicUrl ?? config.proxy?.publicUrl ?? null
      const secret = cp.plaintext()
      const link = base && secret
        ? `${String(base).replace(/\/+$/u, '')}/__dsh/connect?password=${encodeURIComponent(secret)}`
        : null
      if (runtime) {
        await atomicWriteFile(
          this.runtimePath,
          `${JSON.stringify({ ...runtime, connectEnabled: true, connectLink: link }, null, 2)}\n`,
          { mode: 0o600 },
        )
      }
      this.lastAction = { args: ['password', 'set'], ok: true, at: new Date().toISOString(), ms: Date.now() - startedAt, mode: 'in-process' }
      return { ...(await this.status()), connectEnabled: true, connectLink: link }
    } catch (error) {
      const detail = String(error?.message || error).slice(0, 500)
      this.lastAction = { args: ['password', 'set'], ok: false, at: new Date().toISOString(), ms: Date.now() - startedAt, error: detail, mode: 'in-process' }
      throw new Error(`设置连接密码失败：${detail}`)
    }
  }

  async #stopPid(pid) {
    if (!Number.isInteger(pid) || pid <= 0 || pid === process.pid || !isAlive(pid)) return
    try { process.kill(pid, 'SIGTERM') } catch {}
    for (let i = 0; i < 30; i += 1) {
      if (!isAlive(pid)) break
      await sleep(100)
    }
    if (isAlive(pid)) {
      try { process.kill(pid, 'SIGKILL') } catch {}
      for (let i = 0; i < 20; i += 1) {
        if (!isAlive(pid)) break
        await sleep(100)
      }
    }
  }

  async #stopTunnelProcess() {
    const saved = await readJson(this.tunnelStatePath)
    const tunnelPid = saved?.pid
    if (Number.isInteger(tunnelPid) && tunnelPid > 0 && tunnelPid !== process.pid && isAlive(tunnelPid)) {
      await this.#stopPid(tunnelPid)
    }
    await rm(this.tunnelStatePath, { force: true }).catch(() => {})
  }

  async down() {
    const startedAt = Date.now()
    const before = await this.status({ qr: false })
    const savedTunnel = await readJson(this.tunnelStatePath)
    const hasOrphanTunnel = Boolean(savedTunnel?.pid && savedTunnel.pid !== process.pid && isAlive(savedTunnel.pid))
    const agentMeta = await readJson(this.gatewayAgentPidPath)
    const hasAgent = Boolean(this.#inProcessAgent || (agentMeta?.pid && isAlive(agentMeta.pid)))

    if (!before.running && !this.#inProcessSupervisor && !hasOrphanTunnel && !hasAgent) {
      return { ...before, stopped: false, message: '网关未在运行' }
    }

    await this.#stopGatewayAgent()

    if (this.#inProcessSupervisor) {
      const supervisor = this.#inProcessSupervisor
      this.#inProcessSupervisor = null
      await supervisor.shutdown('manual', { keepTunnel: false }).catch(() => {})
      await this.#stopTunnelProcess()
      this.lastAction = { args: ['stop', '--in-process'], ok: true, at: new Date().toISOString(), ms: Date.now() - startedAt, mode: 'in-process' }
    } else if (await this.#hasSystemdService()) {
      await execFileAsync('systemctl', ['--user', 'stop', this.serviceName], { timeout: 30_000 })
      await this.#stopTunnelProcess()
      await rm(this.runtimePath, { force: true }).catch(() => {})
      this.lastAction = { args: ['systemctl', '--user', 'stop', this.serviceName], ok: true, at: new Date().toISOString(), ms: Date.now() - startedAt }
    } else if (this.service && await this.#serviceManaged()) {
      await this.service.stop().catch((error) => {
        this.logger?.warn?.(`botmode: ${this.service.kind} stop failed: ${String(error?.message ?? error)}`)
      })
      const runtime = await readJson(this.runtimePath)
      await this.#stopPid(runtime?.pid)
      await this.#stopTunnelProcess()
      await rm(this.runtimePath, { force: true }).catch(() => {})
      this.lastAction = { args: [this.service.kind, 'stop'], ok: true, at: new Date().toISOString(), ms: Date.now() - startedAt, mode: this.service.kind }
    } else {
      const runtime = await readJson(this.runtimePath)
      const pid = runtime?.pid
      await this.#stopPid(pid)
      await this.#stopTunnelProcess()
      if (!pid || pid === process.pid || !isAlive(pid)) {
        await rm(this.runtimePath, { force: true }).catch(() => {})
      }
      this.lastAction = { args: ['stop'], ok: true, at: new Date().toISOString(), ms: Date.now() - startedAt, mode: 'in-process' }
    }
    await sleep(300)
    await rm(this.linkPath, { force: true }).catch(() => {})
    return { ...(await this.status()), stopped: true }
  }

  /** 插件卸载 / 热重载时优雅释放进程内资源。 */
  async dispose() {
    let changed = false
    if (this.#inProcessAgent) {
      try { this.#inProcessAgent.stop() } catch {}
      this.#inProcessAgent = null
      changed = true
    }
    if (this.#inProcessSupervisor) {
      const supervisor = this.#inProcessSupervisor
      this.#inProcessSupervisor = null
      await supervisor.shutdown('dispose').catch(() => {})
      changed = true
    }
    return changed
  }

  inspectLink(text) {
    return inspectLink(text)
  }
}
