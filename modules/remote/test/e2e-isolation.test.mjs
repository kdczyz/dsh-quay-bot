import assert from 'node:assert/strict'
import { test } from 'node:test'
import { diffieHellman } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { join } from 'node:path'
import { DEFAULTS } from '../src/config.mjs'
import {
  FRAME_CLOSE,
  FRAME_CONTROL,
  FRAME_DATA,
  FrameDecoder,
  bindProof,
  deriveKeys,
  derivePasswordKey,
  encodeLengthPrefixed,
  frameAadExtra,
  generateRelayIdentity,
  importPublicDer,
  openFrame,
  sealFrame,
  sharedSecret,
  verifyBindProof,
} from '../src/crypto.mjs'
import { KeyRing, keyRingPath } from '../src/keys.mjs'
import { ConnectPassword } from '../src/password.mjs'
import { SessionStore } from '../src/sessions.mjs'
import { Upstream } from '../src/upstream.mjs'
import { createEdge } from '../src/proxy.mjs'
import { DshHub } from '../src/gateway-worker.js'
import { connectWebSocket } from '../src/ws.mjs'
import { b64u, unb64u, writeJsonAtomic } from '../src/util.mjs'
import { clientKeyPair, startFakeUpstream, tempHome } from './helpers.mjs'

const noopLogger = { info() {}, warn() {}, error() {} }

async function createIsolatedRelay({ fake, hostId, strict = false, password = null }) {
  const home = tempHome()
  const stateDir = join(home.dir, 'state')
  if (hostId) {
    writeJsonAtomic(join(stateDir, 'gateway-identity.json'), {
      hostId,
      secret: 'test-secret-0123456789abcdef',
      gatewayUrl: 'https://mibaot.us.ci',
    })
  }
  const config = {
    ...structuredClone(DEFAULTS),
    home: home.dir,
    stateDir,
    logs: { ...DEFAULTS.logs, dir: join(home.dir, 'logs') },
    listen: { host: '127.0.0.1', port: 0 },
    public: { ...DEFAULTS.public, mode: 'none' },
    e2e: { ...DEFAULTS.e2e, enabled: true, strict },
    proxy: { ...DEFAULTS.proxy, appBridge: true, connectPassword: password },
    upstream: {
      ...DEFAULTS.upstream,
      mode: 'fixed',
      port: fake.port,
      launchToken: fake.token,
      discoverIntervalMs: 60_000,
    },
  }
  const keys = new KeyRing({ statePath: keyRingPath(stateDir), logger: noopLogger })
  const sessions = new SessionStore({ logger: noopLogger })
  const upstream = new Upstream({ config, logger: noopLogger })
  await upstream.start()
  await upstream.waitReady({ timeoutMs: 5000 })
  const connectPassword = new ConnectPassword({ stateDir, configPassword: password, logger: noopLogger })
  const edge = createEdge({ config, keys, sessions, upstream, logger: noopLogger, connectPassword })
  const address = await edge.listen()
  const base = `http://127.0.0.1:${String(address.port)}`
  return {
    home,
    config,
    keys,
    sessions,
    upstream,
    connectPassword,
    edge,
    base,
    async close() {
      await edge.close()
      sessions.close()
      upstream.stop()
      home.cleanup()
    },
  }
}

