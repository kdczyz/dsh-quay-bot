/**
 * WebRTC 信令校验与 TURN REST API 短期凭证签发器（零外部依赖）。
 * 遵循 coturn use-auth-secret 规范：
 *   username   = <expiryUnixSeconds>:<deviceId>
 *   credential = base64(HMAC-SHA1(secret, username))
 */
import { createHmac, timingSafeEqual } from 'node:crypto'

export const SIGNAL_TYPES = Object.freeze(new Set(['offer', 'answer', 'ice', 'transport.selected', 'close']))
export const DEFAULT_TURN_TTL_SECONDS = 300
export const MIN_TURN_TTL_SECONDS = 60
export const MAX_TURN_TTL_SECONDS = 3600

export function issueTurnCredentials({
  secret,
  deviceId,
  stunUrls = [],
  turnUrls = [],
  ttlSeconds = DEFAULT_TURN_TTL_SECONDS,
  nowUnixSec = Math.floor(Date.now() / 1000),
} = {}) {
  const sec = String(secret || '')
  const dev = String(deviceId || '').trim().replace(/:/g, '_')
  if (!sec || !dev) {
    throw new Error('TURN secret 与 deviceId 不能为空')
  }
  const ttl = Math.max(MIN_TURN_TTL_SECONDS, Math.min(MAX_TURN_TTL_SECONDS, Number(ttlSeconds) || DEFAULT_TURN_TTL_SECONDS))
  const expiresAt = Math.floor(nowUnixSec) + ttl
  const username = `${expiresAt}:${dev}`
  const credential = createHmac('sha1', sec).update(username, 'utf8').digest('base64')
  const iceServers = []
  const stuns = stunUrls.map((s) => String(s).trim()).filter(Boolean)
  const turns = turnUrls.map((s) => String(s).trim()).filter(Boolean)
  if (stuns.length > 0) iceServers.push({ urls: stuns })
  if (turns.length > 0) iceServers.push({ urls: turns, username, credential })
  return {
    ok: true,
    username,
    credential,
    ttlSeconds: ttl,
    expiresAt,
    iceServers,
  }
}

export function verifyTurnCredential(secret, username, credential) {
  if (!secret || !username || !credential) return false
  const expected = createHmac('sha1', String(secret)).update(String(username), 'utf8').digest('base64')
  const a = Buffer.from(expected, 'utf8')
  const b = Buffer.from(String(credential), 'utf8')
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

export function validateSignalEnvelope(raw) {
  if (!raw || typeof raw !== 'object') return { ok: false, error: 'invalid_signal_payload' }
  const type = String(raw.type || '').trim()
  const connectionId = String(raw.connectionId || '').trim()
  const targetDeviceId = String(raw.targetDeviceId || '').trim()
  if (!SIGNAL_TYPES.has(type)) return { ok: false, error: 'unsupported_signal_type' }
  if (!connectionId || connectionId.length > 128) return { ok: false, error: 'invalid_connection_id' }
  if (!targetDeviceId || targetDeviceId.length > 128) return { ok: false, error: 'invalid_target_device_id' }
  const sdp = raw.sdp !== undefined ? String(raw.sdp) : undefined
  if (sdp !== undefined && sdp.length > 64 * 1024) return { ok: false, error: 'sdp_too_large' }
  return {
    ok: true,
    signal: {
      type,
      connectionId,
      targetDeviceId,
      ...(sdp !== undefined ? { sdp } : {}),
      ...(raw.candidate !== undefined ? { candidate: raw.candidate } : {}),
      ...(raw.transport !== undefined ? { transport: String(raw.transport) } : {}),
      ts: Date.now(),
    },
  }
}
