import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { join } from 'node:path'
import { DEFAULTS } from '../src/config.mjs'
import { KeyRing, keyRingPath } from '../src/keys.mjs'
import { SessionStore } from '../src/sessions.mjs'
import { Upstream } from '../src/upstream.mjs'
import { createEdge } from '../src/proxy.mjs'
import { FRAME_CONTROL, FRAME_DATA, FrameDecoder, openFrame, sealFrame } from '../src/crypto.mjs'
import { connectWebSocket } from '../src/ws.mjs'
import { b64u, unb64u } from '../src/util.mjs'
import { E2EClient, startFakeUpstream, tempHome } from './helpers.mjs'

const noopLogger = { info() {}, warn() {}, error() {} }

let fake
let home
let keys
let sessions
let upstream
let edge
let base
let psk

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
    proxy: { ...DEFAULTS.proxy, appBridge: true },
    upstream: {
      ...DEFAULTS.upstream,
      mode: 'fixed',
      port: fake.port,
      launchToken: fake.token,
      discoverIntervalMs: 60_000,
    },
  }
  keys = new KeyRing({ statePath: keyRingPath(config.stateDir), logger: noopLogger })
  sessions = new SessionStore({ logger: noopLogger })
  upstream = new Upstream({ config, logger: noopLogger })
  await upstream.start()
  await upstream.waitReady({ timeoutMs: 5000 })
  edge = createEdge({ config, keys, sessions, upstream, logger: noopLogger })
  const address = await edge.listen()
  base = `http://127.0.0.1:${String(address.port)}`
  psk = keys.activePsk().psk
})

after(async () => {
  await edge.close()
  sessions.close()
  upstream.stop()
  await fake.close()
  home.cleanup()
})

test('health 端点公开可用', async () => {
  const response = await fetch(`${base}/__dsh/health`)
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.equal(body.ok, true)
  assert.equal(body.e2e, true)
  assert.equal(body.upstream, true)
})

test('未认证访问返回 200 解锁页并引用 shim（内置浏览器不会把表单当错误页）', async () => {
  const response = await fetch(`${base}/`, { headers: { accept: 'text/html' } })
  assert.equal(response.status, 200)
  const html = await response.text()
  assert.equal(html.includes('/__dsh/shim.js'), true)
  assert.equal(html.includes('#k='), true)
})

test('API 未认证请求返回 JSON 401', async () => {
  const response = await fetch(`${base}/api/echo`, { headers: { accept: 'application/json' } })
  assert.equal(response.status, 401)
  const body = await response.json()
  assert.equal(body.error, 'unauthorized')
})

test('错误 PSK 无法绑定', async () => {
  const client = new E2EClient({ base, psk: b64u(Buffer.alloc(32, 1)) })
  await assert.rejects(client.bind(), (error) => error.status === 401)
})

test('握手挑战一次性消费，重放绑定失败', async () => {
  const challengeResponse = await fetch(`${base}/__dsh/handshake`)
  const challenge = await challengeResponse.json()
  assert.equal(challenge.v, 1)
  const replay = await fetch(`${base}/__dsh/bind`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: base },
    body: JSON.stringify({ v: 1, kid: challenge.kid, cpk: 'AAAA', nonce: challenge.nonce, proof: 'AAAA' }),
  })
  assert.equal(replay.status, 401)
  const second = await fetch(`${base}/__dsh/bind`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: base },
    body: JSON.stringify({ v: 1, kid: challenge.kid, cpk: 'AAAA', nonce: challenge.nonce, proof: 'AAAA' }),
  })
  assert.equal(second.status, 401)
})

test('加密 GET：路径、方法、cookie 注入与 header 清洗均正确', async () => {
  const client = new E2EClient({ base, psk })
  await client.bind()
  const result = await client.request({ method: 'GET', path: '/api/echo?x=1', headers: { 'x-test': 'a' } })
  assert.equal(result.status, 200)
  const payload = JSON.parse(result.body.toString('utf8'))
  assert.equal(payload.method, 'GET')
  assert.equal(payload.url, '/api/echo?x=1')
  assert.match(payload.cookie, /^dsh-auth-test=ok-\d+$/u)
  assert.equal(payload.origin.startsWith('http://127.0.0.1:'), true)
  assert.equal(result.headers['x-fake-host'].startsWith('127.0.0.1:'), true)
  assert.equal(result.headers['set-cookie'], undefined)
})

test('加密 POST：请求体送达并保持 content-type', async () => {
  const client = new E2EClient({ base, psk })
  await client.bind()
  const body = JSON.stringify({ hello: '世界' })
  const result = await client.request({
    method: 'POST',
    path: '/api/echo',
    headers: { 'content-type': 'application/json' },
    body,
  })
  assert.equal(result.status, 200)
  const payload = JSON.parse(result.body.toString('utf8'))
  assert.equal(payload.body, body)
})