async function bindV2({ base, psk = null, password = null, overrideTunnelId = null }) {
  const hsRes = await fetch(`${base}/__dsh/handshake`)
  assert.equal(hsRes.status, 200)
  const challenge = await hsRes.json()
  assert.equal(challenge.protoMax, 2)
  assert.ok(typeof challenge.tunnelId === 'string' && challenge.tunnelId.length >= 8)

  const tunnelId = overrideTunnelId ?? challenge.tunnelId
  const kp = clientKeyPair()
  const auth = password ? 'password' : 'psk'
  const keyMat = password ? derivePasswordKey(password, tunnelId, challenge.pwKdf?.iterations ?? 100_000) : psk
  const proof = bindProof(keyMat, {
    kid: challenge.kid,
    spk: challenge.spk,
    cpk: kp.spki,
    nonce: challenge.nonce,
    tunnelId,
    auth,
  })
  const bindRes = await fetch(`${base}/__dsh/bind`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: base },
    body: JSON.stringify({
      v: 2,
      auth,
      tunnelId,
      kid: challenge.kid,
      cpk: kp.spki,
      nonce: challenge.nonce,
      proof: b64u(proof),
    }),
  })
  const body = await bindRes.json()
  if (bindRes.status !== 200) {
    const err = new Error(`bind failed: ${bindRes.status} ${JSON.stringify(body)}`)
    err.status = bindRes.status
    err.body = body
    throw err
  }
  const secret = diffieHellman({ privateKey: kp.privateKey, publicKey: importPublicDer(challenge.spk) })
  const sidBuf = unb64u(body.sid)
  const keys = deriveKeys({
    secret,
    salt: unb64u(challenge.nonce),
    kid: challenge.kid,
    spk: challenge.spk,
    cpk: kp.spki,
    sessionId: sidBuf,
    tunnelId: body.tunnelId,
  })
  return {
    challenge,
    sid: body.sid,
    sidBuf,
    tunnelId: body.tunnelId,
    keys,
    seq: 0,
    async request({ method = 'GET', path = '/api/echo', headers = {}, reqBody = null, useCookie = false }) {
      const envelope = {
        v: 1,
        m: method,
        p: path,
        h: headers,
        b: reqBody ? b64u(Buffer.from(reqBody)) : null,
      }
      const frame = sealFrame({
        key: keys.c2s,
        sid: sidBuf,
        seq: this.seq++,
        type: FRAME_DATA,
        plaintext: Buffer.from(JSON.stringify(envelope)),
        aadExtra: frameAadExtra('c2s', this.tunnelId),
      })
      const reqHeaders = {
        'content-type': 'application/octet-stream',
        origin: base,
      }
      if (useCookie) reqHeaders.cookie = `dshr_sid=${this.sid}`
      else reqHeaders['x-dsh-e2e-sid'] = this.sid

      const res = await fetch(`${base}/__dsh/e2e`, {
        method: 'POST',
        headers: reqHeaders,
        body: encodeLengthPrefixed(frame),
      })
      if (res.status !== 200) {
        return { httpStatus: res.status, error: await res.json().catch(() => null) }
      }
      const raw = Buffer.from(await res.arrayBuffer())
      const dec = new FrameDecoder()
      const frames = dec.push(raw)
      const s2cAad = frameAadExtra('s2c', this.tunnelId)
      let meta = null
      const chunks = []
      for (const f of frames) {
        const opened = openFrame({ key: keys.s2c, sid: sidBuf, frame: f, aadExtra: s2cAad })
        if (opened.type === FRAME_CONTROL) meta = JSON.parse(opened.plaintext.toString('utf8'))
        else if (opened.type === FRAME_DATA) chunks.push(opened.plaintext)
        else if (opened.type === FRAME_CLOSE) break
      }
      return { httpStatus: 200, status: meta.s, headers: meta.h, body: Buffer.concat(chunks) }
    },
  }
}

