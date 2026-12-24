/**
 * Built-in trycua/cua computer-use integration for every Bot.
 *
 * Discovers (and, outside tests, best-effort installs) the upstream `cua-driver`
 * executable, then registers Bot MCP server `cua-driver` so every Bot session
 * can call `mcp__cua-driver__*`. Android on-device DSH skips this path.
 */
import { execFile } from 'node:child_process'
import { access, chmod, constants, mkdir, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { isAndroidAppRuntime } from '../../virtual-screen/host/android-native.js'

const execFileAsync = promisify(execFile)

export const CUA_MCP_SERVER_NAME = 'cua-driver'
export const CUA_MCP_ARGS = Object.freeze(['mcp'])
export const CUA_TOOL_CALL_TIMEOUT_MS = 120_000
export const CUA_PROXY_PATH = join(dirname(fileURLToPath(import.meta.url)), '..', 'computer-use', 'mcp-proxy.mjs')

const existsExecutable = async (filePath) => {
  if (!filePath) return false
  try {
    const info = await stat(filePath)
    if (!info.isFile()) return false
  } catch {
    return false
  }
  try {
    await access(filePath, constants.X_OK)
    return true
  } catch {
    try {
      await access(filePath, constants.F_OK)
      return process.platform === 'win32'
    } catch {
      return false
    }
  }
}

const pathCandidates = (env = process.env) => {
  const home = env.HOME || env.USERPROFILE || homedir()
  const dshHome = env.DSH_HOME && env.DSH_HOME !== '' ? env.DSH_HOME : join(home, '.dsh')
  const names = process.platform === 'win32' ? ['cua-driver.exe', 'cua-driver.cmd', 'cua-driver'] : ['cua-driver']
  const dirs = [
    join(dshHome, 'botmode', 'cua', 'bin'),
    join(home, '.local', 'bin'),
    join(home, '.cua', 'bin'),
    '/usr/local/bin',
    '/opt/homebrew/bin',
    ...(typeof env.PATH === 'string' ? env.PATH.split(delimiter) : []),
  ].filter(Boolean)
  const out = []
  if (typeof env.CUA_DRIVER_PATH === 'string' && env.CUA_DRIVER_PATH.trim() !== '') {
    out.push(env.CUA_DRIVER_PATH.trim())
  }
  for (const dir of dirs) {
    for (const name of names) out.push(join(dir, name))
  }
  if (process.platform === 'darwin') {
    out.push('/Applications/CuaDriver.app/Contents/MacOS/cua-driver')
    out.push(join(home, 'Applications', 'CuaDriver.app', 'Contents', 'MacOS', 'cua-driver'))
  }
  return [...new Set(out)]
}

export async function resolveCuaDriverBinary(options = {}) {
  const env = options.env || process.env
  for (const candidate of pathCandidates(env)) {
    if (await existsExecutable(candidate)) return candidate
  }
  return ''
}

export function cuaInstallRoot(store, env = process.env) {
  if (store?.root) return join(store.root, 'cua')
  const home = env.HOME || env.USERPROFILE || homedir()
  const dshHome = env.DSH_HOME && env.DSH_HOME !== '' ? env.DSH_HOME : join(home, '.dsh')
  return join(dshHome, 'botmode', 'cua')
}

export function isCuaAutoInstallEnabled(env = process.env) {
  if (env.BOTMODE_CUA_AUTO_INSTALL === '0') return false
  if (env.BOTMODE_CUA_AUTO_INSTALL === '1') return true
  if (env.NODE_TEST_CONTEXT) return false
  if (process.argv.some(arg => /(?:^|[\\/])test[\\/].+\.(?:mjs|js)$/.test(String(arg)))) return false
  return true
}

export function builtinCuaServerEntry(command) {
  return {
    transport: 'stdio',
    command: process.execPath,
    args: [CUA_PROXY_PATH],
    env: {
      CUA_DRIVER_PATH: command,
      CUA_DRIVER_PERMISSION_MODE: 'standard',
    },
    enabled: true,
    toolCallTimeoutMs: CUA_TOOL_CALL_TIMEOUT_MS,
  }
}

const looksLikeBuiltinCuaEntry = (entry) => {
  if (!entry || typeof entry !== 'object') return false
  const command = String(entry.command || '')
  const args = Array.isArray(entry.args) ? entry.args.map(String) : []
  const base = command.split(/[\\/]/).pop() || ''
  const proxy = args.some(arg => arg.endsWith('mcp-proxy.mjs') || arg.endsWith('mcp-proxy.js'))
  const legacyDriver = (base === 'cua-driver' || base === 'cua-driver.exe' || command.includes(`${join('botmode', 'cua')}`))
    && (args.length === 0 || (args.length === 1 && args[0] === 'mcp'))
  return proxy || legacyDriver
}

async function runInstall(command, args, options) {
  await execFileAsync(command, args, {
    timeout: options.timeoutMs ?? 180_000,
    env: { ...process.env, ...(options.env || {}) },
    windowsHide: true,
  })
}

export async function installCuaDriver(options = {}) {
  const store = options.store
  const logger = options.logger
  const env = { ...(options.env || process.env) }
  const root = cuaInstallRoot(store, env)
  const binDir = join(root, 'bin')
  await mkdir(binDir, { recursive: true })
  env.CUA_DRIVER_NO_CONNECT = '1'
  env.CUA_DRIVER_NO_TEST = '1'
  env.CUA_DRIVER_NO_MODIFY_PATH = '1'
  env.CUA_DRIVER_RS_INSTALL_DIR = binDir
  env.CUA_DRIVER_RS_HOME = root

  if (process.platform === 'win32') {
    logger?.info?.('botmode: installing cua-driver for Windows host computer use')
    await runInstall('powershell.exe', [
      '-NoProfile',
      '-ExecutionPolicy', 'Bypass',
      '-Command',
      'irm https://cua.ai/driver/install.ps1 | iex',
    ], { env, timeoutMs: 240_000 })
  } else {
    logger?.info?.(`botmode: installing cua-driver into ${binDir}`)
    await runInstall('/bin/bash', [
      '-c',
      'curl -fsSL https://cua.ai/driver/install.sh | /bin/bash -s -- --bin-dir "$CUA_DRIVER_RS_INSTALL_DIR" --no-modify-path --no-connect --no-test',
    ], { env, timeoutMs: 240_000 })
  }

  const installed = join(binDir, process.platform === 'win32' ? 'cua-driver.exe' : 'cua-driver')
  if (await existsExecutable(installed)) {
    try { await chmod(installed, 0o755) } catch { /* windows / already executable */ }
    return installed
  }
  return resolveCuaDriverBinary({ env: options.env || process.env })
}

/**
 * Ensure every Bot can see the built-in cua-driver MCP server.
 * Existing user customizations and explicit disables are preserved.
 */
export async function ensureBuiltinCuaMcp({ mcp, store, logger, install = false, env = process.env } = {}) {
  if (!mcp || typeof mcp.load !== 'function') return { ok: false, skipped: true, reason: 'no-mcp' }
  if (isAndroidAppRuntime()) return { ok: true, skipped: true, reason: 'android' }

  await mcp.load()
  let binary = await resolveCuaDriverBinary({ env })
  if (!binary && install && isCuaAutoInstallEnabled(env)) {
    try {
      binary = await installCuaDriver({ store, logger, env })
    } catch (error) {
      logger?.warn?.(`botmode: cua-driver install failed: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  if (!binary) {
    return { ok: false, skipped: true, reason: 'missing-binary' }
  }

  const current = mcp.config?.servers?.[CUA_MCP_SERVER_NAME]
  if (!current) {
    await mcp.saveServer(CUA_MCP_SERVER_NAME, builtinCuaServerEntry(binary))
    logger?.info?.(`botmode: registered built-in cua-driver MCP (${binary})`)
    return { ok: true, registered: true, command: binary }
  }
  if (current.enabled === false) {
    return { ok: true, skipped: true, reason: 'disabled', command: current.command }
  }
  if (looksLikeBuiltinCuaEntry(current)) {
    const next = builtinCuaServerEntry(binary)
    const sameProxy = current.command === next.command
      && Array.isArray(current.args)
      && current.args[0] === next.args[0]
      && current.env?.CUA_DRIVER_PATH === binary
    if (!sameProxy) {
      await mcp.saveServer(CUA_MCP_SERVER_NAME, {
        ...next,
        enabled: current.enabled !== false,
      })
      return { ok: true, updated: true, command: binary }
    }
  }
  return { ok: true, skipped: true, reason: 'already-configured', command: current.env?.CUA_DRIVER_PATH || current.command || binary }
}
