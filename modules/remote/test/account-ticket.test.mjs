/**
 * 回归：账号免密绑定（App「已登录账号」直连设备，客户端不持有任何共享密钥）。
 *
 * 历史故障：Android 客户端按 auth=account + 一次性票据调用 /__dsh/bind，
 * 而宿主机插件只实现 psk / password 两种认证 → 一律落进 psk 分支变成 bad_proof
 * （401 22 字节），表现成「账号登录成功却永远连不上，还提示密钥轮换/密钥错误」。
 *
 * 断言与网关 hub-accounts.issueAccountTicket 的签名方式保持一致：
 *   key      = HMAC-SHA256(accountTicketSecret, "dsh-account-ticket-v1")
 *   payload  = "email|hostId|expMs|nonce" → base64url
 *   sig      = HMAC-SHA256(key, payloadB64) → base64url
 *   ticket   = payloadB64.sig
 *   bindKey  = SHA256(ticket ASCII)，证明上下文 "dsh-remote/v2/bind-account"
 */
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createHash, createHmac, createPublicKey, diffieHellman, randomBytes } from 'node:crypto'
import { join } from 'node:path'

import { DEFAULTS } from '../src/config.mjs'
import { KeyRing, keyRingPath } from '../src/keys.mjs'
import { SessionStore } from '../src/sessions.mjs'
import { Upstream } from '../src/upstream.mjs'
import { createEdge } from '../src/proxy.mjs'
import { b64u, unb64u } from '../src/util.mjs'
import { clientKeyPair, startFakeUpstream, tempHome } from './helpers.mjs'

const noopLogger = { info() {}, warn() {}, error() {} }
const TICKET_SECRET = randomBytes(32).toString('hex')
const EMAIL = 'user@example.test'

let fake
let home
let edge
let sessions
let upstream
let base
let tunnelId

function issueTicket({ hostId, ttlMs = 600_000, secret = TICKET_SECRET }) {
  const key = createHmac('sha256', secret).update('dsh-account-ticket-v1').digest()
  const exp = Date.now() + ttlMs
  const nonce = randomBytes(12).toString('base64url')
  const payloadB64 = Buffer.from(`${EMAIL}|${hostId}|${exp}|${nonce}`, 'utf8').toString('base64url')
  const sig = createHmac('sha256', key).update(payloadB64).digest('base64url')
  return `${payloadB64}.${sig}`
}

async function bindWithTicket(ticket, { claimedTunnelId = null } = {}) {
  const challenge = await (await fetch(`${base}/__dsh/handshake`)).json()
  const kp = clientKeyPair()
  const serverPub = createPublicKey({ key: unb64u(challenge.spk), format: 'der', type: 'spki' })
  diffieHellman({ privateKey: kp.privateKey, publicKey: serverPub }) // 与真实客户端一致：先算 ECDH
  const tunnel = claimedTunnelId ?? challenge.tunnelId
  const bindKey = createHash('sha256').update(ticket, 'utf8').digest()
  const proof = createHmac('sha256', bindKey)
    .update('dsh-remote/v2/bind-account')
    .update('\0')
    .update(tunnel)
    .update('\0')
    .update(challenge.kid)
    .update('\0')
    .update(challenge.spk)
    .update('\0')
    .update(kp.spki)
    .update('\0')
    .update(unb64u(challenge.nonce))
    .digest()
  const response = await fetch(`${base}/__dsh/bind`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: base },
    body: JSON.stringify({
      v: 2,
      auth: 'account',
      ticket,
      kid: challenge.kid,
      cpk: kp.spki,
      nonce: challenge.nonce,
      tunnelId: tunnel,
      proof: b64u(proof),
    }),
  })
  const body = await response.json().catch(() => ({}))
  return { status: response.status, body, challenge }
}

before(async () => {
  fake = await startFakeUpstream()
  home = tempHome()
  const config = {
    ...structuredClone(DEFAULTS),
    home: home.dir,
    stateDir: join(home.dir, 'state'),
    logs: { ...DEFAULTS.logs, dir: join(home.dir, 'logs') },
    listen: { host: '127.0.0.1', port: 0 },
    public: { ...DEFAULTS.public, mode: 'none' },
    upstream: {
      ...DEFAULTS.upstream,
      mode: 'fixed',
      port: fake.port,
      launchToken: fake.token,
      discoverIntervalMs: 60_000,
    },
    e2e: { ...DEFAULTS.e2e, accountTicketSecret: TICKET_SECRET },
  }
  const keys = new KeyRing({ statePath: keyRingPath(config.stateDir), logger: noopLogger })
  sessions = new SessionStore({ logger: noopLogger })
  upstream = new Upstream({ config, logger: noopLogger })
  await upstream.start()
  await upstream.waitReady({ timeoutMs: 5000 })
  edge = createEdge({ config, keys, sessions, upstream, logger: noopLogger })
  const address = await edge.listen()
  base = `http://127.0.0.1:${String(address.port)}`
  tunnelId = keys.tunnelId
})

after(async () => {
  await edge.close()
  sessions.close()
  upstream.stop()
  await fake.close()
  home.cleanup()
})

test('配置票据密钥后，握手公布 account 认证能力', async () => {
  const challenge = await (await fetch(`${base}/__dsh/handshake`)).json()
  assert.equal(Array.isArray(challenge.authModes), true)
  assert.equal(challenge.authModes.includes('account'), true)
})

test('账号票据可直接绑定：不再落进 psk 分支变成 bad_proof', async () => {
  const ticket = issueTicket({ hostId: tunnelId })
  const { status, body } = await bindWithTicket(ticket)
  assert.equal(status, 200, `bind 应成功，实际 ${status} ${JSON.stringify(body)}`)
  assert.equal(typeof body.sid, 'string')
  assert.equal(body.sid.length > 0, true)
})

test('伪造或过期票据被拒为 invalid_account_ticket', async () => {
  const forged = await bindWithTicket(issueTicket({ hostId: tunnelId, secret: 'not-the-gateway-secret' }))
  assert.equal(forged.status, 401)
  assert.equal(forged.body.error, 'invalid_account_ticket')

  const expired = await bindWithTicket(issueTicket({ hostId: tunnelId, ttlMs: -60_000 }))
  assert.equal(expired.status, 401)
  assert.equal(expired.body.error, 'invalid_account_ticket')
})

test('票据绑定其他设备时被拒为 account_ticket_host_mismatch', async () => {
  const ticket = issueTicket({ hostId: '1206047395/remote9' })
  const { status, body } = await bindWithTicket(ticket)
  assert.equal(status, 403)
  assert.equal(body.error, 'account_ticket_host_mismatch')
})
