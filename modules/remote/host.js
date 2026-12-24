/**
 * 桌面端「Remote」入口：本地安全中继（127.0.0.1:44691，端到端加密 / 密码会话 / 上游 Cookie 自动维护）
 * + 持久连接走自建直连中继（反向 WebSocket 中转，免装 cloudflared）；原 Cloudflare 云中继入口已下线。
 *
 * 进程调用一律 execFile / spawn + 参数数组，不经过 shell。
 */
import { execFile, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { closeSync, existsSync, mkdirSync, openSync, readdirSync } from 'node:fs'
import { chmod, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { homedir, hostname as osHostname } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { qrDataUrl, qrSvg } from './qr.js'
import { loadConfig } from './src/config.mjs'
import { KeyRing, keyRingPath } from './src/keys.mjs'
import { ConnectPassword } from './src/password.mjs'
import { CredentialStore } from './src/credentials.mjs'
import { startSupervisor } from './src/supervisor.mjs'
import { createServiceManager } from './src/service.mjs'
import { ensureCloudflaredBinary, findInstalledCloudflared, probeCloudflaredReady } from './src/tunnel.mjs'
import { createGatewayAgent } from './src/gateway-agent.mjs'
import { createLogger as createRemoteLogger } from './src/util.mjs'
import { fetchWithProxy, isHttpOriginAllowed, parseHttpAllowlist } from './src/net-policy.mjs'
import { IdentityPinStore } from './src/identity-pin-store.mjs'
import {
  ALL_RELAY_URLS,
  BACKUP_RELAY_URLS,
  PRIMARY_RELAY_URL,
  buildRelayCandidateList,
  buildTransportPlan,
  createRelayCircuitBreaker,
  defaultRelayCircuitBreaker,
  discoverHostGateway,
  fetchRelayWithFailover,
  invalidateRoutingCache,
  isBuiltInRelayUrl,
  selectReachableRelay,
} from './src/relay-router.mjs'

const execFileAsync = promisify(execFile)
const HERE = dirname(fileURLToPath(import.meta.url))
const BUNDLED_BIN = join(HERE, 'bin', 'dsh-remote.mjs')

/**
 * 持久连接只保留中继连接（自建直连中转 quaybot.cc.cd）。
 * 原「通道 1 · Cloudflare 云中继」入口已整条下线，旧配置里的 Cloudflare 地址在读取时自动迁移到中继连接。
 */
export const GATEWAY_RELAY_URL = PRIMARY_RELAY_URL
export const GATEWAY_RELAY_FALLBACK_URLS = BACKUP_RELAY_URLS
export const GATEWAY_RELAY_ALL_URLS = ALL_RELAY_URLS
export {
  IdentityPinStore,
  buildRelayCandidateList,
  buildTransportPlan,
  createRelayCircuitBreaker,
  defaultRelayCircuitBreaker,
  discoverHostGateway,
  fetchRelayWithFailover,
  invalidateRoutingCache,
  isBuiltInRelayUrl,
  isHttpOriginAllowed,
  parseHttpAllowlist,
  selectReachableRelay,
}
/** 已下线的 Cloudflare 云中继地址：仅用于识别并迁移旧偏好，不再作为可选入口。 */
const RETIRED_CLOUDFLARE_GATEWAY_URL = 'https://mibaot.us.ci'
/** 兼容旧调用方：默认中转地址即中继连接。 */
export const DEFAULT_GATEWAY_URL = GATEWAY_RELAY_URL
export const SECONDARY_GATEWAY_URL = GATEWAY_RELAY_URL
export const GATEWAY_CHANNELS = Object.freeze([
  { id: 'self', url: GATEWAY_RELAY_URL },
])

export function resolveGatewayChannel(gatewayUrl) {
  if (!gatewayUrl) return 'self'
  try {
    const normalized = normalizeGatewayUrl(gatewayUrl)
    if (normalized === GATEWAY_RELAY_URL) return 'self'
  } catch {}
  return 'custom'
}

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
    const response = await fetchWithProxy(url, { signal: controller.signal, redirect: 'manual' })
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
  if (!trimmed) return GATEWAY_RELAY_URL
  const parsed = new URL(trimmed)
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('中转地址必须以 https:// 或 http:// 开头')
  }
  const normalized = `${parsed.protocol}//${parsed.host}`
  // Cloudflare 云中继入口已下线：旧地址一律迁移到中继连接
  if (normalized === RETIRED_CLOUDFLARE_GATEWAY_URL) return GATEWAY_RELAY_URL
  return normalized
}

/** 构造每台主机的公网根地址：中继连接与自定义中转统一走路径前缀（https://<domain>/<slug>）；泛域名 + 随机 hostId（h+16位hex）走独立子域。 */
/**
 * 中继账号门户地址：优先显式覆盖（gateway-config.authUrl 或 DSH_RELAY_AUTH_URL），
 * 否则回落到 `<gatewayUrl>/auth`。自建中转只需把 gatewayUrl 指向自己的服务即可。
 */
export function resolveHubAuthUrl(gatewayUrl, override = null) {
  const explicit = String(override ?? '').trim() || String(process.env.DSH_RELAY_AUTH_URL ?? '').trim()
  if (explicit) return explicit.replace(/\/+$/u, '')
  const base = String(gatewayUrl ?? '').trim()
  if (!base) return null
  return `${base.replace(/\/+$/u, '')}/auth`
}

/** 网关（server sanitizeDeviceKey）接受的 deviceKey 形式，客户端必须用同一把尺子。 */
const DEVICE_KEY_RE = /^[A-Za-z0-9_-]{8,64}$/u

/**
 * 决定这台机器登录时使用的设备标识。
 *
 * hub-device-key 为准；缺失或不合法时，迁移历史 `state/device-id.json` 里已有的 deviceKey；
 * 两边都没有才生成新 key。`migrated` 用于日志与回归断言。
 */
export function pickDeviceKey({ existing = '', legacy = '' } = {}) {
  const current = String(existing ?? '').trim()
  if (DEVICE_KEY_RE.test(current)) return { key: current, migrated: false }
  const previous = String(legacy ?? '').trim()
  if (DEVICE_KEY_RE.test(previous)) return { key: previous, migrated: true }
  return { key: randomBytes(24).toString('hex'), migrated: false }
}

/**
 * 设备显示名：优先环境变量，其次系统「计算机名」（macOS 的 ComputerName 比 hostname 更像人话），
 * 再退到主机名；统一去掉 .local / .lan / .home 这类本地域后缀，最后按平台兜底。
 * Electron GUI 进程通常没有 COMPUTERNAME/HOSTNAME，旧实现因此把每台 macOS 都登记成「DSH 本机」。
 */
const LOCAL_HOST_SUFFIX_RE = /\.(?:local|lan|home|localdomain|internal|arpa)$/iu

export function resolveDeviceLabel({ envName = '', computerName = '', hostname = '', platform = 'unknown' } = {}) {
  const clean = (value) => {
    let name = String(value ?? '').trim()
    for (let i = 0; i < 3 && LOCAL_HOST_SUFFIX_RE.test(name); i += 1) {
      name = name.replace(LOCAL_HOST_SUFFIX_RE, '').trim()
    }
    return name
  }
  const name = [envName, computerName, hostname].map(clean).find((item) => item !== '')
  return name ? name.slice(0, 40) : `${platform} 主机`
}

const HUB_AUTH_PROBE_TTL_MS = 60_000
const hubAuthProbeCache = new Map()

/**
 * 探测账号门户是否真的可用（防止中继侧没有 /auth 时插件里只剩一块空白 iframe）。
 * 结果缓存 60s，避免状态轮询把网络打满。
 */
export async function probeHubAuthUrl(url, { timeoutMs = 2500 } = {}) {
  const target = String(url ?? '').trim()
  if (!target) return null
  const cached = hubAuthProbeCache.get(target)
  if (cached && Date.now() - cached.at < HUB_AUTH_PROBE_TTL_MS) return cached.value
  let value
  try {
    const parsed = new URL(target)
    const pathWithQuery = `${parsed.pathname || '/'}${parsed.search || ''}`
    const { response: res, url: hitUrl, baseUrl: hitBaseUrl, fallbackUsed } = await fetchRelayWithFailover({
      preferred: parsed.origin,
      candidates: buildRelayCandidateList(parsed.origin),
      path: pathWithQuery,
      timeoutMs,
      init: {
        method: 'GET',
        redirect: 'manual',
        headers: { accept: 'text/html,application/xhtml+xml' },
      },
    })
    const contentType = String(res.headers.get('content-type') || '')
    let looksLikeAuthPage = false
    const responseText = (await res.text().catch(() => '')).slice(0, 6000)
    if (contentType.includes('text/html')) {
      looksLikeAuthPage = /dsh-hub-auth-success|中继账号|relay account|type="password"/iu.test(responseText)
    }
    let responseCode = null
    try { responseCode = JSON.parse(responseText)?.error || null } catch {}
    value = {
      url: hitUrl || target,
      baseUrl: hitBaseUrl,
      fallbackUsed: Boolean(fallbackUsed),
      status: res.status,
      contentType,
      ok: Boolean(res.ok && looksLikeAuthPage),
      ...(responseCode ? { responseCode } : {}),
    }
    if (!value.ok) {
      value.hint = responseCode === 'missing_host'
        ? '此地址是隧道转发入口，不是账号门户（/auth）；中继服务器未部署账号登录服务。请部署仓库 server/ 服务，或切换到已部署该服务的自建中转地址。'
        : (res.ok
          ? '该地址返回的不是账号登录页，请确认中继服务已启用 /auth'
          : `账号门户返回 HTTP ${res.status}`)
    }
  } catch (error) {
    value = {
      url: target,
      status: 0,
      ok: false,
      error: String(error?.message ?? error),
      hint: '账号门户不可达，请检查中继地址或改用临时连接',
    }
  }
  hubAuthProbeCache.set(target, { at: Date.now(), value })
  return value
}

export function invalidateHubAuthProbe(url = null) {
  if (url) hubAuthProbeCache.delete(String(url))
  else hubAuthProbeCache.clear()
}

export function buildHostPublicUrl(gatewayUrl, hostId) {
  const base = normalizeGatewayUrl(gatewayUrl)
  const parsed = new URL(base)
  const host = parsed.hostname.toLowerCase()
  const isRelayChannel = base === GATEWAY_RELAY_URL
  const isRandomHexHostId = /^h[0-9a-f]{12,63}$/i.test(String(hostId || ''))
  const isIp = /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(':')
  const isLocal = host === 'localhost' || host.endsWith('.local')
  const isWorkersDev = host.endsWith('.workers.dev')
  if (!isRelayChannel && isRandomHexHostId && !isIp && !isLocal && !isWorkersDev && !parsed.port) {
    return `${parsed.protocol}//${hostId}.${host}`
  }
  return `${base}/${hostId}`
}

