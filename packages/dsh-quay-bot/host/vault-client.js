/**
 * Thin RPC client for the vault process (unix socket, 0700).
 *
 * The gateway never holds the vault master key and never receives a stored
 * secret: the only calls made from here are "create a card", "store what the
 * App sent", "paste it into a window" and "does this origin have an entry".
 */
import { request } from 'node:http'
import { homedir } from 'node:os'
import { join } from 'node:path'

const SOCKET_PATH = process.env.VAULT_SOCKET || join(homedir(), '.vault', 'vault.sock')
const DEFAULT_TIMEOUT = 20_000

export function vaultRpc(path, payload, { method = 'POST', timeout = DEFAULT_TIMEOUT } = {}) {
  const body = payload === undefined ? '' : JSON.stringify(payload)
  return new Promise((resolve) => {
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
          resolve({ status: res.statusCode || 0, ...JSON.parse(raw) })
        } catch (_error) {
          resolve({ status: res.statusCode || 0, ok: false, error: 'bad_response', raw: raw.slice(0, 200) })
        }
      })
    })
    req.on('timeout', () => { req.destroy(new Error('vault timeout')) })
    req.on('error', error => resolve({ ok: false, error: 'vault_unreachable', detail: String(error && error.message) }))
    req.end(body)
  })
}

export const vault = {
  createCard: input => vaultRpc('/card', input),
  cardInfo: cardId => vaultRpc(`/card?cardId=${encodeURIComponent(cardId)}`, undefined, { method: 'GET' }),
  storeEntry: input => vaultRpc('/entry', input),
  fill: input => vaultRpc('/fill', input, { timeout: 35_000 }),
  status: origin => vaultRpc(`/status?origin=${encodeURIComponent(origin)}`, undefined, { method: 'GET' }),
  list: () => vaultRpc('/list', undefined, { method: 'GET' }),
  remove: entryId => vaultRpc('/delete', { entryId }),
  health: () => vaultRpc('/health', undefined, { method: 'GET' }),
}

/** Card marker the model copies verbatim; the App expands it into a form. */
export const cardMarker = cardId => `[vault-card:${cardId}]`
export const CARD_MARKER_RE = /\[vault-card:(vc_[a-z0-9]+)\]/g