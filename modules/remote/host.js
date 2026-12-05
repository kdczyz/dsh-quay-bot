/**
 * 桌面端「Remote」入口：把 dsh-remote 网关（Cloudflare 隧道 + 端到端加密）包成一层薄控制面。
 *
 * 这里不重新实现隧道，只做四件事：
 *   1. 读运行态（`~/.dsh-remote/state/runtime.json`、`link.txt`）并探活；
 *   2. 需要时调用 `dsh-remote up` 起网关，等到本地 /__dsh/health 为 200 再返回；
 *   3. 轮换对外密钥（`dsh-remote rotate`）并回传新链接；
 *   4. 把链接渲染成二维码（host/qr.js），供客户端直接显示。
 *
 * 进程调用一律 execFile + 参数数组，不经过 shell。
 */
import { execFile } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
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
import { ensureCloudflaredBinary, findInstalledCloudflared, probeCloudflaredReady } from './src/tunnel.mjs'
import { createLogger as createRemoteLogger } from './src/util.mjs'

const execFileAsync = promisify(execFile)
const HERE = dirname(fileURLToPath(import.meta.url))
const BUNDLED_BIN = join(HERE, 'bin', 'dsh-remote.mjs')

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
    list.push('node.exe', 'node')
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
  } else if (platform === 'darwin') {
    list.push(
      'node',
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
    )
  } else {
    list.push(
      'node',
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
    )
  }
  return [...new Set(list.filter(Boolean))]
}