test('E2EE v2 密码学每隧道域分离：不同 tunnelId 密钥、口令派生与帧 AAD 严格隔离', () => {
  const id = generateRelayIdentity()
  const kp = clientKeyPair()
  const secret = sharedSecret(id.privateJwk, kp.spki)
  const salt = Buffer.alloc(16, 0x42)
  const sid = Buffer.alloc(16, 0x11)

  const keysA = deriveKeys({ secret, salt, kid: id.kid, spk: id.spki, cpk: kp.spki, sessionId: sid, tunnelId: 'h1111111111111111' })
  const keysB = deriveKeys({ secret, salt, kid: id.kid, spk: id.spki, cpk: kp.spki, sessionId: sid, tunnelId: 'h2222222222222222' })
  assert.notDeepEqual(keysA.c2s, keysB.c2s)
  assert.notDeepEqual(keysA.s2c, keysB.s2c)

  // 相同密码在不同隧道下派生出完全不同密钥
  const pwKeyA = derivePasswordKey('shared-secret-pw', 'h1111111111111111')
  const pwKeyB = derivePasswordKey('shared-secret-pw', 'h2222222222222222')
  assert.notDeepEqual(pwKeyA, pwKeyB)

  // 隧道 A 的绑定证明不能在隧道 B 上通过验证
  const nonce = b64u(salt)
  const proofA = bindProof(pwKeyA, { kid: id.kid, spk: id.spki, cpk: kp.spki, nonce, tunnelId: 'h1111111111111111', auth: 'password' })
  assert.equal(verifyBindProof(pwKeyA, { kid: id.kid, spk: id.spki, cpk: kp.spki, nonce, tunnelId: 'h1111111111111111', auth: 'password', proof: proofA }), true)
  assert.equal(verifyBindProof(pwKeyA, { kid: id.kid, spk: id.spki, cpk: kp.spki, nonce, tunnelId: 'h2222222222222222', auth: 'password', proof: proofA }), false)
  assert.equal(verifyBindProof(pwKeyB, { kid: id.kid, spk: id.spki, cpk: kp.spki, nonce, tunnelId: 'h2222222222222222', auth: 'password', proof: proofA }), false)

  // 隧道 A 的密文帧即使使用相同对称密钥也无法在隧道 B 的 AAD 下解密
  const frameA = sealFrame({
    key: keysA.c2s,
    sid,
    seq: 1,
    type: FRAME_DATA,
    plaintext: Buffer.from('tunnel-a-secret-payload'),
    aadExtra: frameAadExtra('c2s', 'h1111111111111111'),
  })
  const okA = openFrame({ key: keysA.c2s, sid, frame: frameA, aadExtra: frameAadExtra('c2s', 'h1111111111111111') })
  assert.equal(okA.plaintext.toString('utf8'), 'tunnel-a-secret-payload')
  assert.throws(() => openFrame({ key: keysA.c2s, sid, frame: frameA, aadExtra: frameAadExtra('c2s', 'h2222222222222222') }))
})

test('双网关实例隧道数据强隔离：相同密码的两个网关会话与密文绝不互通', async () => {
  const fake = await startFakeUpstream()
  const gwA = await createIsolatedRelay({ fake, hostId: 'haaaaaaaaaaaaaaaa', password: 'same-password-999' })
  const gwB = await createIsolatedRelay({ fake, hostId: 'hbbbbbbbbbbbbbbbb', password: 'same-password-999' })
  try {
    const clientA = await bindV2({ base: gwA.base, password: 'same-password-999' })
    const clientB = await bindV2({ base: gwB.base, password: 'same-password-999' })
    assert.equal(clientA.tunnelId, 'haaaaaaaaaaaaaaaa')
    assert.equal(clientB.tunnelId, 'hbbbbbbbbbbbbbbbb')

    // 各自正常通信（通过 X-DSH-E2E-Sid 无 Cookie 模式）
    const resA = await clientA.request({ path: '/api/echo?gw=A' })
    assert.equal(resA.status, 200)
    assert.equal(JSON.parse(resA.body.toString('utf8')).url, '/api/echo?gw=A')

    const resB = await clientB.request({ path: '/api/echo?gw=B' })
    assert.equal(resB.status, 200)
    assert.equal(JSON.parse(resB.body.toString('utf8')).url, '/api/echo?gw=B')

    // 把网关 A 的密文帧发往网关 B（即使换用网关 B 的合法 sid），必然解密失败 400
    const frameFromA = sealFrame({
      key: clientA.keys.c2s,
      sid: clientB.sidBuf,
      seq: 99,
      type: FRAME_DATA,
      plaintext: Buffer.from(JSON.stringify({ v: 1, m: 'GET', p: '/api/echo', h: {}, b: null })),
      aadExtra: frameAadExtra('c2s', clientA.tunnelId),
    })
    const crossRes = await fetch(`${gwB.base}/__dsh/e2e`, {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream', 'x-dsh-e2e-sid': clientB.sid, origin: gwB.base },
      body: encodeLengthPrefixed(frameFromA),
    })
    assert.equal(crossRes.status, 400)
    assert.equal((await crossRes.json()).error, 'decrypt_failed')

    // 用网关 A 的 tunnelId 尝试绑定网关 B → 403 tunnel_mismatch
    await assert.rejects(
      () => bindV2({ base: gwB.base, password: 'same-password-999', overrideTunnelId: 'haaaaaaaaaaaaaaaa' }),
      (err) => err.status === 403 && err.body?.error === 'tunnel_mismatch',
    )

    // 错误密码 → 401 bad_connect_password
    await assert.rejects(
      () => bindV2({ base: gwA.base, password: 'wrong-password' }),
      (err) => err.status === 401 && err.body?.error === 'bad_connect_password',
    )
  } finally {
    await gwA.close()
    await gwB.close()
    await fake.close()
  }
})

