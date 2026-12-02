/**
 * Thin RPC client for the vault process (unix socket, 0700).
 *
 * The gateway never holds the vault master key and never receives a stored
 * secret: the only calls made from here are "create a card", "store what the
 * App sent", "paste it into a window" and "does this origin have an entry".
 *
 * Cross-platform auto-start:
 * When the bundled `vault/server.mjs` is present and the local unix socket is
 * not listening yet (e.g. macOS Desktop App or fresh Linux without systemd),
 * `ensureVaultDaemon()` lazily spawns the detached vault daemon using
 * `process.execPath` with `ELECTRON_RUN_AS_NODE=1`.
 */
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { closeSync, existsSync, mkdirSync, openSync } from 'node:fs'
import { request } from 'node:http'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const VAULT_HOME = process.env.HOME || process.env.USERPROFILE || homedir()
const VAULT_DIR = join(VAULT_HOME, '.vault')
const DEFAULT_SOCKET_PATH = process.platform === 'win32'
  ? `\\\\.\\pipe\\dsh-botmode-vault-${createHash('sha256').update(VAULT_HOME.toLowerCase()).digest('hex').slice(0, 12)}`
  : join(VAULT_DIR, 'vault.sock')
const SOCKET_PATH = process.env.VAULT_SOCKET || DEFAULT_SOCKET_PATH
const DEFAULT_TIMEOUT = 20_000
const VAULT_SERVER_PATH = resolve(__dirname, 'vault', 'server.mjs')

let _bootPromise = null

function rawVaultRpc(path, payload, { method = 'POST', timeout = DEFAULT_TIMEOUT } = {}) {
  const body = payload === undefined ? '' : JSON.stringify(payload)
  return new Promise((resolveRpc) => {
    const req = request({
      socketPath: SOCKET_PATH,
      path,
      method,
      headers: body === '' ? {} : {
        'content-type': 'application/json',
        'content-length': Buffer.byteLength(body),
      },
      timeout,
    }, res => {
      const chunks = []
      res.on('data', chunk => chunks.push(chunk))
      res.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8')
        try {
          resolveRpc({ status: res.statusCode || 0, ...JSON.parse(raw) })
        } catch (_error) {
          resolveRpc({ status: res.statusCode || 0, ok: false, error: 'bad_response', raw: raw.slice(0, 200) })
        }
      })
    })
    req.on('timeout', () => { req.destroy(new Error('vault timeout')) })
    req.on('error', error => resolveRpc({ ok: false, error: 'vault_unreachable', detail: String(error && error.message) }))
    req.end(body)
  })
}

export async function ensureVaultDaemon() {
  if (process.env.BOTSCREEN_VAULT_AUTO_START === '0') return false
  if (process.env.VAULT_SOCKET && process.env.VAULT_SOCKET !== DEFAULT_SOCKET_PATH) return false
  if (!existsSync(VAULT_SERVER_PATH)) return false
  if (_bootPromise) return _bootPromise

  _bootPromise = (async () => {
    const quick = await rawVaultRpc('/health', undefined, { method: 'GET', timeout: 1200 })
    if (quick.ok) return true

    const vaultDir = SOCKET_PATH.startsWith('\\\\.\\pipe\\') ? VAULT_DIR : dirname(SOCKET_PATH)
    let logFd = null
    try {
      mkdirSync(vaultDir, { recursive: true, mode: 0o700 })
      logFd = openSync(join(vaultDir, 'vault.log'), 'a', 0o600)
    } catch {
      logFd = null
    }

    try {
      const child = spawn(process.execPath, [VAULT_SERVER_PATH], {
        cwd: dirname(VAULT_SERVER_PATH),
        env: {
          ...process.env,
          ELECTRON_RUN_AS_NODE: '1',
        },
        detached: true,
        windowsHide: true,
        stdio: logFd !== null ? ['ignore', logFd, logFd] : 'ignore',
      })
      child.unref()
    } catch {
      return false
    } finally {
      if (logFd !== null) {
        try { closeSync(logFd) } catch { /* ignore */ }
      }
    }

    const deadline = Date.now() + 3500
    while (Date.now() < deadline) {
      const probe = await rawVaultRpc('/health', undefined, { method: 'GET', timeout: 800 })
      if (probe.ok) return true
      await new Promise(r => setTimeout(r, 120))
    }
    return false
  })().finally(() => {
    _bootPromise = null
  })

  return _bootPromise
}

export async function vaultRpc(path, payload, opts = {}) {
  const first = await rawVaultRpc(path, payload, opts)
  if (first.error === 'vault_unreachable') {
    const started = await ensureVaultDaemon()
    if (started) {
      return rawVaultRpc(path, payload, opts)
    }
  }
  return first
}

export const vault = {
  createCard: input => vaultRpc('/card', input),
  cardInfo: cardId => vaultRpc(`/card?cardId=${encodeURIComponent(cardId)}`, undefined, { method: 'GET' }),
  storeEntry: input => vaultRpc('/entry', input),
  fill: input => vaultRpc('/fill', input, { timeout: 35_000 }),
  status: origin => vaultRpc(`/status?origin=${encodeURIComponent(origin)}`, undefined, { method: 'GET' }),
  list: () => vaultRpc('/list', undefined, { method: 'GET' }),
  updateUsername: input => vaultRpc('/update', input),
  audit: entryId => vaultRpc(`/audit?entryId=${encodeURIComponent(entryId)}`, undefined, { method: 'GET' }),
  remove: entryId => vaultRpc('/delete', { entryId }),
  health: () => vaultRpc('/health', undefined, { method: 'GET' }),
}

/** Card marker the model copies verbatim; the App expands it into a form. */
export const cardMarker = cardId => `[vault-card:${cardId}]`
export const CARD_MARKER_RE = /\[vault-card:(vc_[a-z0-9]+)\]/g