test('加密 SSE：分块响应完整解密', async () => {
  const client = new E2EClient({ base, psk })
  await client.bind()
  const result = await client.request({ method: 'GET', path: '/sse' })
  assert.equal(result.status, 200)
  assert.equal(result.headers['content-type'], 'text/event-stream')
  const text = result.body.toString('utf8')
  assert.equal(text.includes('data: one'), true)
  assert.equal(text.includes('data: two'), true)
  assert.equal(text.includes('data: three'), true)
})

test('帧重放被拒绝', async () => {
  const client = new E2EClient({ base, psk })
  await client.bind()
  const frame = client.frame(FRAME_DATA, Buffer.from(JSON.stringify(client.envelope({ path: '/api/echo' }))))
  const first = await client.post(frame)
  assert.equal(first.status, 200)
  await client.readResponse(first)
  const second = await client.post(frame)
  assert.equal(second.status, 400)
  const body = await second.json()
  assert.equal(body.error, 'no_data_frame')
})

test('会话 cookie 可访问静态页且注入 shim', async () => {
  const client = new E2EClient({ base, psk })
  await client.bind()
  const response = await fetch(`${base}/`, { headers: { cookie: client.cookie, accept: 'text/html' } })
  assert.equal(response.status, 200)
  const html = await response.text()
  assert.equal(html.includes('fake dsh'), true)
  assert.equal(html.includes('/__dsh/shim.js'), true)
  assert.equal(html.indexOf('/__dsh/shim.js') < html.indexOf('<body>'), true)
})

test('静态资源未认证只返回解锁页（不泄露上游页面）', async () => {
  const response = await fetch(`${base}/`, { headers: { accept: 'text/html' } })
  assert.equal(response.status, 200)
  const html = await response.text()
  assert.equal(html.includes('fake dsh'), false)
})

test('加密 WebSocket 桥：握手、目标路径、双向帧', async () => {
  const client = new E2EClient({ base, psk })
  await client.bind()
  const wsUrl = `${base.replace('http://', 'ws://')}/__dsh/ws`
  const socket = await connectWebSocket(wsUrl, {
    headers: { cookie: client.cookie, origin: base },
  })
  const received = []
  socket.on('message', (payload, isText) => {
    if (isText) return
    const frames = decoder.push(payload)
    for (const frame of frames) {
      const opened = openFrame({
        key: client.keys.s2c,
        sid: unb64u(client.sid),
        frame,
        aadExtra: Buffer.from('s2c'),
      })
      received.push(opened)
    }
  })
  const decoder = new FrameDecoder()

  const init = client.wsMessage(FRAME_CONTROL, Buffer.from(JSON.stringify({ t: 'init', p: '/ws' })))
  socket.sendBinary(init)
  await new Promise((resolve) => setTimeout(resolve, 150))

  const payload = Buffer.concat([Buffer.from([0x1]), Buffer.from('ping')])
  socket.sendBinary(client.wsMessage(FRAME_DATA, payload))
  await new Promise((resolve) => setTimeout(resolve, 250))

  const dataFrames = received.filter((item) => item.type === FRAME_DATA)
  assert.equal(dataFrames.length >= 1, true)
  const echo = dataFrames[0].plaintext
  assert.equal(echo[0], 0x1)
  assert.equal(echo.subarray(1).toString('utf8'), 'echo:ping')
  socket.close(1000, 'done')
})

test('PSK 轮换后旧会话收到 renew 元数据', async () => {
  const client = new E2EClient({ base, psk })
  await client.bind()
  const first = await client.request({ path: '/api/echo' })
  assert.equal(first.status, 200)
  const session = sessions.get(client.sid)
  assert.ok(session)
  const next = keys.rotatePsk(Date.now(), { force: true })
  sessions.setRenewal(session, next)
  const second = await client.request({ path: '/api/echo' })
  assert.equal(second.status, 200)
  assert.ok(second.meta.renew)
  assert.equal(second.meta.renew.kid, next.kid)
  assert.equal(second.meta.renew.psk, next.psk)
})

test('legacy 明文通道默认关闭', async () => {
  const token = keys.issueLegacyToken()
  const response = await fetch(`${base}/?token=${token}`, { redirect: 'manual' })
  assert.equal(response.status, 401)
})