test('严格零知识模式：本机 relay 拦截全部明文通道，同时放行 v2 E2EE HTTP 与 WS（含 X-DSH-E2E-Sid）', async () => {
  const fake = await startFakeUpstream()
  const gw = await createIsolatedRelay({ fake, hostId: 'hcccccccccccccccc', strict: true, password: 'zk-strict-password' })
  try {
    // 1) health 暴露 strict 与 tunnelId
    const health = await (await fetch(`${gw.base}/__dsh/health`)).json()
    assert.equal(health.e2e, true)
    assert.equal(health.e2eStrict, true)
    assert.equal(health.tunnelId, 'hcccccccccccccccc')

    // 2) 明文 /__dsh/connect、?token=、/api/*、/gw/* 一律 403 e2e_strict_required
    const plainConnect = await fetch(`${gw.base}/__dsh/connect`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password: 'zk-strict-password' }),
    })
    assert.equal(plainConnect.status, 403)
    assert.equal((await plainConnect.json()).error, 'e2e_strict_required')

    const appToken = gw.keys.appToken()
    const plainToken = await fetch(`${gw.base}/?token=${appToken}`, { redirect: 'manual' })
    assert.equal(plainToken.status, 403)
    assert.equal((await plainToken.json()).error, 'e2e_strict_required')

    const plainApi = await fetch(`${gw.base}/api/echo`)
    assert.equal(plainApi.status, 403)
    assert.equal((await plainApi.json()).error, 'e2e_strict_required')

    const plainGw = await fetch(`${gw.base}/gw/healthz`)
    assert.equal(plainGw.status, 403)
    assert.equal((await plainGw.json()).error, 'e2e_strict_required')

    // 3) 明文 WS 升级被拒绝
    await assert.rejects(
      () => connectWebSocket(`${gw.base.replace('http:', 'ws:')}/api/remote.mux`),
      (err) => /\b403\b/.test(String(err?.message ?? err)),
    )

    // 4) v1 不带 tunnelId 的 bind 在严格模式下被拒绝
    const hs = await (await fetch(`${gw.base}/__dsh/handshake`)).json()
    const kp = clientKeyPair()
    const v1Proof = bindProof(gw.keys.activePsk().psk, { kid: hs.kid, spk: hs.spk, cpk: kp.spki, nonce: hs.nonce })
    const v1Bind = await fetch(`${gw.base}/__dsh/bind`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: gw.base },
      body: JSON.stringify({ v: 1, kid: hs.kid, cpk: kp.spki, nonce: hs.nonce, proof: b64u(v1Proof) }),
    })
    assert.equal(v1Bind.status, 403)
    assert.equal((await v1Bind.json()).error, 'e2e_v2_required')

    // 5) v2 零知识口令 E2EE 绑定 + 加密 HTTP + 加密 WS 全链路畅通
    const client = await bindV2({ base: gw.base, password: 'zk-strict-password' })
    const res = await client.request({ method: 'POST', path: '/api/echo', headers: { 'content-type': 'application/json' }, reqBody: '{"msg":"secret"}' })
    assert.equal(res.status, 200)
    assert.equal(JSON.parse(res.body.toString('utf8')).body, '{"msg":"secret"}')

    // 即使携带有效 E2E session cookie，直接明文请求 /api/echo 仍会被严格模式拦截
    const directWithCookie = await fetch(`${gw.base}/api/echo`, { headers: { cookie: `dshr_sid=${client.sid}` } })
    assert.equal(directWithCookie.status, 403)
    assert.equal((await directWithCookie.json()).error, 'e2e_strict_required')

    // 6) v2 加密 WebSocket（使用 X-DSH-E2E-Sid 头连接 /__dsh/ws）
    const ws = await connectWebSocket(`${gw.base.replace('http:', 'ws:')}/__dsh/ws`, {
      headers: { 'X-DSH-E2E-Sid': client.sid, Origin: gw.base },
    })
    const dec = new FrameDecoder()
    const received = new Promise((resolve, reject) => {
      ws.on('message', (payload) => {
        try {
          for (const frame of dec.push(payload)) {
            const opened = openFrame({
              key: client.keys.s2c,
              sid: client.sidBuf,
              frame,
              aadExtra: frameAadExtra('s2c', client.tunnelId),
            })
            if (opened.type === FRAME_DATA && opened.plaintext[0] === 0x1) {
              resolve(opened.plaintext.subarray(1).toString('utf8'))
            }
          }
        } catch (err) {
          reject(err)
        }
      })
      ws.on('error', reject)
    })
    const initFrame = sealFrame({
      key: client.keys.c2s,
      sid: client.sidBuf,
      seq: client.seq++,
      type: FRAME_CONTROL,
      plaintext: Buffer.from(JSON.stringify({ t: 'init', p: '/ws/echo', h: {} })),
      aadExtra: frameAadExtra('c2s', client.tunnelId),
    })
    ws.sendBinary(encodeLengthPrefixed(initFrame))
    const dataFrame = sealFrame({
      key: client.keys.c2s,
      sid: client.sidBuf,
      seq: client.seq++,
      type: FRAME_DATA,
      plaintext: Buffer.concat([Buffer.from([0x1]), Buffer.from('hello-e2e-v2-ws')]),
      aadExtra: frameAadExtra('c2s', client.tunnelId),
    })
    ws.sendBinary(encodeLengthPrefixed(dataFrame))
    const echoed = await received
    assert.equal(echoed, 'echo:hello-e2e-v2-ws')
    ws.close(1000, 'done')

    // 7) 吊销密码模式 E2E 会话后立即失效
    const revoked = gw.edge.revokeE2eSessions({ authMode: 'password' })
    assert.equal(revoked, 1)
    const afterRevoke = await client.request({ path: '/api/echo' })
    assert.equal(afterRevoke.httpStatus, 401)
  } finally {
    await gw.close()
    await fake.close()
  }
})