const VALID_HOST_ID_RE = /^[a-zA-Z0-9_-]{2,64}(?:\/[a-zA-Z0-9_-]{1,32})?$/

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
  #lastHintCacheKey = ''
  #ownedExternalAgentPid = null
  #hubGithubFlow = null

  constructor({
    home = DEFAULT_HOME,
    backupPrefsPath,
    bin,
    logger = console,
    serviceName = 'dsh-remote.service',
    useSystemd,
    useSystemService,
    resolveRuntime,
    gatewayUrl,
    hostManaged = false,
    requireHubLogin = false,
  } = {}) {
    this.home = home
    this.hostManaged = Boolean(hostManaged)
    this.requireHubLogin = Boolean(requireHubLogin)
    const defaultDshHome = process.env.DSH_HOME && process.env.DSH_HOME !== ''
      ? process.env.DSH_HOME
      : join(homedir(), '.dsh')
    this.backupPrefsPath = backupPrefsPath !== undefined
      ? (backupPrefsPath || null)
      : (home === DEFAULT_HOME ? join(defaultDshHome, 'botmode', 'remote-preferences.json') : null)
    this.bin = bin || BIN_CANDIDATES.find((candidate) => existsSync(candidate)) || BUNDLED_BIN
    this.logger = logger
    this.serviceName = serviceName
    this.useSystemd = this.hostManaged
      ? false
      : (useSystemd ?? (home === DEFAULT_HOME && !bin && process.platform === 'linux'))
    this.#resolveRuntime = typeof resolveRuntime === 'function' ? resolveRuntime : () => resolveNodeRuntime()
    const serviceEnabled = this.hostManaged
      ? false
      : (useSystemService ?? (home === DEFAULT_HOME && !bin))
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
    this.hubAccountPath = join(home, 'state', 'hub-account.json')
    this.hubDeviceKeyPath = join(home, 'state', 'hub-device-key')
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
    const cfg = await this.#readGatewayConfig()
    if (cfg?.gatewayUrl) {
      try {
        const normalized = normalizeGatewayUrl(cfg.gatewayUrl)
        // 旧版「通道 1 · Cloudflare 云中继」入口已下线：读到旧地址时一次性把偏好迁到中继连接
        if (normalized !== cfg.gatewayUrl) {
          await this.#writeGatewayConfig({ gatewayUrl: normalized }).catch(() => {})
        }
        return normalized
      } catch {}
    }
    return GATEWAY_RELAY_URL
  }

  /**
   * 判定当前远程连接模式：
   * - 'worker'：持久连接（自建直连中继固定地址，免 cloudflared）
   * - 'quick' ：临时使用（Cloudflare Quick Tunnel 临时隧道）
   * - 'offline'：离线测试模式（单测显式配置 public.mode=none + proxy.publicUrl 且无 gateway 配置）
   *
   * 优先级严格尊重用户历史偏好（含跨重装镜像备份），避免升级/重装时把临时隧道误切回持久隧道或反向覆盖。
   */
  async #resolveRemoteMode() {
    const gwCfg = await this.#readGatewayConfig()
    // 用户配置中的旧 quick 模式直接迁移为持久连接，不再进入临时隧道分支。
    if (gwCfg?.mode === 'worker' || gwCfg?.mode === 'quick') return 'worker'
    const cfg = await readJson(this.configPath)
    // 离线单测/本地桩仍按 worker 处理；旧的 quick 配置一律迁移为持久连接。
    if (cfg?.public?.mode === 'none' && cfg?.proxy?.publicUrl) return 'offline'
    // 兼容旧 runtime 的离线诊断/轮换单测：不对外提供 quick 模式入口，仅识别遗留运行态。
    const legacyRuntime = await readJson(this.runtimePath)
    if (legacyRuntime?.tunnel?.mode === 'quick') return 'offline'
    return 'worker'
  }

  /** 判断当前 home 是否启用中心 Worker 反向中转模式。 */
  async #usesWorkerRelay() {
    return (await this.#resolveRemoteMode()) === 'worker'
  }

  /**
   * 读取并合并 gateway-config.json 与跨重装镜像备份（remote-preferences.json）：
   * - 模式/开关/网关地址等按 updatedAt 取最新，且主文件缺失时自动从备份自愈回写。
   */
  async #readGatewayConfig() {
    const primaryRaw = await readJson(this.gatewayConfigPath)
    const primary = primaryRaw && typeof primaryRaw === 'object' ? primaryRaw : null
    const backupRaw = this.backupPrefsPath ? await readJson(this.backupPrefsPath) : null
    const backup = backupRaw && typeof backupRaw === 'object' ? backupRaw : null
    if (!primary && !backup) return {}
    if (primary && !backup) {
      if (this.backupPrefsPath) {
        await atomicWriteFile(this.backupPrefsPath, `${JSON.stringify(primary, null, 2)}\n`, { mode: 0o600 }).catch(() => {})
      }
      return primary
    }
    if (!primary && backup) {
      await atomicWriteFile(this.gatewayConfigPath, `${JSON.stringify(backup, null, 2)}\n`, { mode: 0o600 }).catch(() => {})
      return backup
    }
    const pTime = Date.parse(primary.updatedAt || '') || 0
    const bTime = Date.parse(backup.updatedAt || '') || 0
    const newer = bTime > pTime ? backup : primary
    const older = bTime > pTime ? primary : backup
    const merged = {
      ...older,
      ...newer,
    }
    const needHealPrimary = (
      (!primary.mode && Boolean(merged.mode))
      || (typeof primary.enabled !== 'boolean' && typeof merged.enabled === 'boolean')
    )
    if (needHealPrimary) {
      await atomicWriteFile(this.gatewayConfigPath, `${JSON.stringify(merged, null, 2)}\n`, { mode: 0o600 }).catch(() => {})
    }
    return merged
  }

  async #writeGatewayConfig(patch) {
    const prev = await this.#readGatewayConfig()
    const next = {
      ...prev,
      ...patch,
      updatedAt: new Date().toISOString(),
    }
    // Cloudflare 云中继入口已下线：任何写入都只落中继连接或用户显式自定义的中转地址
    if (typeof next.gatewayUrl === 'string' && next.gatewayUrl) {
      try { next.gatewayUrl = normalizeGatewayUrl(next.gatewayUrl) } catch {}
    }
    const serialized = `${JSON.stringify(next, null, 2)}\n`
    await atomicWriteFile(this.gatewayConfigPath, serialized, { mode: 0o600 })
    if (this.backupPrefsPath) {
      await atomicWriteFile(this.backupPrefsPath, serialized, { mode: 0o600 }).catch(() => {})
    }
    return next
  }

  #hasConnectPassword() {
    try {
      const cfg = this.#loadRemoteConfig()
      return new ConnectPassword({
        stateDir: cfg.stateDir,
        configPassword: cfg.proxy?.connectPassword ?? null,
      }).enabled()
    } catch {
      return false
    }
  }

  async #isFollowEnabled(gwCfg = null) {
    const cfg = gwCfg ?? (await this.#readGatewayConfig())
    if (typeof cfg.enabled === 'boolean') return cfg.enabled
    // 持久连接由中继账号托管，登录并绑定后默认跟随 DSH 网关启停。
    return true
  }

  /** 总开关（滑动开关）：开启后随 DSH 网关自动启停；关闭后立即停止隧道且不再跟随重启。 */
  async setEnabled({ enabled, source } = {}) {
    const want = Boolean(enabled)
    if (!want) {
      await this.#writeGatewayConfig({ enabled: false })
      const st = await this.down({ keepFollowState: true })
      return { ok: true, enabled: false, status: st }
    }
    if (await this.#usesWorkerRelay()) {
      const gwUrl = await this.#effectiveGatewayUrl()
      if (this.#requiresHubLoginFor(gwUrl) && !(await this.#readHubAccount())) {
        throw new Error('请先登录中继连接账号后再启用持久连接')
      }
    }
    await this.#writeGatewayConfig({ enabled: true })
    const st = await this.up({ source, restart: false })
    return { ok: true, enabled: true, status: st }
  }

  /** 远程模式只保留持久连接（中继连接固定隧道）。 */
  async setMode({ mode } = {}) {
    if (mode && mode !== 'worker') {
      throw new Error('临时连接模式已移除，仅支持持久连接')
    }
    const currentUrl = (await this.#effectiveGatewayUrl()) || GATEWAY_RELAY_URL
    const prevGwCfg = await this.#readGatewayConfig()
    const followEnabled = await this.#isFollowEnabled(prevGwCfg)
    await this.#writeGatewayConfig({ mode: 'worker', gatewayUrl: currentUrl })

    await this.#ensureDefaultConfig().catch(() => {})
    const cfg = (await readJson(this.configPath)) || {}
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
    if (this.hostManaged && !followEnabled) {
      await this.down({ keepFollowState: true }).catch(() => {})
      return {
        ok: true,
        mode: 'worker',
        status: await this.status(),
      }
    }
    const runtime = await readJson(this.runtimePath)
    const needRelayRestart = Boolean(runtime?.tunnel?.mode && runtime.tunnel.mode !== 'none')
    const status = await this.up({ restart: needRelayRestart })
    return { ok: true, mode: 'worker', status }
  }

  /** 读取已登录的中继连接账号信息（0600 落盘）。 */
  async #readHubAccount() {
    const raw = await readJson(this.hubAccountPath)
    if (!raw || typeof raw !== 'object') return null
    const hostId = String(raw.hostId || raw.slug || '').trim().toLowerCase()
    const slug = String(raw.slug || hostId.split('/')[0] || '').trim().toLowerCase()
    const secret = String(raw.secret || '').trim()
    const email = String(raw.email || '').trim().toLowerCase()
    if (!email || !VALID_HOST_ID_RE.test(hostId) || secret.length < 16) return null
    return {
      email,
      slug,
      hostId,
      secret,
      gatewayUrl: raw.gatewayUrl ? normalizeGatewayUrl(raw.gatewayUrl) : GATEWAY_RELAY_URL,
      publicUrl: raw.publicUrl || buildHostPublicUrl(raw.gatewayUrl || GATEWAY_RELAY_URL, hostId),
      loggedInAt: raw.loggedInAt || null,
    }
  }

  /**
   * 判断目标网关 URL 是否需要强制登录中转账号。
   * - 默认中继（quaybot.cc.cd）与自建中转都要求账号登录：账号签发 hostId + 反向 Agent 密钥；
   * - 显式 requireHubLogin 时一律要求；
   * - 非 hostManaged（CLI / 自管）保持宽松，沿用本机 gateway-identity。
   */
  #requiresHubLoginFor(gatewayUrl) {
    if (this.requireHubLogin) return true
    if (!this.hostManaged) return false
    const base = String(gatewayUrl ?? '').trim()
    if (!base) return false
    return resolveGatewayChannel(base) === 'self' || base !== GATEWAY_RELAY_URL
  }

  /**
   * 把账号设备身份同步到 state/gateway-identity.json。
   *
   * keyring 的 tunnelId 优先锚定 gateway-identity.json 的 hostId；文件里若还是
   * legacy hostId（h.../旧网关地址），tunnelId 就会一直是旧值，导致网关签发的
   * 账号票据（按 hostId 绑定）在宿主机侧 account_ticket_host_mismatch。
   */
  async #syncGatewayIdentityFile(identity) {
    try {
      const existing = await readJson(this.gatewayIdentityPath).catch(() => null)
      const same = existing
        && existing.hostId === identity.hostId
        && existing.secret === identity.secret
        && existing.gatewayUrl === identity.gatewayUrl
      if (same) return false
      const payload = { ...identity, updatedAt: new Date().toISOString() }
      await atomicWriteFile(this.gatewayIdentityPath, `${JSON.stringify(payload, null, 2)}\n`, { mode: 0o600 })
      this.logger?.info?.(`[remote] gateway-identity 已同步为账号设备 ${identity.hostId}`)
      return true
    } catch (error) {
      this.logger?.warn?.(`[remote] gateway-identity 同步失败：${String(error?.message ?? error)}`)
      return false
    }
  }

  /**
   * 持久化中继登录响应下发的账号票据验签密钥。
   *
   * 账号免密绑定（auth=account）要求宿主机与网关持有同一把信任根；该密钥由
   * `/api/auth/app-login` 仅在宿主登记设备成功后下发。写入 `config.e2e.accountTicketSecret`
   * 后，本地 relay 重启时即可在握手 `authModes` 中公布 `account`，不再依赖手工配置。
   */
  async #writeAccountTicketSecret(secret) {
    const value = String(secret ?? '').trim()
    if (!value) return false
    await this.#ensureDefaultConfig().catch(() => {})
    const cfg = (await readJson(this.configPath)) || {}
    if (String(cfg?.e2e?.accountTicketSecret || '').trim() === value) return false
    const nextCfg = {
      ...cfg,
      e2e: { ...(cfg.e2e || {}), accountTicketSecret: value },
    }
    await atomicWriteFile(this.configPath, `${JSON.stringify(nextCfg, null, 2)}\n`, { mode: 0o600 })
    this.logger?.info?.('[remote] 已写入账号票据验签密钥（e2e.accountTicketSecret）')
    return true
  }

  /**
   * 宿主机兜底拉取账号票据验签密钥（仅使用 X-Agent-Host-Id + X-Agent-Secret 认证）。
   * 用于 GitHub/UI 绑定漏传或服务端密钥轮换后的自动恢复；绝不打印密钥。
   */
  async #fetchAccountTicketSecretFromHub({ gatewayUrl, hostId, secret } = {}) {
    const base = String(gatewayUrl || '').trim().replace(/\/+$/u, '')
    if (!base || !hostId || !secret || secret.length < 16) return ''
    try {
      const { response: res } = await fetchRelayWithFailover({
        preferred: base,
        candidates: buildRelayCandidateList(base),
        path: '/api/account/host/ticket-secret',
        timeoutMs: 5_000,
        init: {
          method: 'GET',
          headers: {
            accept: 'application/json',
            'x-agent-host-id': hostId,
            'x-agent-secret': secret,
          },
        },
      })
      if (!res.ok) return ''
      const data = await res.json().catch(() => ({}))
      return String(data?.accountTicketSecret || '').trim()
    } catch {
      return ''
    }
  }

  /**
   * 设备身份的唯一来源。
   *
   * 历史坑：早期版本把设备标识写在 state/device-id.json，登录路径却另用 state/hub-device-key，
   * 同一台机器因此在网关被登记成第二台设备——原设备成了永远不轮换密钥的僵尸记录，
   * 设备列表里还多出一台标签陌生的机器。
   * 现在：hub-device-key 为准；缺失时先迁移 device-id.json 里已有的 deviceKey，再退回新生成。
   * 校验规则与网关一致（8-64 位 [A-Za-z0-9_-]），兼容历史 dev_* 形式。
   */
  async #getHubDeviceKey() {
    const existing = String(await readFile(this.hubDeviceKeyPath, 'utf8').catch(() => '')).trim()
    const legacy = await readJson(this.deviceIdPath).catch(() => null)
    const picked = pickDeviceKey({ existing, legacy: legacy?.deviceKey })
    // 还有值就直接复用，避免每次登录都重写文件
    if (picked.key === existing && existing) return existing
    await mkdir(join(this.home, 'state'), { recursive: true })
    await atomicWriteFile(this.hubDeviceKeyPath, `${picked.key}\n`, { mode: 0o600 })
    if (picked.migrated) {
      const hint = String(picked.key).slice(0, 8)
      this.logger?.info?.(`[remote] 已迁移旧设备标识 ${hint}… 到 hub-device-key，避免同一台机器被重复登记`)
    }
    return picked.key
  }

  /** 设备显示名：macOS 取 ComputerName（更像人话），其余平台取主机名；绝不再兜底成「DSH 本机」。 */
  async #deviceLabel() {
    let hostname = ''
    try { hostname = String(osHostname() || '') } catch { hostname = '' }
    let computerName = ''
    if (process.platform === 'darwin') {
      try {
        const { stdout } = await execFileAsync('scutil', ['--get', 'ComputerName'], { timeout: 1500 })
        computerName = String(stdout ?? '').trim()
      } catch { computerName = '' }
    }
    return resolveDeviceLabel({
      envName: process.env.COMPUTERNAME || process.env.HOSTNAME || '',
      computerName,
      hostname,
      platform: process.platform,
    })
  }

  /** 在插件原生表单中验证中继账号；服务端按请求 IP 派生短期 appGate，不向客户端暴露长期 App 密钥。 */
  async hubAuthenticate({ email, password, gatewayUrl } = {}) {
    const cleanEmail = String(email || '').trim().toLowerCase()
    const cleanPassword = String(password || '')
    if (!cleanEmail.includes('@')) throw new Error('请填写有效的中继账号邮箱')
    if (!cleanPassword) throw new Error('请填写中继账号密码')

    const targetUrl = gatewayUrl
      ? normalizeGatewayUrl(gatewayUrl)
      : (this.explicitGatewayUrl ? normalizeGatewayUrl(this.explicitGatewayUrl) : GATEWAY_RELAY_URL)
    const gwCfg = await this.#readGatewayConfig()
    const authUrl = resolveHubAuthUrl(targetUrl, gwCfg?.authUrl)
    const parsedAuth = new URL(authUrl)
    const authPath = `${parsedAuth.pathname || '/auth'}${parsedAuth.search || ''}`
    const authCandidates = buildRelayCandidateList(parsedAuth.origin)
    let pageResponse
    let activeAuthBase = parsedAuth.origin
    try {
      const res = await fetchRelayWithFailover({
        preferred: parsedAuth.origin,
        candidates: authCandidates,
        path: authPath,
        timeoutMs: 8_000,
        init: { headers: { accept: 'text/html,application/xhtml+xml' } },
      })
      pageResponse = res.response
      activeAuthBase = res.baseUrl
    } catch (error) {
      throw new Error(`无法连接中继账号门户：${String(error?.message ?? error)}`)
    }
    if (!pageResponse.ok) throw new Error(`中继账号门户返回 HTTP ${pageResponse.status}`)
    const page = (await pageResponse.text()).slice(0, 256_000)
    const configMatch = page.match(/\bvar CFG = (\{[^;]*\});/u)
    let appGate = ''
    try { appGate = String(JSON.parse(configMatch?.[1] || '{}')?.appGate || '') } catch {}
    if (!appGate) {
      throw new Error('中继服务器未开放原生账号登录通道，请管理员检查 DSH_APP_LOGIN_KEY 配置')
    }

    const deviceKey = await this.#getHubDeviceKey()
    let loginResponse
    try {
      const res = await fetchRelayWithFailover({
        preferred: activeAuthBase,
        candidates: buildRelayCandidateList(activeAuthBase, authCandidates),
        path: '/api/auth/app-login',
        timeoutMs: 12_000,
        init: {
          method: 'POST',
          headers: {
            accept: 'application/json',
            'content-type': 'application/json',
            'x-quaybot-app-gate': appGate,
          },
          body: JSON.stringify({
            email: cleanEmail,
            password: cleanPassword,
            registerDevice: true,
            deviceKey,
            deviceLabel: await this.#deviceLabel(),
          }),
        },
      })
      loginResponse = res.response
    } catch (error) {
      throw new Error(`中继账号登录请求失败：${String(error?.message ?? error)}`)
    }
    const result = await loginResponse.json().catch(() => ({}))
    if (!loginResponse.ok || result.ok === false) {
      throw new Error(String(result.message || result.error || `中继账号登录失败（HTTP ${loginResponse.status}）`))
    }
    const user = result.user || result
    const hostId = String(user.hostId || '').trim()
    const secret = String(user.agentSecret || user.secret || '').trim()
    // 网关仅在宿主登记设备成功时下发账号票据信任根；普通 App 登录响应不包含该字段。
    const accountTicketSecret = String(result.accountTicketSecret || user.accountTicketSecret || '').trim()
    if (!hostId || !secret) {
      throw new Error('账号验证成功，但服务器没有返回本机节点凭据；请检查设备登记配置')
    }
    return this.hubLogin({
      email: user.email || cleanEmail,
      hostId,
      slug: user.slug || hostId.split('/')[0],
      secret,
      accountTicketSecret,
      gatewayUrl: targetUrl,
      publicUrl: user.publicUrl,
      autoStart: true,
    })
  }

  /** 原生注册/找回密码通道：读取中继门户 appGate 后调用 App 专用账号接口。 */
  async #postHubAppAuth(path, body, gatewayUrl) {
    const targetUrl = gatewayUrl
      ? normalizeGatewayUrl(gatewayUrl)
      : (this.explicitGatewayUrl ? normalizeGatewayUrl(this.explicitGatewayUrl) : GATEWAY_RELAY_URL)
    const gwCfg = await this.#readGatewayConfig()
    const authUrl = resolveHubAuthUrl(targetUrl, gwCfg?.authUrl)
    const parsedAuth = new URL(authUrl)
    const authPath = `${parsedAuth.pathname || '/auth'}${parsedAuth.search || ''}`
    const authCandidates = buildRelayCandidateList(parsedAuth.origin)
    let pageResponse
    let activeAuthBase = parsedAuth.origin
    try {
      const res = await fetchRelayWithFailover({
        preferred: parsedAuth.origin,
        candidates: authCandidates,
        path: authPath,
        timeoutMs: 8_000,
        init: { headers: { accept: 'text/html,application/xhtml+xml' } },
      })
      pageResponse = res.response
      activeAuthBase = res.baseUrl
    } catch (error) {
      throw new Error(`无法连接中继账号门户：${String(error?.message ?? error)}`)
    }
    if (!pageResponse.ok) throw new Error(`中继账号门户返回 HTTP ${pageResponse.status}`)
    const page = (await pageResponse.text()).slice(0, 256_000)
    const configMatch = page.match(/\bvar CFG = (\{[^;]*\});/u)
    let appGate = ''
    try { appGate = String(JSON.parse(configMatch?.[1] || '{}')?.appGate || '') } catch {}
    if (!appGate) {
      throw new Error('中继服务器未开放原生账号通道，请管理员检查 DSH_APP_LOGIN_KEY 配置')
    }
    let response
    try {
      const res = await fetchRelayWithFailover({
        preferred: activeAuthBase,
        candidates: buildRelayCandidateList(activeAuthBase, authCandidates),
        path,
        timeoutMs: 12_000,
        init: {
          method: 'POST',
          headers: {
            accept: 'application/json',
            'content-type': 'application/json',
            'x-quaybot-app-gate': appGate,
          },
          body: JSON.stringify(body),
        },
      })
      response = res.response
    } catch (error) {
      throw new Error(`中继账号请求失败：${String(error?.message ?? error)}`)
    }
    const result = await response.json().catch(() => ({}))
    if (!response.ok || result.ok === false) {
      throw new Error(String(result.message || result.error || `中继账号请求失败（HTTP ${response.status}）`))
    }
    return result
  }

  /** 发送注册/找回密码邮箱验证码。 */
  async hubSendCode({ email, purpose, gatewayUrl } = {}) {
    const cleanEmail = String(email || '').trim().toLowerCase()
    if (!cleanEmail.includes('@')) throw new Error('请填写有效的中继账号邮箱')
    const cleanPurpose = purpose === 'reset' ? 'reset' : 'register'
    return this.#postHubAppAuth('/api/auth/app-send-code', { email: cleanEmail, purpose: cleanPurpose }, gatewayUrl)
  }

  /** 原生注册账号并立即登录绑定本机。 */
  async hubRegister({ email, code, password, confirmPassword, gatewayUrl } = {}) {
    const cleanEmail = String(email || '').trim().toLowerCase()
    const cleanCode = String(code || '').trim()
    const cleanPassword = String(password || '')
    const cleanConfirm = String(confirmPassword ?? password ?? '')
    if (!cleanEmail.includes('@')) throw new Error('请填写有效的中继账号邮箱')
    if (!cleanCode) throw new Error('请填写邮箱验证码')
    if (!cleanPassword) throw new Error('请填写账号密码')
    if (cleanPassword !== cleanConfirm) throw new Error('两次输入的密码不一致')
    await this.#postHubAppAuth('/api/auth/app-register', {
      email: cleanEmail,
      code: cleanCode,
      password: cleanPassword,
      confirmPassword: cleanConfirm,
    }, gatewayUrl)
    return this.hubAuthenticate({ email: cleanEmail, password: cleanPassword, gatewayUrl })
  }

  /** 原生找回密码并立即用新密码登录绑定本机。 */
  async hubResetPassword({ email, code, password, confirmPassword, gatewayUrl } = {}) {
    const cleanEmail = String(email || '').trim().toLowerCase()
    const cleanCode = String(code || '').trim()
    const cleanPassword = String(password || '')
    const cleanConfirm = String(confirmPassword ?? password ?? '')
    if (!cleanEmail.includes('@')) throw new Error('请填写有效的中继账号邮箱')
    if (!cleanCode) throw new Error('请填写邮箱验证码')
    if (!cleanPassword) throw new Error('请填写新密码')
    if (cleanPassword !== cleanConfirm) throw new Error('两次输入的新密码不一致')
    await this.#postHubAppAuth('/api/auth/app-reset-password', {
      email: cleanEmail,
      code: cleanCode,
      password: cleanPassword,
      confirmPassword: cleanConfirm,
    }, gatewayUrl)
    return this.hubAuthenticate({ email: cleanEmail, password: cleanPassword, gatewayUrl })
  }

  /** 中继连接账号登录/注册成功回写：持久化凭据、可选同步连接密码并拉起中转连接。 */
  async hubLogin({ email, hostId, slug, secret, agentSecret, password, accountTicketSecret, gatewayUrl, publicUrl, autoStart = true } = {}) {
    const cleanEmail = String(email || '').trim().toLowerCase()
    const cleanHostId = String(hostId || slug || '').trim().toLowerCase()
    const cleanSlug = String(slug || cleanHostId.split('/')[0] || '').trim().toLowerCase()
    const cleanSecret = String(secret || agentSecret || '').trim()
    const cleanPassword = typeof password === 'string' ? password : ''
    const cleanAccountTicketSecret = String(accountTicketSecret || '').trim()
    if (!cleanEmail || !cleanEmail.includes('@')) {
      throw new Error('无效的账号邮箱')
    }
    if (!VALID_HOST_ID_RE.test(cleanHostId)) {
      throw new Error('无效的中转访问路径前缀')
    }
    if (cleanSecret.length < 16) {
      throw new Error('无效的中转节点密钥')
    }
    if (cleanPassword.length > 0 && (cleanPassword.length < 9 || !/[a-zA-Z]/.test(cleanPassword) || !/[0-9]/.test(cleanPassword))) {
      throw new Error('账号密码至少 9 位且同时包含字母和数字')
    }

    const targetUrl = gatewayUrl
      ? normalizeGatewayUrl(gatewayUrl)
      : (this.explicitGatewayUrl ? normalizeGatewayUrl(this.explicitGatewayUrl) : GATEWAY_RELAY_URL)
    const assignedUrl = publicUrl || buildHostPublicUrl(targetUrl, cleanHostId)
    const record = {
      email: cleanEmail,
      slug: cleanSlug,
      hostId: cleanHostId,
      secret: cleanSecret,
      gatewayUrl: targetUrl,
      publicUrl: assignedUrl,
      loggedInAt: new Date().toISOString(),
    }
    await atomicWriteFile(this.hubAccountPath, `${JSON.stringify(record, null, 2)}\n`, { mode: 0o600 })

    // 若调用方传入了密码，同步更新本地连接密码；若未传（解耦模式），保留本机已有连接密码
    if (cleanPassword.length > 0) {
      const cfg = this.#loadRemoteConfig()
      await mkdir(cfg.stateDir, { recursive: true })
      const cp = new ConnectPassword({
        stateDir: cfg.stateDir,
        configPassword: cfg.proxy?.connectPassword ?? null,
      })
      if (!cp.set(cleanPassword)) {
        throw new Error('同步本地连接密码失败')
      }
    }

    invalidateHubAuthProbe()
    await this.#writeGatewayConfig({ mode: 'worker', gatewayUrl: targetUrl, enabled: true })
    await this.#ensureDefaultConfig().catch(() => {})
    const fileCfg = (await readJson(this.configPath)) || {}
    if (fileCfg?.public?.mode && fileCfg.public.mode !== 'none') {
      const nextCfg = {
        ...fileCfg,
        public: { ...(fileCfg.public || {}), mode: 'none', hostname: null, tunnelToken: null, refreshCommand: null },
      }
      await atomicWriteFile(this.configPath, `${JSON.stringify(nextCfg, null, 2)}\n`, { mode: 0o600 }).catch(() => {})
    }

    // 账号票据信任根由网关登录响应下发，必须在拉起 relay 前写入 config，否则握手缺少 account 能力。
    // 兜底：若本次调用未携带密钥且本地也未保存（如旧版响应/漏存/密钥轮换），凭已验证的 agentSecret 自动拉取一次。
    let effectiveAccountTicketSecret = cleanAccountTicketSecret
    if (!effectiveAccountTicketSecret && !this.#loadRemoteConfig().e2e?.accountTicketSecret) {
      effectiveAccountTicketSecret = await this.#fetchAccountTicketSecretFromHub({
        gatewayUrl: targetUrl,
        hostId: cleanHostId,
        secret: cleanSecret,
      })
    }
    const accountTicketChanged = effectiveAccountTicketSecret
      ? await this.#writeAccountTicketSecret(effectiveAccountTicketSecret)
      : false
    if (!effectiveAccountTicketSecret && !this.#loadRemoteConfig().e2e?.accountTicketSecret) {
      this.logger?.warn?.('[remote] 中继登录响应未携带 accountTicketSecret，账号免密连接仍不可用；请检查中继 DSH_ACCOUNT_TICKET_SECRET 配置')
    }

    // 立即拉起本地中继与中继连接反向 Agent
    if (autoStart) {
      const runtime = await readJson(this.runtimePath)
      if (runtime && isAlive(runtime.pid)) {
        if (accountTicketChanged) {
          // 本地 relay 只在启动时读取 config；信任根变更后必须重启，/__dsh/handshake 才会公布 account 能力。
          await this.down({ keepFollowState: true }).catch((error) => {
            this.logger?.warn?.(`[remote] 重启本地 relay 以加载账号票据密钥失败：${String(error?.message ?? error)}`)
          })
          await this.up({ restart: false })
        } else {
          await this.#ensureGatewayAgent({ localPort: runtime.listen?.port || 44691, forceRestart: true })
          await this.#waitForAgent({ timeoutMs: 12_000 })
        }
      } else {
        await this.up({ restart: false })
      }
    }

    const status = await this.status()
    return {
      ok: true,
      hubAccount: {
        email: record.email,
        slug: record.slug,
        hostId: record.hostId,
        publicUrl: record.publicUrl,
        loggedInAt: record.loggedInAt,
      },
      status,
    }
  }

  /** 退出中继连接账号：清除凭据并立即断开中继连接。 */
  async hubLogout() {
    await this.hubGithubCancel()
    await rm(this.hubAccountPath, { force: true }).catch(() => {})
    const currentUrl = await this.#effectiveGatewayUrl()
    if (this.#requiresHubLoginFor(currentUrl)) {
      await this.#stopGatewayAgent()
    }
    return { ok: true, status: await this.status() }
  }

  /** 启动插件 GitHub OAuth 登录流程：在本机 127.0.0.1 随机端口起一次性回调页，自动打开系统浏览器。 */
  async hubGithubStart({ gatewayUrl, openBrowser = true } = {}) {
    await this.hubGithubCancel()

    const targetUrl = gatewayUrl
      ? normalizeGatewayUrl(gatewayUrl)
      : (this.explicitGatewayUrl ? normalizeGatewayUrl(this.explicitGatewayUrl) : GATEWAY_RELAY_URL)
    const gwCfg = await this.#readGatewayConfig()
    const rawAuthUrl = resolveHubAuthUrl(targetUrl, gwCfg?.authUrl)
    let authUrl = rawAuthUrl
    try {
      const parsedRaw = new URL(rawAuthUrl)
      if (!gwCfg?.authUrl && isBuiltInRelayUrl(parsedRaw.origin)) {
        const picked = await selectReachableRelay({
          preferred: parsedRaw.origin,
          candidates: defaultRelayCircuitBreaker.orderCandidates(buildRelayCandidateList(parsedRaw.origin)),
          timeoutMs: 2_500,
        }).catch(() => null)
        if (picked?.url) {
          authUrl = new URL(`${parsedRaw.pathname || '/auth'}${parsedRaw.search || ''}`, picked.url).toString()
        }
      }
    } catch {}
    const deviceKey = await this.#getHubDeviceKey()
    const deviceLabel = await this.#deviceLabel()
    const flowId = randomBytes(16).toString('hex')

    const escapeHtml = (value) => String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')

    const renderPage = ({ ok, title, detail }) => {
      const accent = ok ? '#16a34a' : '#dc2626'
      const badge = ok ? '✓' : '!'
      return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title>
<style>
  :root { color-scheme: light dark; }
  body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 24px;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", sans-serif;
    background: #f5f7fb; color: #111827; }
  @media (prefers-color-scheme: dark) {
    body { background: #101218; color: #f3f4f6; }
    .card { background: #181c26 !important; border-color: #2a3040 !important; }
    p { color: #9ca3af !important; }
  }
  .card { width: 100%; max-width: 420px; background: #fff; border: 1px solid #e5e7eb; border-radius: 18px;
    padding: 32px 28px; text-align: center; box-shadow: 0 18px 48px rgba(15, 23, 42, .08); }
  .badge { width: 48px; height: 48px; border-radius: 50%; margin: 0 auto 16px; display: flex; align-items: center;
    justify-content: center; font-size: 24px; font-weight: 700; color: #fff; background: ${accent}; }
  h1 { margin: 0 0 8px; font-size: 20px; font-weight: 700; }
  p { margin: 0; font-size: 13.5px; line-height: 1.65; color: #4b5563; }
</style></head><body><div class="card">
  <div class="badge">${badge}</div>
  <h1>${escapeHtml(title)}</h1>
  <p>${escapeHtml(detail)}</p>
</div></body></html>`
    }

    const flow = {
      id: flowId,
      state: 'pending',
      authUrl: '',
      error: '',
      result: null,
      server: null,
      timer: null,
      handled: false,
    }

    const closeFlowServer = () => {
      if (flow.timer) {
        clearTimeout(flow.timer)
        flow.timer = null
      }
      if (flow.server) {
        const srv = flow.server
        flow.server = null
        try { srv.close() } catch {}
      }
    }

    const sendHtml = (res, status, html) => {
      res.writeHead(status, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'referrer-policy': 'no-referrer',
        'x-content-type-options': 'nosniff',
        connection: 'close',
      })
      res.end(html)
    }

    const server = createServer(async (req, res) => {
      let reqUrl
      try {
        reqUrl = new URL(req.url || '/', 'http://127.0.0.1')
      } catch {
        sendHtml(res, 400, renderPage({ ok: false, title: '回调请求无效', detail: '请返回 DeepSeek Harness 重新发起 GitHub 登录。' }))
        return
      }
      if (reqUrl.pathname === '/favicon.ico') {
        res.writeHead(204, { connection: 'close' })
        res.end()
        return
      }
      if (reqUrl.pathname !== '/callback') {
        sendHtml(res, 404, renderPage({ ok: false, title: '页面不存在', detail: '请返回 DeepSeek Harness 重新发起 GitHub 登录。' }))
        return
      }
      if (flow.handled) {
        sendHtml(res, 200, renderPage({
          ok: flow.state === 'success',
          title: flow.state === 'success' ? 'GitHub 登录已完成' : '授权已处理',
          detail: flow.state === 'success'
            ? '本机已成功绑定 QuayRemote 账号，你可以关闭此标签页返回 DeepSeek Harness。'
            : (flow.error || '请返回 DeepSeek Harness 查看状态或重试。'),
        }))
        return
      }
      flow.handled = true

      const ticket = String(reqUrl.searchParams.get('dsh_github_ticket') || '').trim()
      if (!ticket) {
        const errMsg = String(reqUrl.searchParams.get('error_description') || reqUrl.searchParams.get('message') || 'GitHub 授权未返回登录票据，请重试')
        flow.state = 'error'
        flow.error = errMsg
        sendHtml(res, 400, renderPage({ ok: false, title: 'GitHub 登录失败', detail: errMsg }))
        setTimeout(closeFlowServer, 150).unref?.()
        return
      }

      const parsedTicketOrigin = new URL(authUrl).origin
      try {
        const { response: ticketRes } = await fetchRelayWithFailover({
          preferred: parsedTicketOrigin,
          candidates: buildRelayCandidateList(parsedTicketOrigin),
          path: '/api/auth/github/plugin-ticket',
          timeoutMs: 12_000,
          init: {
            method: 'POST',
            headers: { accept: 'application/json', 'content-type': 'application/json' },
            body: JSON.stringify({ ticket }),
          },
        })
        const payload = await ticketRes.json().catch(() => ({}))
        if (!ticketRes.ok || payload.ok === false) {
          throw new Error(String(payload.message || payload.error || `GitHub 登录票据校验失败（HTTP ${ticketRes.status}）`))
        }
        const hostId = String(payload.hostId || '').trim()
        const secret = String(payload.secret || payload.agentSecret || '').trim()
        if (!payload.email || !hostId || !secret) {
          throw new Error('GitHub 授权成功，但中继没有返回完整的本机节点凭据')
        }
        const loginResult = await this.hubLogin({
          email: payload.email,
          hostId,
          slug: payload.slug || hostId.split('/')[0],
          secret,
          accountTicketSecret: String(payload.accountTicketSecret || '').trim(),
          gatewayUrl: targetUrl,
          publicUrl: payload.publicUrl,
          autoStart: true,
        })
        if (this.#hubGithubFlow === flow) {
          flow.state = 'success'
          flow.result = loginResult
        }
        sendHtml(res, 200, renderPage({
          ok: true,
          title: 'GitHub 登录成功',
          detail: `已绑定账号 ${loginResult.hubAccount.email}。现在可以关闭此标签页，返回 DeepSeek Harness。`,
        }))
      } catch (error) {
        const msg = String(error?.message ?? error) || 'GitHub 登录失败，请重试'
        if (this.#hubGithubFlow === flow) {
          flow.state = 'error'
          flow.error = msg
        }
        sendHtml(res, 500, renderPage({ ok: false, title: 'GitHub 登录失败', detail: msg }))
      } finally {
        setTimeout(closeFlowServer, 150).unref?.()
      }
    })

    flow.server = server
    await new Promise((resolveListen, rejectListen) => {
      server.once('error', rejectListen)
      server.listen(0, '127.0.0.1', () => {
        server.off('error', rejectListen)
        resolveListen()
      })
    })
    server.unref?.()

    const addr = server.address()
    const port = addr && typeof addr === 'object' ? addr.port : 0
    if (!port) {
      closeFlowServer()
      throw new Error('无法启动本机 GitHub 授权回调服务')
    }

    const returnUrl = `http://127.0.0.1:${port}/callback`
    const githubStartUrl = new URL('/api/auth/github/start', authUrl)
    githubStartUrl.searchParams.set('purpose', 'bind')
    githubStartUrl.searchParams.set('deviceKey', deviceKey)
    githubStartUrl.searchParams.set('deviceLabel', deviceLabel)
    githubStartUrl.searchParams.set('returnUrl', returnUrl)
    flow.authUrl = githubStartUrl.toString()

    flow.timer = setTimeout(() => {
      if (this.#hubGithubFlow === flow && flow.state === 'pending') {
        flow.state = 'expired'
        flow.error = 'GitHub 授权已超时，请重新点击登录'
      }
      closeFlowServer()
    }, 5 * 60 * 1000)
    flow.timer.unref?.()

    this.#hubGithubFlow = flow

    let browserOpened = false
    if (openBrowser !== false) {
      browserOpened = await this.#openExternalBrowser(flow.authUrl)
    }

    return {
      ok: true,
      flowId,
      state: 'pending',
      authUrl: flow.authUrl,
      returnUrl,
      expiresInSec: 300,
      browserOpened,
    }
  }

  /** 轮询当前 GitHub OAuth 授权流程状态。 */
  async hubGithubPoll({ flowId } = {}) {
    const flow = this.#hubGithubFlow
    if (!flow || (flowId && flow.id !== flowId)) {
      return { ok: true, state: 'idle' }
    }
    if (flow.state === 'pending') {
      return { ok: true, flowId: flow.id, state: 'pending', authUrl: flow.authUrl }
    }
    if (flow.state === 'success') {
      const result = flow.result
      this.#hubGithubFlow = null
      return {
        ok: true,
        flowId: flow.id,
        state: 'success',
        hubAccount: result?.hubAccount || null,
        status: result?.status || null,
      }
    }
    const errState = flow.state === 'expired' ? 'expired' : 'error'
    const errMsg = flow.error || (errState === 'expired' ? 'GitHub 授权已超时，请重试' : 'GitHub 授权失败，请重试')
    this.#hubGithubFlow = null
    return { ok: true, flowId: flow.id, state: errState, error: errMsg }
  }

  /** 取消正在等待的 GitHub OAuth 登录流程并释放本机回调端口。 */
  async hubGithubCancel({ flowId } = {}) {
    const flow = this.#hubGithubFlow
    if (!flow || (flowId && flow.id !== flowId)) return { ok: true }
    this.#hubGithubFlow = null
    if (flow.timer) {
      clearTimeout(flow.timer)
      flow.timer = null
    }
    if (flow.server) {
      const srv = flow.server
      flow.server = null
      try { srv.close() } catch {}
    }
    return { ok: true }
  }

  async #openExternalBrowser(rawUrl) {
    let parsed
    try {
      parsed = new URL(String(rawUrl || ''))
    } catch {
      return false
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false
    const target = parsed.toString()
    const cmd = process.platform === 'darwin'
      ? { file: 'open', args: [target] }
      : (process.platform === 'win32'
        ? { file: 'cmd.exe', args: ['/c', 'start', '', target] }
        : { file: 'xdg-open', args: [target] })
    try {
      await execFileAsync(cmd.file, cmd.args, { timeout: 5000, windowsHide: true })
      return true
    } catch (error) {
      this.logger?.warn?.(`[remote] 自动打开系统浏览器失败：${String(error?.message ?? error)}`)
      return false
    }
  }

  /** 读取或生成本机持久中转身份（hostId + secret，0600 落盘）。中继连接严格使用已登录账号身份。 */
  async ensureGatewayIdentity({ reset = false, gatewayUrl } = {}) {
    const resolvedUrl = gatewayUrl ? normalizeGatewayUrl(gatewayUrl) : (await this.#effectiveGatewayUrl())
    if (!resolvedUrl) return null
    if (this.#requiresHubLoginFor(resolvedUrl)) {
      const acct = await this.#readHubAccount()
      if (!acct) return null
      const accountIdentity = {
        hostId: acct.hostId,
        secret: acct.secret,
        gatewayUrl: resolvedUrl,
        email: acct.email,
        loggedInAt: acct.loggedInAt,
      }
      // 账号身份是唯一真相：同步落盘 gateway-identity.json。
      // 早期版本只写 hub-account.json，遗留的 legacy hostId 会一直把
      // keyring 的 tunnelId 钉在旧值上，账号票据校验因此 host_mismatch。
      await this.#syncGatewayIdentityFile(accountIdentity)
      return accountIdentity
    }
    if (!reset) {
      const existing = await readJson(this.gatewayIdentityPath)
      if (
        existing
        && typeof existing.hostId === 'string'
        && VALID_HOST_ID_RE.test(existing.hostId)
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

  /** 宿主 webServer/connection 启动就绪时主动写入当前真实端口与签名 Cookie（免人工点击远程弹窗，Electron 桌面端重启后零点击自动上线）。 */
  async recordUpstreamHintFromHost({ origin, authUrl = null } = {}) {
    try {
      if (!origin) return false
      const parsed = new URL(String(origin))
      const host = normalizeSocketHost(parsed.hostname)
      const port = Number(parsed.port || (parsed.protocol === 'https:' ? 443 : 80))
      if (!Number.isInteger(port) || port <= 0) return false
      let cookie = null
      if (authUrl) {
        try {
          const res = await fetchWithProxy(String(authUrl), {
            method: 'GET',
            redirect: 'manual',
            signal: AbortSignal.timeout(4000),
          })
          const setCookies = typeof res.headers.getSetCookie === 'function'
            ? res.headers.getSetCookie()
            : [res.headers.get('set-cookie')].filter(Boolean)
          for (const sc of setCookies) {
            const pair = String(sc).split(';')[0]
            const found = extractDshAuthCookie(pair)
            if (found) { cookie = found; break }
          }
        } catch {}
      }
      if (!cookie) {
        const origin = `http://${host.includes(':') ? `[${host}]` : host}:${port}`
        const authless = await probe(`${origin}/botmode/api/state`, 2000)
        if (!authless) {
          // 只清理错误的 authMode=none 提示；已有有效 Cookie 时不要因一次瞬时探测失败把好提示删掉。
          const existing = await readJson(this.hintPath).catch(() => null)
          if (!existing?.cookie) {
            await rm(this.hintPath, { force: true }).catch(() => {})
            this.#lastHintCacheKey = null
          }
          return false
        }
      }
      const cacheKey = `${host}:${port}:${cookie || ''}:${process.pid}`
      if (this.#lastHintCacheKey === cacheKey) return false
      const payload = {
        host,
        port,
        cookie: cookie || null,
        authMode: cookie ? 'cookie' : 'none',
        pid: process.pid,
        updatedAt: Date.now(),
      }
      await atomicWriteFile(this.hintPath, `${JSON.stringify(payload, null, 2)}\n`, { mode: 0o600 })
      this.#lastHintCacheKey = cacheKey
      return true
    } catch {
      return false
    }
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
      const cacheKey = `${host}:${port}:${cookie || ''}:${process.pid}`
      if (this.#lastHintCacheKey === cacheKey) return false
      if (!cookie) {
        const existing = await readJson(this.hintPath)
        if (existing && existing.port === port && existing.host === host && existing.cookie) {
          return false
        }
        const origin = `http://${host.includes(':') ? `[${host}]` : host}:${port}`
        if (!(await probe(`${origin}/botmode/api/state`, 2000))) return false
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
      this.#lastHintCacheKey = cacheKey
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
      // 中继连接模式：本地 relay 仅监听 127.0.0.1，不再依赖 cloudflared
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

  async #stopExternalLegacyServices() {
    // 宿主托管模式下禁止旧版独立常驻 relay（systemd / launchd / 孤儿 PID）抢占 44691 端口或脱离 DSH 存活
    // 注意：若 runtime.json 标明 inProcess=true 且属于另一个存活的 DSH 宿主进程，严禁杀掉该宿主进程！
    const runtime = await readJson(this.runtimePath)
    if (runtime?.pid && runtime.pid !== process.pid && isAlive(runtime.pid)) {
      if (runtime.inProcess === true) {
        this.logger?.warn?.(`botmode: skipping stop of active in-process host relay (pid=${runtime.pid})`)
      } else {
        await this.#stopPid(runtime.pid)
      }
    }
    if (this.home === DEFAULT_HOME) {
      if (process.platform === 'linux' && this.serviceName) {
        await execFileAsync('systemctl', ['--user', 'stop', this.serviceName], { timeout: 10_000 }).catch(() => {})
      } else if (process.platform === 'darwin') {
        const uid = typeof process.getuid === 'function' ? process.getuid() : null
        if (uid !== null) {
          await execFileAsync('launchctl', ['bootout', `gui/${uid}/com.deepseek-ai.dsh-remote`], { timeout: 10_000 }).catch(() => {})
        }
      }
    }
    await this.#stopTunnelProcess()
    await rm(this.runtimePath, { force: true }).catch(() => {})
  }

  async #runDetachedUp({ timeoutMs = 120_000 } = {}) {
    await this.#ensureDefaultConfig().catch(() => {})
    if (this.hostManaged) {
      await this.#stopExternalLegacyServices()
      await this.#startInProcessSupervisor()
      return
    }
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

  /** 启动/复用本机 gateway-agent（主动反向连接中继连接）。 */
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

    // 账号设备的 keyring.tunnelId 必须等于 hostId：网关账号票据按 hostId 签名，
    // 宿主机用 tunnelId 校验归属。旧版升级上来的 keyring 还留着 legacy tunnelId，
    // App 绑定时必然 account_ticket_host_mismatch —— 这里自动对齐一次。
    if (identity?.hostId && identity.hostId.includes('/')) {
      try {
        const cfg = this.#loadRemoteConfig()
        await mkdir(cfg.stateDir, { recursive: true })
        const keyring = new KeyRing({
          statePath: keyRingPath(cfg.stateDir),
          rotateHours: cfg.tokens.rotateHours,
          graceMinutes: cfg.tokens.graceMinutes,
          relayRotateHours: cfg.e2e.relayKeyRotateHours,
        })
        if (keyring.adoptTunnelId(identity.hostId)) {
          this.logger?.info?.(`[remote] tunnelId 已对齐账号设备 hostId=${identity.hostId}`)
        }
      } catch (error) {
        this.logger?.warn?.(`[remote] tunnelId 对齐失败：${String(error?.message ?? error)}`)
      }
    }

    const runtime = this.hostManaged ? { runnable: false } : (await this.#resolveRuntime())
    if (this.hostManaged || runtime.runnable === false) {
      const cfg = this.#loadRemoteConfig()
      const candidateUrls = buildRelayCandidateList(identity.gatewayUrl)
      const agent = createGatewayAgent({
        gatewayUrl: identity.gatewayUrl,
        candidateUrls,
        hostId: identity.hostId,
        secret: identity.secret,
        localPort,
        e2eStrict: Boolean(cfg.e2e?.strict),
        configPath: this.configPath,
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
      this.#ownedExternalAgentPid = child.pid
      await atomicWriteFile(
        this.gatewayAgentPidPath,
        `${JSON.stringify({ pid: child.pid, hostId: identity.hostId, gatewayUrl: identity.gatewayUrl, localPort, ownerPid: process.pid })}\n`,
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
    this.#ownedExternalAgentPid = null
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

  /** DSH 启动时自动恢复远程隧道（跟随 DSH 网关启停：网关启动/重启即自动拉起，手动关闭后不再跟随）。 */
  async syncWithHostStart() {
    const gwCfg = await this.#readGatewayConfig()
    if (!(await this.#isFollowEnabled(gwCfg))) {
      this.logger?.info?.('botmode: remote auto-start skipped (manually disabled)')
      return false
    }
    const mode = await this.#resolveRemoteMode()
    if (mode === 'worker') {
      const gwUrl = await this.#effectiveGatewayUrl()
      if (this.#requiresHubLoginFor(gwUrl) && !(await this.#readHubAccount())) {
        this.logger?.info?.('botmode: remote channel-2 auto-start skipped (account login required)')
        return false
      }
    }
    try {
      // 使用 restart: false：若隧道与当前偏好模式一致且健康在线则直接零中断复用（升级/重载不掉线）
      await this.up({ restart: false })
      this.logger?.info?.(`botmode: remote gateway auto-started with DSH host (mode=${mode})`)
      return true
    } catch (error) {
      this.logger?.warn?.(`botmode: remote auto-start failed: ${String(error?.message ?? error)}`)
      return false
    }
  }

  /** 兼容旧调用名。 */
  async resumeGatewayAgent() {
    if (this.hostManaged) return this.syncWithHostStart()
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

  /** 持久连接只提供中继连接（自建直连中转 quaybot.cc.cd）；Cloudflare 云中继入口已下线。 */
  async setGatewayChannel({ channel } = {}) {
    const key = String(channel ?? '').trim().toLowerCase()
    // '' 表示「使用唯一入口」；其余历史别名统一落到中继连接，任何 Cloudflare 通道请求都不再受理
    const accepted = ['', 'self', 'ch2', '2', 'relay', '中继']
    if (!accepted.includes(key)) {
      throw new Error('持久连接仅支持中继连接（quaybot.cc.cd），Cloudflare 通道已移除')
    }
    const targetUrl = GATEWAY_RELAY_URL
    const prevGwCfg = await this.#readGatewayConfig()
    const followEnabled = await this.#isFollowEnabled(prevGwCfg)
    await this.#writeGatewayConfig({ mode: 'worker', gatewayUrl: targetUrl })
    await this.#ensureDefaultConfig().catch(() => {})
    const cfg = (await readJson(this.configPath)) || {}
    if (cfg?.public?.mode && cfg.public.mode !== 'none') {
      const nextCfg = {
        ...cfg,
        public: { ...(cfg.public || {}), mode: 'none', hostname: null, tunnelToken: null, refreshCommand: null },
      }
      await atomicWriteFile(this.configPath, `${JSON.stringify(nextCfg, null, 2)}\n`, { mode: 0o600 }).catch(() => {})
    }

    // 中继连接必须先登录中转账号：未登录时立即断开旧 Agent 并引导登录
    if (this.#requiresHubLoginFor(targetUrl)) {
      const acct = await this.#readHubAccount()
      if (!acct) {
        await this.#stopGatewayAgent()
        return {
          ok: true,
          channel: resolveGatewayChannel(targetUrl),
          gatewayUrl: targetUrl,
          needsHubLogin: true,
          status: await this.status(),
        }
      }
    }

    await this.ensureGatewayIdentity({ gatewayUrl: targetUrl })
    const runtime = await readJson(this.runtimePath)
    if (runtime && isAlive(runtime.pid)) {
      await this.#ensureGatewayAgent({ localPort: runtime.listen?.port || 44691, forceRestart: true })
      await this.#waitForAgent({ timeoutMs: 12_000 })
    } else if (this.hostManaged && followEnabled) {
      await this.up({ restart: false })
    }
    return { ok: true, channel: resolveGatewayChannel(targetUrl), gatewayUrl: targetUrl, status: await this.status() }
  }

  /** 设置自定义中转地址（传空字符串恢复中继连接，同时切入持久连接模式，保留已有开关与验证状态）。 */
  async gatewaySetUrl({ gatewayUrl } = {}) {
    const raw = String(gatewayUrl ?? '').trim()
    const nextUrl = raw ? normalizeGatewayUrl(raw) : GATEWAY_RELAY_URL
    invalidateHubAuthProbe()
    await this.#writeGatewayConfig({ mode: 'worker', gatewayUrl: nextUrl, authUrl: null })
    await this.ensureGatewayIdentity({ gatewayUrl: nextUrl })
    const runtime = await readJson(this.runtimePath)
    if (runtime && isAlive(runtime.pid)) {
      await this.#ensureGatewayAgent({ localPort: runtime.listen?.port || 44691, forceRestart: true })
      await this.#waitForAgent({ timeoutMs: 12_000 })
    }
    return { ok: true, gatewayUrl: nextUrl, status: await this.status() }
  }

  /** 切换严格零知识模式（开启后本机 relay 与中心 Worker 边缘均拒绝明文业务流量，仅允许 E2EE v2 密文通道）。 */
  async setE2eStrict({ strict } = {}) {
    const enabled = Boolean(strict)
    const startedAt = Date.now()
    await this.#ensureDefaultConfig().catch(() => {})
    const cfg = (await readJson(this.configPath)) || {}
    const nextCfg = {
      ...cfg,
      e2e: {
        ...(cfg.e2e || {}),
        enabled: true,
        strict: enabled,
      },
    }
    await atomicWriteFile(this.configPath, `${JSON.stringify(nextCfg, null, 2)}\n`, { mode: 0o600 })

    const runtime = await readJson(this.runtimePath)
    if (runtime) {
      await atomicWriteFile(
        this.runtimePath,
        `${JSON.stringify({ ...runtime, e2eStrict: enabled }, null, 2)}\n`,
        { mode: 0o600 },
      ).catch(() => {})
    }

    // 中继连接模式下同步重连 agent，让中继边缘秒级切换严格拦截策略
    if ((await this.#usesWorkerRelay()) && runtime && isAlive(runtime.pid)) {
      await this.#ensureGatewayAgent({ localPort: runtime.listen?.port || 44691, forceRestart: true })
      await this.#waitForAgent({ timeoutMs: 12_000 })
    }

    this.lastAction = {
      args: ['e2e', enabled ? '--strict' : '--compat'],
      ok: true,
      at: new Date().toISOString(),
      ms: Date.now() - startedAt,
      mode: 'in-process',
    }
    return { ok: true, strict: enabled, status: await this.status() }
  }

  /** 重置本机专属中转地址（生成全新 hostId + secret 并轮换隧道加密身份，旧地址与旧隧道立即失效）。 */
  async gatewayReset() {
    await this.#stopGatewayAgent()
    const nextIdentity = await this.ensureGatewayIdentity({ reset: true })
    // 同步轮换本机 E2E 长期身份与 tunnelId，杜绝旧隧道密文/密钥延续
    try {
      const cfg = this.#loadRemoteConfig()
      await mkdir(cfg.stateDir, { recursive: true })
      const keyring = new KeyRing({
        statePath: keyRingPath(cfg.stateDir),
        rotateHours: cfg.tokens.rotateHours,
        graceMinutes: cfg.tokens.graceMinutes,
        relayRotateHours: cfg.e2e.relayKeyRotateHours,
      })
      keyring.rotateIdentityAndTunnel(nextIdentity?.hostId ?? null)
    } catch {}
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

  /** 读取当前 E2E 状态元数据（零 I/O 依赖远端网络，纯本地密钥环与配置）。 */
  #readE2eMeta() {
    const config = this.#loadRemoteConfig()
    let tunnelId = null
    let relayKid = null
    let pskKid = null
    let fingerprint = null
    try {
      const keyring = new KeyRing({
        statePath: keyRingPath(config.stateDir),
        rotateHours: config.tokens.rotateHours,
        graceMinutes: config.tokens.graceMinutes,
        relayRotateHours: config.e2e.relayKeyRotateHours,
      })
      tunnelId = keyring.tunnelId
      relayKid = keyring.identity.kid
      pskKid = keyring.activePsk()?.kid ?? null
      fingerprint = keyring.fingerprint()
    } catch {}
    let credentialsCount = 0
    try {
      credentialsCount = new CredentialStore({ stateDir: config.stateDir }).list().length
    } catch {}
    return {
      enabled: Boolean(config.e2e?.enabled ?? true),
      strict: Boolean(config.e2e?.strict),
      protoMax: 3,
      credentialsCount,
      tunnelId,
      relayKid,
      pskKid,
      fingerprint,
    }
  }

  /** 生成一次性设备配对码（仅用于 E2EE v3 非对称公钥注册，用完即焚、5 分钟过期）。 */
  async issuePairingCode({ label = '', ttlSeconds = 300 } = {}) {
    const config = this.#loadRemoteConfig()
    await mkdir(config.stateDir, { recursive: true })
    const keyring = new KeyRing({
      statePath: keyRingPath(config.stateDir),
      rotateHours: config.tokens.rotateHours,
      graceMinutes: config.tokens.graceMinutes,
      relayRotateHours: config.e2e.relayKeyRotateHours,
    })
    const store = new CredentialStore({ stateDir: config.stateDir, logger: this.logger })
    const issued = store.issuePairingCode({
      tunnelId: keyring.tunnelId,
      label,
      ttlMs: Math.max(30, Math.min(Number(ttlSeconds) || 300, 1800)) * 1000,
    })
    const st = await this.status({ qr: false })
    const pairUrl = st.publicUrl
      ? `${String(st.publicUrl).replace(/\/+$/u, '')}/?pair=${encodeURIComponent(issued.code)}`
      : null
    return {
      ok: true,
      code: issued.code,
      expiresAt: issued.expiresAt,
      ttlSec: issued.ttlSec,
      tunnelId: keyring.tunnelId,
      pairUrl,
      pairQrDataUrl: pairUrl ? qrDataUrl(pairUrl) : null,
    }
  }

  /** 列出所有已配对的非对称设备公钥（仅含公钥指纹与元数据，不含任何私钥）。 */
  listCredentials() {
    const config = this.#loadRemoteConfig()
    const store = new CredentialStore({ stateDir: config.stateDir, logger: this.logger })
    return { ok: true, credentials: store.list() }
  }

  /** 吊销一台已配对设备的公钥并断开其活跃 E2EE 会话。 */
  revokeCredential(credId) {
    const cleanId = String(credId || '').trim()
    if (!cleanId) throw new Error('credId 不能为空')
    const config = this.#loadRemoteConfig()
    const store = new CredentialStore({ stateDir: config.stateDir, logger: this.logger })
    const removed = store.revoke(cleanId)
    const activeRevoked = this.#inProcessSupervisor?.edge?.revokeCredential?.(cleanId)?.revokedSessions ?? 0
    return { ok: true, credId: cleanId, removed, revokedSessions: activeRevoked, credentials: store.list() }
  }

  /** 读取中心中转链接（基于本地密钥环与连接密码实时组装，不硬编码任何密码）。 */
  #buildGatewayLinks(gwBase) {
    const config = this.#loadRemoteConfig()
    const strict = Boolean(config.e2e?.strict)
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
      // 严格零知识模式下不再暴露明文 ?token= 链接
      if (config.proxy.appBridge && !strict) {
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

  /** 对当前绑定中继做延迟测速：优先 /healthz，失败再试 /auth；取多次采样的中位数。 */
  async probeLatency({ timeoutMs = 2500, samples = 3 } = {}) {
    const gatewayUrl = await this.#effectiveGatewayUrl()
    const base = String(gatewayUrl || '').replace(/\/+$/u, '')
    if (!base) return { ok: false, error: 'missing_gateway', rttMs: 0, gatewayUrl: '', samples: [] }
    const timeout = Math.max(500, Number(timeoutMs) || 2500)
    const sampleCount = Math.max(1, Math.min(5, Number(samples) || 3))
    const targets = [`${base}/healthz`, `${base}/auth`]
    let lastError = ''
    const measure = async (url) => {
      const t0 = Date.now()
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), timeout)
      try {
        const res = await fetchWithProxy(url, {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: { accept: '*/*' },
        })
        const rttMs = Date.now() - t0
        if (res && res.status > 0 && res.status < 500) return { ok: true, rttMs, status: res.status, url }
        lastError = `HTTP ${res?.status || 0}`
        return { ok: false, rttMs, status: res?.status || 0, url }
      } catch (error) {
        lastError = String(error?.message || error)
        return { ok: false, rttMs: 0, url }
      } finally {
        clearTimeout(timer)
      }
    }
    for (const url of targets) {
      const first = await measure(url)
      if (!first.ok) continue
      const rtts = [first.rttMs]
      for (let i = 1; i < sampleCount; i += 1) {
        const next = await measure(url)
        if (next.ok) rtts.push(next.rttMs)
      }
      rtts.sort((a, b) => a - b)
      const rttMs = rtts[Math.floor(rtts.length / 2)]
      return { ok: true, rttMs, status: first.status, url, gatewayUrl: base, samples: rtts }
    }
    return { ok: false, rttMs: 0, error: lastError || 'unreachable', gatewayUrl: base, samples: [] }
  }

  /** 运行态 + 中心中转状态 + 链接 + 二维码。 */
  async status({ qr = true } = {}) {
    const [runtime, savedTunnel, fileIdentity, hubAccount, agentMeta, agentStatus, cloudflared] = await Promise.all([
      readJson(this.runtimePath),
      readJson(this.tunnelStatePath),
      readJson(this.gatewayIdentityPath),
      this.#readHubAccount(),
      readJson(this.gatewayAgentPidPath),
      readJson(this.gatewayAgentStatusPath),
      this.detectCloudflared(),
    ])
    const running = Boolean(runtime && isAlive(runtime.pid))
    const port = runtime?.listen?.port ?? null
    const localHealthy = running && port ? await probe(`http://127.0.0.1:${port}/__dsh/health`) : false

    const remoteMode = await this.#resolveRemoteMode()
    const publicMode = remoteMode === 'worker' ? 'worker' : 'quick'
    const workerRelayEnabled = remoteMode === 'worker'
    const configuredGatewayUrl = await this.#effectiveGatewayUrl()
    const requiresHubLogin = Boolean(workerRelayEnabled && this.#requiresHubLoginFor(configuredGatewayUrl))
    const needsHubLogin = Boolean(requiresHubLogin && !hubAccount)
    const identity = requiresHubLogin
      ? (hubAccount ? { hostId: hubAccount.hostId, secret: hubAccount.secret, gatewayUrl: configuredGatewayUrl } : null)
      : fileIdentity
    const hasGatewayIdentity = Boolean(identity?.hostId && identity?.secret && identity?.gatewayUrl)
    const publicHubAccount = hubAccount
      ? {
          email: hubAccount.email,
          slug: hubAccount.slug,
          hostId: hubAccount.hostId,
          publicUrl: buildHostPublicUrl(configuredGatewayUrl || hubAccount.gatewayUrl || GATEWAY_RELAY_URL, hubAccount.hostId),
          loggedInAt: hubAccount.loggedInAt,
        }
      : null
    const gwCfg = await this.#readGatewayConfig()
    const hubAuthUrl = requiresHubLogin ? resolveHubAuthUrl(configuredGatewayUrl, gwCfg?.authUrl) : null
    const hubAuthProbe = requiresHubLogin ? await probeHubAuthUrl(hubAuthUrl) : null
    const e2e = this.#readE2eMeta()
    const followEnabled = await this.#isFollowEnabled(gwCfg)
    const hasPassword = this.#hasConnectPassword()

    // 分支 A：长期使用模式（中继连接固定中转，Cloudflare 云中继入口已下线）
    // 无论是否已生成 gateway-identity，都严格走此分支，绝不落入分支 B 把旧的 trycloudflare.com 临时隧道地址泄露到长期模式
    if (workerRelayEnabled) {
      const agentPid = agentMeta?.pid ?? null
      const agentMatchesIdentity = !agentMeta?.hostId || !identity?.hostId || agentMeta.hostId === identity.hostId
      const agentAlive = hasGatewayIdentity
        && agentMatchesIdentity
        && Boolean(this.#inProcessAgent || (agentPid && isAlive(agentPid)))
      const agentState = needsHubLogin
        ? 'login_required'
        : (!hasGatewayIdentity
          ? 'stopped'
          : (!agentAlive ? (running ? 'disconnected' : 'stopped') : (agentStatus?.state || 'connecting')))
      const agentConnected = !needsHubLogin && agentAlive && agentState === 'connected'
      const gwBase = hasGatewayIdentity ? buildHostPublicUrl(identity.gatewayUrl, identity.hostId) : null
      const ready = Boolean(!needsHubLogin && running && localHealthy && agentConnected && gwBase)

      const links = gwBase && running && agentAlive && !needsHubLogin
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
      const cleanConnectUrl = ready && gwBase ? `${gwBase.replace(/\/+$/u, '')}/__dsh/connect` : null
      const parsed = parseGatewayLink(activeLink)

      const effectiveUrl = hasGatewayIdentity ? identity.gatewayUrl : configuredGatewayUrl
      const candidateUrls = agentAlive && Array.isArray(agentStatus?.candidateUrls)
        ? agentStatus.candidateUrls
        : buildRelayCandidateList(effectiveUrl)
      const activeGatewayUrl = agentAlive && agentStatus?.gatewayUrl
        ? agentStatus.gatewayUrl
        : effectiveUrl
      const gateway = {
        mode: 'worker-relay',
        channel: resolveGatewayChannel(effectiveUrl),
        channels: GATEWAY_CHANNELS,
        gatewayUrl: effectiveUrl,
        activeGatewayUrl,
        candidateUrls,
        failoverCount: agentAlive ? (agentStatus?.failoverCount ?? 0) : 0,
        lastFailoverAt: agentAlive ? (agentStatus?.lastFailoverAt ?? null) : null,
        relayCircuit: agentAlive && agentStatus?.circuit
          ? agentStatus.circuit
          : defaultRelayCircuitBreaker.snapshot(candidateUrls),
        defaultGatewayUrl: GATEWAY_RELAY_URL,
        relayGatewayUrl: GATEWAY_RELAY_URL,
        hostId: hasGatewayIdentity ? identity.hostId : null,
        publicUrl: gwBase,
        state: agentState,
        connected: agentConnected,
        requiresLogin: requiresHubLogin,
        needsLogin: needsHubLogin,
        authUrl: hubAuthUrl,
        authProbe: hubAuthProbe,
        pid: agentAlive ? agentPid : null,
        connectedAt: agentAlive ? (agentStatus?.connectedAt ?? null) : null,
        reconnects: agentAlive ? (agentStatus?.reconnects ?? 0) : 0,
        lastError: needsHubLogin
          ? null
          : (agentAlive ? (agentStatus?.lastError ?? null) : (running && hasGatewayIdentity ? '中转代理未运行' : null)),
        // 认证类失败单独透出：界面据此给出「重新登录 / 重新配对 / 升级客户端」这种可执行判断
        authError: needsHubLogin ? null : (agentAlive ? (agentStatus?.authError ?? null) : null),
      }

      const payload = {
        ok: true,
        mode: 'worker',
        hostManaged: this.hostManaged,
        followEnabled,
        hasPassword,
        needsHubLogin,
        hubAccount: publicHubAccount,
        hubAuthUrl,
        hubAuthProbe,
        running,
        healthy: ready,
        localHealthy,
        tunnelReady: agentConnected,
        pid: runtime?.pid ?? null,
        port,
        publicUrl: ready ? gwBase : null,
        qrUrl: cleanConnectUrl,
        // 宿主托管模式下严禁对外分发 token / #k= / 带明文密码的链接，只走隧道输入密码连接
        link: this.hostManaged ? null : activeLink,
        appLink: this.hostManaged ? null : activeAppLink,
        appBridge: this.hostManaged ? false : Boolean(activeAppLink),
        connectLink: this.hostManaged ? cleanConnectUrl : activeConnectLink,
        connectEnabled: hasPassword,
        e2e,
        gateway,
        cloudflared,
        token: this.hostManaged ? null : (parsed?.key || parsed?.token || null),
        keyKind: this.hostManaged ? 'password' : (parsed?.key ? 'psk' : parsed?.token ? 'legacy-token' : null),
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
    const activeAppLink = running && tunnelReady && !e2e.strict ? (runtime?.appLink ?? null) : null
    const activePublicUrl = running && tunnelReady ? (runtime?.publicUrl ?? null) : null
    const activeConnectLink = running && tunnelReady ? (runtime?.connectLink ?? null) : null
    const parsed = parseGatewayLink(activeLink)
    const cleanPublicUrl = activePublicUrl ?? parsed?.origin ?? null
    const cleanConnectUrl = running && tunnelReady && cleanPublicUrl
      ? `${String(cleanPublicUrl).replace(/\/+$/u, '')}/__dsh/connect`
      : null
    const health = localHealthy && tunnelReady
    const effectiveTunnelState = running && tunnelManaged && !tunnelPidAlive
      ? 'exited'
      : (runtime?.tunnel?.state ?? null)

    const payload = {
      ok: true,
      mode: publicMode,
      hostManaged: this.hostManaged,
      followEnabled,
      hasPassword,
      running,
      healthy: health,
      localHealthy,
      tunnelReady: running ? tunnelReady : false,
      pid: runtime?.pid ?? null,
      port,
      publicUrl: cleanPublicUrl,
      qrUrl: cleanConnectUrl,
      link: this.hostManaged ? null : (activeLink || null),
      appLink: this.hostManaged ? null : activeAppLink,
      appBridge: this.hostManaged ? false : Boolean(activeAppLink),
      // 零知识口令不再把明文密码拼进深链，非托管模式的 connectLink 因而恒为空；connectEnabled 以
      // 「是否已设置口令」为准，否则链接为空会把已启用的口令认证误报成关闭
      connectLink: this.hostManaged ? cleanConnectUrl : activeConnectLink,
      connectEnabled: hasPassword,
      e2e,
      gateway: workerRelayEnabled ? {
        mode: 'worker-relay',
        channel: resolveGatewayChannel(configuredGatewayUrl),
        channels: GATEWAY_CHANNELS,
        gatewayUrl: configuredGatewayUrl,
        defaultGatewayUrl: GATEWAY_RELAY_URL,
        relayGatewayUrl: GATEWAY_RELAY_URL,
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
      token: this.hostManaged ? null : (parsed?.key || parsed?.token || null),
      keyKind: this.hostManaged ? 'password' : (parsed?.key ? 'psk' : parsed?.token ? 'legacy-token' : null),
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
    // 宿主托管模式：二维码只编码无密码、无 token 的纯净隧道连接地址（/__dsh/connect），强制扫码后输入密码
    if (this.hostManaged) {
      if (payload.qrUrl) {
        try {
          payload.qrDataUrl = qrDataUrl(payload.qrUrl)
          payload.connectQrDataUrl = payload.qrDataUrl
        } catch (error) {
          payload.qrError = String(error?.message ?? error)
          payload.connectQrError = payload.qrError
        }
      }
      return
    }
    // 兼容非宿主托管/单测路径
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

  /** 启动/恢复远程中转服务（本地 relay + 中继连接反向连接），并发自动去重。 */
  async up({ source, restart = false } = {}) {
    if (this.#upInFlight) return this.#upInFlight
    const task = this.#doUp({ source, restart }).finally(() => {
      if (this.#upInFlight === task) this.#upInFlight = null
    })
    this.#upInFlight = task
    return task
  }

  async #doUp({ source, restart = false } = {}) {
    const useWorker = await this.#usesWorkerRelay()
    if (useWorker) {
      const gwUrl = await this.#effectiveGatewayUrl()
      if (this.#requiresHubLoginFor(gwUrl) && !(await this.#readHubAccount())) {
        await this.#stopGatewayAgent()
        return { ...(await this.status()), started: false, needsHubLogin: true, error: '请先登录自建中转账号' }
      }
    }
    if (this.hostManaged) {
      await this.#writeGatewayConfig({ enabled: true })
    }
    let before = await this.status({ qr: false })
    const strictE2e = Boolean(before.e2e?.strict)
    const hasEndpoint = this.hostManaged
      ? Boolean(before.publicUrl && before.qrUrl)
      : Boolean(before.link && (strictE2e || before.appLink))
    const alreadyReady = useWorker
      ? Boolean(before.running && before.localHealthy && before.gateway?.connected && hasEndpoint)
      : Boolean(before.running && before.healthy && hasEndpoint)
    if (!restart && alreadyReady) {
      return { ...(await this.status()), started: false, message: '网关已在线' }
    }
    if (!this.hostManaged && (!this.bin || !existsSync(this.bin))) {
      await this.#run(['up'], { timeoutMs: 30_000 })
    }
    if (!useWorker && before.cloudflared?.needsDownload) {
      if (!source) {
        return { ...(await this.status()), started: false, needsCloudflared: true }
      }
      await this.installCloudflared(source)
      if (before.running) {
        await this.down({ keepFollowState: true }).catch(() => {})
        before = await this.status({ qr: false })
      }
    } else if (restart && before.running) {
      await this.down({ keepFollowState: true }).catch(() => {})
      before = await this.status({ qr: false })
    } else if (before.running) {
      const tunnelState = before.tunnel?.state
      const tunnelBroken = !useWorker && (tunnelState === 'backoff' || tunnelState === 'error' || tunnelState === 'exited')
      if (tunnelBroken || !before.localHealthy) {
        this.logger?.warn?.(`botmode: remote gateway running but unhealthy/degraded (tunnel=${tunnelState ?? 'unknown'}), restarting cleanly`)
        await this.down({ keepFollowState: true }).catch(() => {})
        before = await this.status({ qr: false })
      }
    }

    // 1) 确保本地 relay（127.0.0.1:44691）配置与用户偏好的模式一致，防止重装后 config.json 漂移
    const remoteMode = await this.#resolveRemoteMode()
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
          await this.down({ keepFollowState: true }).catch(() => {})
          before = await this.status({ qr: false })
        }
      }
    } else if (remoteMode === 'quick') {
      await this.#ensureDefaultConfig().catch(() => {})
      const cfg = (await readJson(this.configPath)) || {}
      const isOfflineStub = cfg?.public?.mode === 'none' && Boolean(cfg?.proxy?.publicUrl)
      if (!isOfflineStub && cfg?.public?.mode !== 'quick') {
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
        await atomicWriteFile(this.configPath, `${JSON.stringify(nextCfg, null, 2)}\n`, { mode: 0o600 }).catch(() => {})
        if (before.running) {
          await this.down({ keepFollowState: true }).catch(() => {})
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

    // 2) 中继连接模式：启动/重连 gateway-agent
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
      const strictE2e = Boolean(last.e2e?.strict)
      const readyEndpoint = this.hostManaged
        ? Boolean(last.publicUrl && last.qrUrl)
        : Boolean(last.link && (strictE2e || last.appLink))
      if (last.running && last.healthy && readyEndpoint) return this.status()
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
        if (this.hostManaged) {
          throw new Error('远程连接密码不能为空')
        }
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
      if (this.hostManaged && password.trim().length < 4) {
        throw new Error('远程连接密码长度不能少于 4 位')
      }
      if (!cp.set(password)) throw new Error('写入连接密码失败')
      const before = await this.status({ qr: false })
      const runtime = await readJson(this.runtimePath)
      const base = before.publicUrl ?? runtime?.publicUrl ?? config.proxy?.publicUrl ?? null
      const secret = cp.plaintext()
      const link = !this.hostManaged && base && secret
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
      const st = await this.status()
      return this.hostManaged
        ? { ...st, connectEnabled: true, hasPassword: true }
        : { ...st, connectEnabled: true, connectLink: link }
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

  async down({ keepFollowState = false } = {}) {
    const startedAt = Date.now()
    if (this.hostManaged && !keepFollowState) {
      await this.#writeGatewayConfig({ enabled: false })
    }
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
      if (runtime?.inProcess === true && pid && pid !== process.pid && isAlive(pid)) {
        this.logger?.warn?.(`botmode: refusing to kill another active DSH host process (pid=${pid}) during down()`)
      } else {
        await this.#stopPid(pid)
        await this.#stopTunnelProcess()
        if (!pid || pid === process.pid || !isAlive(pid)) {
          await rm(this.runtimePath, { force: true }).catch(() => {})
        }
      }
      this.lastAction = { args: ['stop'], ok: true, at: new Date().toISOString(), ms: Date.now() - startedAt, mode: 'in-process' }
    }
    await sleep(300)
    await rm(this.linkPath, { force: true }).catch(() => {})
    return { ...(await this.status()), stopped: true }
  }

  /** 插件卸载 / DSH 网关关闭时仅释放本实例/本进程托管的远程隧道与 relay，绝不误杀其他存活宿主进程的隧道。 */
  async dispose() {
    await this.hubGithubCancel().catch(() => {})
    let changed = false
    let ownedRuntime = false
    if (this.#inProcessAgent) {
      try { this.#inProcessAgent.stop() } catch {}
      this.#inProcessAgent = null
      changed = true
      ownedRuntime = true
    }
    if (this.#inProcessSupervisor) {
      const supervisor = this.#inProcessSupervisor
      this.#inProcessSupervisor = null
      await supervisor.shutdown('dispose', { keepTunnel: false }).catch(() => {})
      changed = true
      ownedRuntime = true
    }
    if (this.hostManaged) {
      const runtime = await readJson(this.runtimePath)
      const agentMeta = await readJson(this.gatewayAgentPidPath)
      const ownsAgent = Boolean(
        ownedRuntime
        || (this.#ownedExternalAgentPid && agentMeta?.pid === this.#ownedExternalAgentPid)
        || agentMeta?.pid === process.pid
        || agentMeta?.ownerPid === process.pid,
      )
      const ownsRelay = Boolean(ownedRuntime || runtime?.pid === process.pid)
      if (ownsAgent) {
        await this.#stopGatewayAgent().catch(() => {})
      }
      if (ownsRelay) {
        await this.#stopTunnelProcess().catch(() => {})
        await rm(this.runtimePath, { force: true }).catch(() => {})
        await rm(this.linkPath, { force: true }).catch(() => {})
      }
    }
    return changed
  }

  inspectLink(text) {
    return inspectLink(text)
  }
}