test('跨站 Origin 被拒绝', async () => {
  const client = new E2EClient({ base, psk })
  await client.bind()
  const frame = client.frame(FRAME_DATA, Buffer.from(JSON.stringify(client.envelope({ path: '/api/echo' }))))
  const length = Buffer.alloc(4)
  length.writeUInt32BE(frame.length)
  const response = await fetch(`${base}/__dsh/e2e`, {
    method: 'POST',
    headers: {
      'content-type': 'application/octet-stream',
      origin: 'https://evil.example',
      cookie: client.cookie,
    },
    body: Buffer.concat([length, frame]),
  })
  assert.equal(response.status, 403)
})

test('上游 401 触发 cookie 自动重取', async () => {
  const before = upstream.info.bootstraps
  await upstream.onUnauthorized()
  assert.equal(upstream.info.bootstraps > before, true)
  const client = new E2EClient({ base, psk })
  await client.bind()
  const result = await client.request({ path: '/api/echo' })
  assert.equal(result.status, 200)
})

test('App 直连通道：?token= 兑换 dsh-auth cookie 并拿到索引页', async () => {
  const token = keys.appToken()
  const response = await fetch(`${base}/?token=${token}`, { redirect: 'manual' })
  assert.equal(response.status, 303)
  const setCookie = response.headers.get('set-cookie') ?? ''
  assert.equal(setCookie.startsWith('dsh-auth-relay='), true)
  const cookie = setCookie.split(';')[0]
  const index = await fetch(`${base}/`, { headers: { cookie, accept: 'text/html' } })
  assert.equal(index.status, 200)
  const html = await index.text()
  assert.equal(html.includes('fake dsh'), true)
  assert.equal(html.includes('/__dsh/shim.js'), false, 'plain/appBridge HTML must not inject E2E shim.js')
})

test('App 直连通道：cookie 可升级 /api/remote.mux 并收发帧', async () => {
  const token = keys.appToken()
  const exchange = await fetch(`${base}/?token=${token}`, { redirect: 'manual' })
  const cookie = (exchange.headers.get('set-cookie') ?? '').split(';')[0]
  const socket = await connectWebSocket(`${base.replace('http://', 'ws://')}/api/remote.mux`, {
    headers: { cookie, origin: base },
  })
  const messages = []
  socket.on('message', (payload, isText) => messages.push({ text: payload.toString('utf8'), isText }))
  socket.sendText('hello-app')
  await new Promise((resolve) => setTimeout(resolve, 250))
  assert.equal(messages.length >= 1, true)
  assert.equal(messages[0].text, 'echo:hello-app')
  socket.close(1000, 'done')
})

test('加密链接的 PSK 被当成 token 时给出明确原因', async () => {
  const response = await fetch(`${base}/?token=${keys.activePsk().psk}`, { redirect: 'manual' })
  assert.equal(response.status, 401)
  const body = await response.json()
  assert.equal(body.error, 'e2e_link_requires_browser')
})

test('App 直连 token 无效时 401', async () => {
  const response = await fetch(`${base}/?token=not-a-token`, { redirect: 'manual' })
  assert.equal(response.status, 401)
  const body = await response.json()
  assert.equal(body.error, 'bad_token')
})

test('App 令牌轮换后 revokePlainSessions 立即吊销既有 App cookie 与 WS 连接', async () => {
  const oldToken = keys.appToken()
  const exchange = await fetch(`${base}/?token=${oldToken}`, { redirect: 'manual' })
  assert.equal(exchange.status, 303)
  const cookie = (exchange.headers.get('set-cookie') ?? '').split(';')[0]
  const ws = await connectWebSocket(`${base.replace('http://', 'ws://')}/api/remote.mux`, {
    headers: { cookie, origin: base },
  })
  let wsClosed = false
  ws.on('close', () => { wsClosed = true })

  try {
    keys.rotateAppToken()
    const revoked = edge.revokePlainSessions('app')
    assert.equal(revoked >= 1, true)
    await new Promise((resolve) => setTimeout(resolve, 100))
    assert.equal(wsClosed, true, 'existing app WS connection must be closed on token rotation')

    const afterHttp = await fetch(`${base}/api/echo`, { headers: { cookie } })
    assert.equal(afterHttp.status, 401, 'old app cookie must be rejected immediately after revocation')

    const oldTokenRetry = await fetch(`${base}/?token=${oldToken}`, { redirect: 'manual' })
    assert.equal(oldTokenRetry.status, 401, 'old app token must be rejected immediately')
  } finally {
    try { ws.close(1000, 'cleanup') } catch {}
  }
})