test('中心 Cloudflare Worker DO 边缘严格零知识模式：拦截明文业务路径并校验 hostId 隔离', async () => {
  const sentToAgent = []
  let attachment = { role: 'agent', hostId: 'hdddddddddddddddd', protoVer: 2, e2eMode: 'strict' }
  const fakeAgentWs = {
    deserializeAttachment: () => attachment,
    serializeAttachment: (next) => { attachment = next },
    send: (msg) => sentToAgent.push(msg),
    close: () => {},
  }
  const fakeState = {
    storage: new Map(),
    getWebSockets: (tag) => (tag === 'agent' ? [fakeAgentWs] : []),
  }
  const hub = new DshHub(fakeState)

  const makeReq = (path, extraHeaders = {}) => new Request(`https://hdddddddddddddddd.mibaot.us.ci${path}`, {
    headers: {
      'x-dsh-internal-host-id': 'hdddddddddddddddd',
      'x-dsh-internal-strip-prefix': '0',
      'x-dsh-internal-set-cookie': '0',
      ...extraHeaders,
    },
  })

  // 严格模式下边缘直接拦截明文业务路径（甚至不发给 agent！）
  for (const blockedPath of ['/__dsh/connect', '/?token=abc', '/api/remote.mux', '/botmode/api/state', '/gw/healthz']) {
    const res = await hub.fetch(makeReq(blockedPath))
    assert.equal(res.status, 403, `expected 403 for ${blockedPath}`)
    assert.equal((await res.json()).error, 'e2e_strict_required')
  }
  // 严格模式下非 /__dsh/ws 的 WS 升级在边缘直接拦截
  const blockedWs = await hub.fetch(makeReq('/api/remote.mux', { upgrade: 'websocket' }))
  assert.equal(blockedWs.status, 403)
  assert.equal((await blockedWs.json()).error, 'e2e_strict_required')
  assert.equal(sentToAgent.length, 0)

  // 跨主机路由防御：x-dsh-internal-host-id 与 agent attachment.hostId 不一致时直接 403
  const crossHostReq = new Request('https://heeeeeeeeeeeeeeee.mibaot.us.ci/__dsh/health', {
    headers: { 'x-dsh-internal-host-id': 'heeeeeeeeeeeeeeee' },
  })
  const crossRes = await hub.fetch(crossHostReq)
  assert.equal(crossRes.status, 403)
  assert.equal((await crossRes.json()).error, 'host_isolation_mismatch')

  // agent 动态推送关闭严格模式策略
  await hub.webSocketMessage(fakeAgentWs, JSON.stringify({ type: 'agent-policy', e2eStrict: false }))
  assert.equal(attachment.e2eMode, 'optional')
})

