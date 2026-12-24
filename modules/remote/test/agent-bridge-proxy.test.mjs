/**
 * 回归：dsh-bot 远程模块边缘代理挂载 agent-bridge.mjs。
 *
 * 验证：
 *   1. 默认开启 agentBridge（/__dsh/health 返回 agentBridge: true），明文 /__agent/* 被严格模式拦截；
 *   2. 即使本机 DSH 上游不可用，账号票据 E2EE 绑定仍成功，且 /__agent/capabilities、
 *      /__agent/antigravity/rpc/*、/__agent/fs/* 与 /__agent/antigravity/stream WS 端到端贯通。
 */
import assert from 'node:assert/strict'
import http from 'node:http'
import { test } from 'node:test'
import { createHash, createHmac, createPublicKey, diffieHellman, randomBytes } from 'node:crypto'
import { join } from 'node:path'

import { DEFAULTS } from '../src/config.mjs'
import { KeyRing, keyRingPath } from '../src/keys.mjs'
import { SessionStore } from '../src/sessions.mjs'
import { createEdge } from '../src/proxy.mjs'
import { createAgentBridge } from '../src/agent-bridge.mjs'
import {
  FRAME_CLOSE,
  FRAME_CONTROL,
  FRAME_DATA,
  FrameDecoder,
  deriveKeys,
  encodeLengthPrefixed,
  frameAadExtra,
  openFrame,
  sealFrame,
} from '../src/crypto.mjs'
import { connectWebSocket } from '../src/ws.mjs'
import { b64u, unb64u } from '../src/util.mjs'
import { clientKeyPair, tempHome } from './helpers.mjs'

const noopLogger = { info() {}, warn() {}, error() {} }

function encodeConnectFrame(obj, flags = 0) {
  const body = Buffer.from(JSON.stringify(obj), 'utf8')
  const out = Buffer.alloc(5 + body.length)
  out[0] = flags
  out.writeUInt32BE(body.length, 1)
  body.copy(out, 5)
  return out
}