async function probeNodeMajor(command, extraEnv = {}) {
  try {
    const { stdout } = await execFileAsync(command, ['-p', 'process.versions.node'], {
      timeout: 5_000,
      windowsHide: true,
      env: { ...process.env, ...extraEnv },
    })
    const match = /^(\d+)\./.exec(String(stdout ?? '').trim())
    return match ? Number(match[1]) : 0
  } catch {
    return 0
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

/**
 * 解析可执行 dsh-remote.mjs 的 Node 运行时（兼容 Linux / macOS / Windows 及 Electron 桌面端）：
 * - 非 Electron 且 execPath 为标准 `node`：直接使用当前 `process.execPath`；
 * - Electron 环境（或 `execPath` 指向 `.app/Contents/MacOS/...` 等宿主壳）：
 *   1) 优先选用宿主机已安装的独立 `node` (>= 20)，包含 Homebrew / nvm / fnm / Volta / mise / asdf；
 *   2) 宿主机未安装 `node` 时，回退到 `process.execPath` 并注入 `ELECTRON_RUN_AS_NODE=1`（仅探测通过才缓存并标记 runnable=true，避免拉起新 GUI 窗口或缓存坏路径）。
 */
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
  for (const candidate of systemNodeCandidates(platform, env)) {
    const major = await probe(candidate, {})
    if (major >= 20) {
      const resolved = attachRuntimeMeta({ command: candidate, extraEnv: {} }, true)
      if (useCache) cachedNodeRuntime = resolved
      return resolved
    }
  }
  const electronFallback = { command: execPath, extraEnv: { ELECTRON_RUN_AS_NODE: '1' } }
  const fallbackMajor = await probe(execPath, electronFallback.extraEnv)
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
    // 跳过 dsh-remote 自身的 relay cookie，避免自循环；只取宿主机真实 dsh-auth-* cookie
    if (name.startsWith('dsh-auth-') && name !== 'dsh-auth-relay') {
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
  #upInFlight = null
  #resolveRuntime = null

  constructor({ home = DEFAULT_HOME, bin, logger = console, serviceName = 'dsh-remote.service', useSystemd, resolveRuntime } = {}) {
    this.home = home
    this.bin = bin || BIN_CANDIDATES.find((candidate) => existsSync(candidate)) || BUNDLED_BIN
    this.logger = logger
    this.serviceName = serviceName
    this.useSystemd = useSystemd ?? (home === DEFAULT_HOME && !bin && process.platform === 'linux')
    this.#resolveRuntime = typeof resolveRuntime === 'function' ? resolveRuntime : () => resolveNodeRuntime()
    this.runtimePath = join(home, 'state', 'runtime.json')
    this.tunnelStatePath = join(home, 'state', 'tunnel.json')
    this.hintPath = join(home, 'state', 'upstream-hint.json')
    this.configPath = join(home, 'config.json')
    this.linkPath = join(home, 'link.txt')
    this.lastAction = null
  }

  #loadRemoteConfig() {
    return loadConfig({
      configPath: existsSync(this.configPath) ? this.configPath : undefined,
      env: { ...process.env, DSH_REMOTE_HOME: this.home },
    })
  }

  /**
   * 记录当前活跃 `dsh web` / Electron 内嵌网关的真实监听地址与鉴权信息到 `state/upstream-hint.json`。
   * 即使用户在 Linux / macOS / Windows 裸跑 `dsh web` 或桌面端（无日志文件），dsh-remote 也能零配置自动对接。
   */
  async recordUpstreamHintFromRequest(req) {
    try {
      const port = Number(req?.socket?.localPort)
      if (!Number.isInteger(port) || port <= 0) return false
      const host = normalizeSocketHost(req?.socket?.localAddress)
      const cookieHeader = req?.headers?.cookie
      const cookie = extractDshAuthCookie(cookieHeader)
      // 跳过仅来自 dsh-remote 自身的 relay 请求，避免自循环或覆盖真实 cookie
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
      public: { mode: 'quick' },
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

  /**
   * Linux + systemd --user 环境下首次启动时自动安装独立的 `dsh-remote.service`，
   * 让 dsh-remote / cloudflared 脱离 dsh-web.service 的 cgroup，避免 dsh 重启导致隧道断联。
   * 若已存在的自动托管 unit 指向了失效/旧版脚本路径，则自动刷新 unit 并 daemon-reload。
   */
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
      // 自动托管 unit 的脚本路径已变更（例如从旧路径/旧插件升级），下方重写刷新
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
        'Description=dsh-remote — DSH Gateway Remote Tunnel (auto-managed by dsh-botmode)',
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
    // 绝不能把 cwd 设在 node_modules/dsh-quay-bot 内：Windows NTFS 下任何存活子进程
    // （dsh-remote / cloudflared）持有该目录句柄都会导致 pnpm 升级重命名报 ERR_PNPM_EPERM。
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
    const runtime = await this.#resolveRuntime()
    // 若 Electron 禁用了 RunAsNode 且宿主机未安装独立 Node (>=20)，直接进程内自托管，绝不拉起 Electron GUI 窗口或撞 ENOENT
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
      // 兜底：若派发子进程失败，直接进程内托管 supervisor（cloudflared 仍是独立原生进程）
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
    const cfg = await readJson(this.configPath)
    if (cfg?.public?.mode === 'none' || cfg?.public?.mode === 'funnel') {
      return {
        installed: true,
        path: null,
        needsDownload: false,
        source: cfg?.public?.downloadSource || null,
      }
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
    return {
      ok: true,
      installed: true,
      path: binPath,
      source: normalized,
    }
  }

  /** 运行态 + 链接 + 二维码 + cloudflared 安装态。 */
  async status({ qr = true } = {}) {
    const [runtime, savedTunnel, cloudflared] = await Promise.all([
      readJson(this.runtimePath),
      readJson(this.tunnelStatePath),
      this.detectCloudflared(),
    ])
    const running = Boolean(runtime && isAlive(runtime.pid))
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
    // 绝不暴露已停止进程、已退出 cloudflared 或 backoff 残留的旧失效链接
    const activeLink = running && tunnelReady ? (runtime?.link || null) : null
    const activeAppLink = running && tunnelReady ? (runtime?.appLink ?? null) : null
    const activePublicUrl = running && tunnelReady ? (runtime?.publicUrl ?? null) : null
    const activeConnectLink = running && tunnelReady ? (runtime?.connectLink ?? null) : null
    const port = runtime?.listen?.port ?? null
    const localHealthy = running && port ? await probe(`http://127.0.0.1:${port}/__dsh/health`) : false
    const health = localHealthy && tunnelReady
    const parsed = parseGatewayLink(activeLink)
    const effectiveTunnelState = running && tunnelManaged && !tunnelPidAlive
      ? 'exited'
      : (runtime?.tunnel?.state ?? null)
    const payload = {
      ok: true,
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
          lastError: runtime.tunnel.lastError ?? (!tunnelPidAlive ? 'cloudflared 隧道进程已退出' : null),
        }
        : null,
      startedAt: runtime?.startedAt ?? null,
      bin: this.bin,
      home: this.home,
      lastAction: this.lastAction,
      checkedAt: new Date().toISOString(),
    }
    if (qr && activeLink) {
      try {
        payload.svg = qrSvg(activeLink)
        payload.qrDataUrl = qrDataUrl(activeLink)
      } catch (error) {
        payload.qrError = String(error?.message ?? error)
      }
    }
    if (qr && payload.appLink) {
      try {
        payload.appQrDataUrl = qrDataUrl(payload.appLink)
      } catch (error) {
        payload.appQrError = String(error?.message ?? error)
      }
    }
    if (qr && payload.connectLink) {
      try {
        payload.connectQrDataUrl = qrDataUrl(payload.connectLink)
        payload.connectSvg = qrSvg(payload.connectLink)
      } catch (error) {
        payload.connectQrError = String(error?.message ?? error)
      }
    }
    return payload
  }

  /** 确保网关在线（首次缺少 cloudflared 时需由用户选择下载源后再下载并启动）；并发调用自动去重。 */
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
    if (!restart && before.running && before.healthy && before.link && before.appLink) {
      return { ...(await this.status()), started: false, message: '网关已在线' }
    }
    if (!this.bin || !existsSync(this.bin)) {
      await this.#run(['up'], { timeoutMs: 30_000 })
    }
    if (before.cloudflared?.needsDownload) {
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
      const tunnelBroken = tunnelState === 'backoff' || tunnelState === 'error' || tunnelState === 'exited'
      if (tunnelBroken || !before.localHealthy) {
        // 清理旧版本僵尸进程或已陷入退避死循环的坏隧道进程后干净重启
        this.logger?.warn?.(`botmode: remote gateway running but unhealthy/degraded (tunnel=${tunnelState ?? 'unknown'}), restarting cleanly`)
        await this.down().catch(() => {})
        before = await this.status({ qr: false })
      } else if (!before.link || !before.appLink) {
        return this.#waitFor({ timeoutMs: 30_000, expectPid: null }).then((state) => ({ ...state, started: false }))
      }
    }
    await this.#runDetachedUp({ timeoutMs: 120_000 })
    return this.#waitFor({ timeoutMs: 90_000, expectPid: null }).then((state) => ({ ...state, started: true }))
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

  /** 轮换对外密钥（进程内原子写入密钥环与运行态，不依赖外部 spawn）。 */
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
      const base = runtime?.publicUrl ?? before.publicUrl ?? config.proxy.publicUrl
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

  /** 轮换 App 直连令牌（进程内原子写入密钥环与运行态，不依赖外部 spawn，旧令牌立即失效）。 */
  async rotateApp() {
    const startedAt = Date.now()
    const before = await this.status({ qr: false })
    if (!before.appLink) {
      const reason = before.running && before.tunnel && !before.tunnelReady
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
      const base = runtime?.publicUrl ?? before.publicUrl ?? config.proxy.publicUrl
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

  /** 设置自托管连接密码（远程模块设置入口）。长驻 relay 通过 mtime 监听 1.5s 内生效。 */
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
      const runtime = await readJson(this.runtimePath)
      const base = runtime?.publicUrl ?? config.proxy?.publicUrl ?? null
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
    if (!before.running && !this.#inProcessSupervisor && !hasOrphanTunnel) {
      return { ...before, stopped: false, message: '网关未在运行' }
    }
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

  /** 插件卸载 / 热重载时优雅释放进程内自托管的 supervisor（底层 cloudflared 默认保活复用域名）。 */
  async dispose() {
    if (!this.#inProcessSupervisor) return false
    const supervisor = this.#inProcessSupervisor
    this.#inProcessSupervisor = null
    await supervisor.shutdown('dispose').catch(() => {})
    return true
  }

  /** 校验手输链接 / 扫码内容。 */
  inspectLink(text) {
    return inspectLink(text)
  }
}