test('E2EE 内层先压缩后加密：HTTP 120KB JSON 与 WS 20KB 文本在密文层前极速 gzip 压缩 >90%', async () => {
  const fake = await startFakeUpstream()
  const gw = await createIsolatedRelay({ fake, hostId: 'h1234567890abcdef', strict: true, password: 'compress-pw' })
  try {
    const client = await bindV2({ base: gw.base, password: 'compress-pw' })

    // 1) HTTP 内层压缩：请求 /api/echo 回显 120KB JSON（envelope 带 z: 'gzip'）
    const bigPayload = JSON.stringify({ items: Array.from({ length: 1500 }, (_, i) => ({ id: i, text: '国内跨境隧道加速测试数据'.repeat(3) })) })
    assert.ok(Buffer.byteLength(bigPayload) > 100_000)
    const envelope = { v: 1, m: 'POST', p: '/api/echo', h: { 'content-type': 'application/json' }, b: b64u(Buffer.from(bigPayload)), z: 'gzip' }
    const reqFrame = sealFrame({
      key: client.keys.c2s,
      sid: client.sidBuf,
      seq: client.seq++,
      type: FRAME_DATA,
      plaintext: Buffer.from(JSON.stringify(envelope)),
      aadExtra: frameAadExtra('c2s', client.tunnelId),
    })
    const res = await fetch(`${gw.base}/__dsh/e2e`, {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream', 'x-dsh-e2e-sid': client.sid, origin: gw.base },
      body: encodeLengthPrefixed(reqFrame),
    })
    assert.equal(res.status, 200)
    const wireRaw = Buffer.from(await res.arrayBuffer())
    // 120KB JSON 经过先 gzip 再 AES-GCM 加密后，整个密文传输体积应远小于 10KB（压缩率 > 92%）
    assert.ok(wireRaw.length < 10_000, `expected compressed ciphertext <10KB, got ${wireRaw.length}`)

    const dec = new FrameDecoder()
    const frames = dec.push(wireRaw)
    const s2cAad = frameAadExtra('s2c', client.tunnelId)
    let meta = null
    const gzChunks = []
    for (const f of frames) {
      const opened = openFrame({ key: client.keys.s2c, sid: client.sidBuf, frame: f, aadExtra: s2cAad })
      if (opened.type === FRAME_CONTROL) meta = JSON.parse(opened.plaintext.toString('utf8'))
      else if (opened.type === FRAME_DATA) gzChunks.push(opened.plaintext)
      else if (opened.type === FRAME_CLOSE) break
    }
    assert.equal(meta.s, 200)
    assert.equal(meta.z, 'gzip')
    const restored = gunzipSync(Buffer.concat(gzChunks)).toString('utf8')
    assert.equal(JSON.parse(restored).body, bigPayload)

    // 2) WS 内层压缩：init 带 z: 'gzip'，20KB 大文本 echo 走 0x11 压缩密文帧
    const ws = await connectWebSocket(`${gw.base.replace('http:', 'ws:')}/__dsh/ws`, {
      headers: { 'X-DSH-E2E-Sid': client.sid, Origin: gw.base },
    })
    const bigWsText = '会话历史消息 snapshot '.repeat(1200)
    const wsDec = new FrameDecoder()
    const gotCompressed = new Promise((resolve, reject) => {
      ws.on('message', (payload) => {
        try {
          for (const frame of wsDec.push(payload)) {
            const opened = openFrame({ key: client.keys.s2c, sid: client.sidBuf, frame, aadExtra: s2cAad })
            if (opened.type === FRAME_DATA) {
              const rawOp = opened.plaintext[0]
              const body = opened.plaintext.subarray(1)
              resolve({ rawOp, wireLen: body.length, text: (rawOp & 0x10) ? gunzipSync(body).toString('utf8') : body.toString('utf8') })
            }
          }
        } catch (e) { reject(e) }
      })
      ws.on('error', reject)
    })
    ws.sendBinary(encodeLengthPrefixed(sealFrame({
      key: client.keys.c2s,
      sid: client.sidBuf,
      seq: client.seq++,
      type: FRAME_CONTROL,
      plaintext: Buffer.from(JSON.stringify({ t: 'init', p: '/ws/echo', h: {}, z: 'gzip' })),
      aadExtra: frameAadExtra('c2s', client.tunnelId),
    })))
    ws.sendBinary(encodeLengthPrefixed(sealFrame({
      key: client.keys.c2s,
      sid: client.sidBuf,
      seq: client.seq++,
      type: FRAME_DATA,
      plaintext: Buffer.concat([Buffer.from([0x01]), Buffer.from(bigWsText)]),
      aadExtra: frameAadExtra('c2s', client.tunnelId),
    })))
    const wsRes = await gotCompressed
    assert.equal(wsRes.rawOp, 0x11, 'large WS text frame should be flagged as gzip (0x11)')
    assert.ok(wsRes.wireLen < 1024, `expected compressed WS frame <1KB, got ${wsRes.wireLen}`)
    assert.equal(wsRes.text, `echo:${bigWsText}`)
    ws.close(1000, 'done')
  } finally {
    await gw.close()
    await fake.close()
  }
})