test('dsh-remote proxy mounts /__agent/* over E2EE even when DSH upstream is down', async () => {
  const home = tempHome()
  const ticketSecret = randomBytes(32).toString('hex')
  const expectedCsrf = 'dsh-proxy-local-csrf'
  let seenCsrf = ''

  const mockLs = http.createServer((req, res) => {
    seenCsrf = String(req.headers['x-codeium-csrf-token'] || '')
    if (req.url === '/exa.language_server_pb.LanguageServerService/StartCascade') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ cascadeId: 'cas-dsh-1' }))
      return
    }
    if (req.url === '/exa.language_server_pb.LanguageServerService/StreamAgentStateUpdates') {
      res.writeHead(200, { 'content-type': 'application/connect+json' })
      res.write(encodeConnectFrame({ update: { conversationId: 'cas-dsh-1' } }, 0))
      res.end(encodeConnectFrame({}, 0x02))
      return
    }
    res.writeHead(404)
    res.end('{}')
  })
  await new Promise((r) => mockLs.listen(0, '127.0.0.1', r))
  const lsPort = mockLs.address().port

  const config = structuredClone(DEFAULTS)
  config.home = home.dir
  config.stateDir = join(home.dir, 'state')
  config.listen = { host: '127.0.0.1', port: 0 }
  config.e2e.enabled = true
  config.e2e.strict = true
  config.e2e.accountTicketSecret = ticketSecret

  const keys = new KeyRing({ statePath: keyRingPath(config.stateDir), logger: noopLogger })
  const sessions = new SessionStore({ logger: noopLogger })
  // 模拟 DSH 本机未启动
  const deadUpstream = {
    ready: false,
    info: { host: '127.0.0.1', port: 1 },
    async ensure() { throw new Error('DSH not running') },
    async onUnauthorized() {},
  }
  const bridge = createAgentBridge({
    homeDir: home.dir,
    dshAvailable: () => false,
    discoverAntigravityOverride: async () => ({
      pid: process.pid,
      httpPort: lsPort,
      csrfToken: expectedCsrf,
      lsVersion: '2.1.0',
      transportMode: 'DESKTOP_HUB',
    }),
    codexStatusOverride: async () => ({ available: true, transportMode: 'DESKTOP_SHARED_PROXY', daemonReused: true }),
    logger: noopLogger,
  })

  const edge = createEdge({
    config,
    keys,
    sessions,
    upstream: deadUpstream,
    logger: noopLogger,
    shimSource: '/* test */',
    agentBridge: bridge,
  })

  const addr = await edge.listen()
  const base = `http://127.0.0.1:${addr.port}`

  try {
    // 1. Health advertises agentBridge: true, plaintext /__agent/* is blocked
    const health = await (await fetch(`${base}/__dsh/health`)).json()
    assert.equal(health.agentBridge, true)
    const plainRes = await fetch(`${base}/__agent/capabilities`)
    assert.equal(plainRes.status, 403)

    // 2. Account ticket bind succeeds even though deadUpstream throws
    const challenge = await (await fetch(`${base}/__dsh/handshake`)).json()
    const ticketKey = createHmac('sha256', ticketSecret).update('dsh-account-ticket-v1').digest()
    const payloadB64 = Buffer.from(`dev@example.test|${challenge.tunnelId}|${Date.now() + 60_000}|n1`, 'utf8').toString('base64url')
    const ticket = `${payloadB64}.${createHmac('sha256', ticketKey).update(payloadB64).digest('base64url')}`
    const kp = clientKeyPair()
    const shared = diffieHellman({
      privateKey: kp.privateKey,
      publicKey: createPublicKey({ key: unb64u(challenge.spk), format: 'der', type: 'spki' }),
    })
    const bindKey = createHash('sha256').update(ticket, 'utf8').digest()
    const proof = createHmac('sha256', bindKey)
      .update('dsh-remote/v2/bind-account').update('\0')
      .update(challenge.tunnelId).update('\0')
      .update(challenge.kid).update('\0')
      .update(challenge.spk).update('\0')
      .update(kp.spki).update('\0')
      .update(unb64u(challenge.nonce))
      .digest()

    const bindRes = await fetch(`${base}/__dsh/bind`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base },
      body: JSON.stringify({
        v: 2,
        auth: 'account',
        ticket,
        kid: challenge.kid,
        cpk: kp.spki,
        nonce: challenge.nonce,
        tunnelId: challenge.tunnelId,
        proof: b64u(proof),
      }),
    })
    assert.equal(bindRes.status, 200)
    const bindData = await bindRes.json()
    const sidBytes = unb64u(bindData.sid)
    const derived = deriveKeys({
      secret: shared,
      salt: unb64u(challenge.nonce),
      kid: challenge.kid,
      spk: challenge.spk,
      cpk: kp.spki,
      sessionId: sidBytes,
      tunnelId: challenge.tunnelId,
    })
    const c2sAad = frameAadExtra('c2s', challenge.tunnelId)
    const s2cAad = frameAadExtra('s2c', challenge.tunnelId)
    let c2sSeq = 0

    const e2eCall = async (method, p, bodyObj = null) => {
      const env = { v: 1, m: method, p, h: { 'content-type': 'application/json' }, ...(bodyObj ? { b: b64u(Buffer.from(JSON.stringify(bodyObj))) } : {}) }
      const frame = sealFrame({ key: derived.c2s, sid: sidBytes, seq: c2sSeq++, type: FRAME_DATA, plaintext: Buffer.from(JSON.stringify(env)), aadExtra: c2sAad })
      const resp = await fetch(`${base}/__dsh/e2e`, {
        method: 'POST',
        headers: { 'content-type': 'application/octet-stream', 'x-dsh-e2e-sid': bindData.sid, origin: base },
        body: encodeLengthPrefixed(frame),
      })
      assert.equal(resp.status, 200)
      const dec = new FrameDecoder()
      let meta = null
      const chunks = []
      for (const f of dec.push(Buffer.from(await resp.arrayBuffer()))) {
        const opened = openFrame({ key: derived.s2c, sid: sidBytes, frame: f, aadExtra: s2cAad })
        if (opened.type === FRAME_CONTROL) meta = JSON.parse(opened.plaintext.toString('utf8'))
        else if (opened.type === FRAME_DATA) chunks.push(opened.plaintext)
        else if (opened.type === FRAME_CLOSE) break
      }
      return { status: meta?.s, body: Buffer.concat(chunks).toString('utf8') }
    }

    // 3. Capabilities + Antigravity RPC through dsh-remote proxy
    const capRes = await e2eCall('GET', '/__agent/capabilities')
    assert.equal(capRes.status, 200)
    const cap = JSON.parse(capRes.body)
    assert.equal(cap.antigravity.available, true)
    assert.equal(cap.dshAvailable, false)

    const rpcRes = await e2eCall('POST', '/__agent/antigravity/rpc/exa.language_server_pb.LanguageServerService/StartCascade', { source: 'CORTEX_TRAJECTORY_SOURCE_INTERACTIVE_CASCADE' })
    assert.equal(rpcRes.status, 200)
    assert.equal(seenCsrf, expectedCsrf)
    assert.equal(JSON.parse(rpcRes.body).cascadeId, 'cas-dsh-1')

    // 4. Antigravity stream over /__dsh/ws
    const ws = await connectWebSocket(`ws://127.0.0.1:${addr.port}/__dsh/ws?sid=${bindData.sid}`, { headers: { Origin: base } })
    ws.on('error', () => {})
    const events = []
    const done = new Promise((resolve) => {
      const dec = new FrameDecoder()
      ws.on('message', (payload) => {
        for (const f of dec.push(payload)) {
          const opened = openFrame({ key: derived.s2c, sid: sidBytes, frame: f, aadExtra: s2cAad })
          if (opened.type === FRAME_DATA) {
            const msg = JSON.parse(opened.plaintext.subarray(1).toString('utf8'))
            events.push(msg)
            if (msg.kind === 'end') resolve()
          }
        }
      })
    })
    ws.sendBinary(encodeLengthPrefixed(sealFrame({
      key: derived.c2s,
      sid: sidBytes,
      seq: c2sSeq++,
      type: FRAME_CONTROL,
      plaintext: Buffer.from(JSON.stringify({ t: 'init', p: '/__agent/antigravity/stream?cascadeId=cas-dsh-1' })),
      aadExtra: c2sAad,
    })))
    await done
    assert.equal(events[0].kind, 'agent_state')
    assert.equal(events[0].frame.update.conversationId, 'cas-dsh-1')
    ws.close()
  } finally {
    sessions.close()
    await edge.close()
    mockLs.closeAllConnections?.()
    await new Promise((r) => mockLs.close(r))
    home.cleanup()
  }
})