test('/gw/* 路由：直通本机 BotScreen 网关（HTTP 预览/健康 + WS 双向 DSH1 流），同时拦截管理接口', async () => {
  const http = await import('node:http')
  const { acceptUpgrade } = await import('../src/ws.mjs')
  const { createEdge } = await import('../src/proxy.mjs')

  const seenHeaders = []
  const fakeGateway = http.createServer((req, res) => {
    seenHeaders.push({ url: req.url, host: req.headers.host, adminToken: req.headers['x-admin-token'], cookie: req.headers.cookie })
    if (req.url === '/healthz') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ ok: true, service: 'fake-botscreen' }))
      return
    }
    res.writeHead(404)
    res.end('not found')
  })
  fakeGateway.on('upgrade', (req, socket, head) => {
    seenHeaders.push({
      url: req.url,
      ws: true,
      adminToken: req.headers['x-admin-token'],
      cookie: req.headers.cookie,
      wsExtensions: req.headers['sec-websocket-extensions'],
    })
    const client = acceptUpgrade(req, socket, head)
    if (!client) return
    client.sendText(JSON.stringify({ type: 'meta', w: 1280, h: 720 }))
    client.sendBinary(Buffer.from('DSH1fake-frame'))
    client.on('message', (payload, isText) => {
      if (isText) client.sendText(`ack:${payload.toString('utf8')}`)
    })
  })
  await new Promise((resolve) => fakeGateway.listen(0, '127.0.0.1', resolve))
  const gwPort = fakeGateway.address().port

  const gwConfig = {
    ...structuredClone(DEFAULTS),
    home: home.dir,
    stateDir: join(home.dir, 'state'),
    logs: { ...DEFAULTS.logs, dir: join(home.dir, 'logs') },
    listen: { host: '127.0.0.1', port: 0 },
    public: { ...DEFAULTS.public, mode: 'none' },
    proxy: { ...DEFAULTS.proxy, appBridge: true },
    gateway: { host: '127.0.0.1', port: gwPort, adminToken: 'gw-secret-42' },
  }
  const gwEdge = createEdge({ config: gwConfig, keys, sessions, upstream, logger: noopLogger })
  const addr = await gwEdge.listen()
  const gwBase = `http://127.0.0.1:${addr.port}`

  try {
    const appTok = keys.appToken()
    const ex = await fetch(`${gwBase}/?token=${appTok}`, { redirect: 'manual' })
    assert.equal(ex.status, 303)
    const cookie = (ex.headers.get('set-cookie') ?? '').split(';')[0]

    // 1. 允许的 HTTP 路径直通 BotScreen，且不泄露 DSH cookie、自动附带 x-admin-token
    const healthRes = await fetch(`${gwBase}/gw/healthz`, { headers: { cookie } })
    assert.equal(healthRes.status, 200)
    const healthJson = await healthRes.json()
    assert.equal(healthJson.service, 'fake-botscreen')
    assert.equal(seenHeaders[0].adminToken, 'gw-secret-42')
    assert.equal(seenHeaders[0].cookie, undefined)

    // 2. 禁止的管理路径（brake / stop）返回 403
    const forbiddenRes = await fetch(`${gwBase}/gw/api/screens/bot_01/stop`, { method: 'POST', headers: { cookie } })
    assert.equal(forbiddenRes.status, 403)

    // 3. /gw/ws/screens/<bot>/stream?bin=1&fmt=webp 双向 WS 透传（public-bot 虚拟屏核心链路）
    //    即使客户端携带 Sec-WebSocket-Extensions: permessage-deflate，中继也必须剥离，防止上游发 RSV1=1 触发 1011
    const ws = await connectWebSocket(`${gwBase.replace('http://', 'ws://')}/gw/ws/screens/bot_01/stream?bin=1&fmt=webp`, {
      headers: { cookie, 'Sec-WebSocket-Extensions': 'permessage-deflate' },
    })
    const received = []
    ws.on('message', (payload, isText) => received.push({ text: payload.toString('utf8'), isText }))
    await new Promise((resolve) => setTimeout(resolve, 150))
    ws.sendText('{"kind":"move","rx":0.5,"ry":0.5}')
    await new Promise((resolve) => setTimeout(resolve, 150))
    ws.close(1000, 'done')

    assert.equal(received.some((m) => m.isText && m.text.includes('"type":"meta"')), true)
    assert.equal(received.some((m) => !m.isText && m.text === 'DSH1fake-frame'), true)
    assert.equal(received.some((m) => m.isText && m.text.includes('ack:{"kind":"move"')), true)
    const wsSeen = seenHeaders.find((h) => h.ws)
    assert.equal(wsSeen?.wsExtensions, undefined, 'relay must strip sec-websocket-extensions before upstream handshake')
  } finally {
    await gwEdge.close()
    await new Promise((resolve) => fakeGateway.close(resolve))
  }
})