test('中心 Cloudflare Worker DO 双泳道分离：实时控制走 rt 快车道，大载荷走 bulk 数据车道并支持热备回退', async () => {
  const rtSent = []
  const bulkSent = []
  const rtSock = {
    deserializeAttachment: () => ({ role: 'agent', hostId: 'h5555555555555555', lane: 'rt', protoVer: 2, e2eMode: 'optional' }),
    serializeAttachment: () => {},
    send: (msg) => rtSent.push(msg),
    close: () => {},
  }
  const bulkSock = {
    deserializeAttachment: () => ({ role: 'agent', hostId: 'h5555555555555555', lane: 'bulk', protoVer: 2, e2eMode: 'optional' }),
    serializeAttachment: () => {},
    send: (msg) => bulkSent.push(msg),
    close: () => {},
  }
  let bulkAlive = true
  const fakeState = {
    storage: new Map(),
    getWebSockets: (tag) => {
      if (tag === 'agent:rt') return [rtSock]
      if (tag === 'agent:bulk') return bulkAlive ? [bulkSock] : []
      if (tag === 'agent:default') return []
      if (tag === 'agent') return bulkAlive ? [rtSock, bulkSock] : [rtSock]
      return []
    },
  }
  const hub = new DshHub(fakeState)
  const mk = (path) => new Request(`https://h5555555555555555.mibaot.us.ci${path}`, {
    headers: { 'x-dsh-internal-host-id': 'h5555555555555555' },
  })

  // 1) 控制面 /__dsh/handshake 走 rt 快车道
  const p1 = hub.fetch(mk('/__dsh/handshake'))
  await new Promise((r) => setTimeout(r, 10))
  assert.equal(rtSent.length, 1, 'handshake must route to rt lane')
  assert.equal(bulkSent.length, 0)

  // 2) 数据面 /__dsh/e2e 走 bulk 数据车道（与 rt 完全隔离）
  const p2 = hub.fetch(new Request('https://h5555555555555555.mibaot.us.ci/__dsh/e2e', {
    method: 'POST',
    headers: { 'x-dsh-internal-host-id': 'h5555555555555555' },
    body: new Uint8Array([1, 2, 3, 4]),
  }))
  await new Promise((r) => setTimeout(r, 10))
  assert.equal(bulkSent.length, 1, 'e2e bulk request must route to bulk lane')
  assert.equal(rtSent.length, 1)

  // 3) bulk 泳道断开时，/__dsh/e2e 自动无缝回退到 rt 泳道热备
  bulkAlive = false
  const p3 = hub.fetch(new Request('https://h5555555555555555.mibaot.us.ci/__dsh/e2e', {
    method: 'POST',
    headers: { 'x-dsh-internal-host-id': 'h5555555555555555' },
    body: new Uint8Array([5, 6, 7, 8]),
  }))
  await new Promise((r) => setTimeout(r, 10))
  assert.equal(rtSent.length, 2, 'when bulk lane is offline, traffic must fail over to rt lane')

  // 清理 pending timers
  await hub.webSocketClose(rtSock, 1000, 'cleanup')
  await hub.webSocketClose(bulkSock, 1000, 'cleanup')
  await Promise.all([p1, p2, p3])
})
