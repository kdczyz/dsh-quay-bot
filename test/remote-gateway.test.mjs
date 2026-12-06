import assert from 'node:assert/strict'
import http from 'node:http'
import { test } from 'node:test'
import { mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DEFAULT_GATEWAY_URL, RemoteGateway, buildHostPublicUrl, normalizeGatewayUrl } from '../modules/remote/host.js'
import { createGatewayAgent } from '../modules/remote/src/gateway-agent.mjs'
import { resolveInboundHost } from '../modules/remote/src/gateway-worker.js'
import { acceptUpgrade } from '../modules/remote/src/ws.mjs'

function tempHome() {
  const dir = mkdtempSync(join(tmpdir(), 'botmode-gw-'))
  mkdirSync(join(dir, 'state'), { recursive: true })
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) }
}

const noopLogger = { info() {}, warn() {}, error() {}, log() {} }

test('resolveInboundHost：路径/Query/Header/Cookie 精准路由且绝不跨主机 fallback', () => {
  const mkReq = (url, headers = {}) => ({
    url,
    headers: new Headers(headers),
  })

  // 1) 路径第一段命中
  const r1 = resolveInboundHost(mkReq('https://dsh-gateway.example.workers.dev/h1234567890abcdef/__dsh/health'), new URL('https://dsh-gateway.example.workers.dev/h1234567890abcdef/__dsh/health'))
  assert.deepEqual(r1, { hostId: 'h1234567890abcdef', stripHostPrefix: true, setHostCookie: true })

  // 2) 保留段 /api/remote.mux 无 Cookie 绝不 fallback
  const r2 = resolveInboundHost(mkReq('https://dsh-gateway.example.workers.dev/api/remote.mux'), new URL('https://dsh-gateway.example.workers.dev/api/remote.mux'))
  assert.equal(r2, null)

  // 3) 保留段带 dsh-auth-gw-host Cookie 精准回源
  const r3 = resolveInboundHost(
    mkReq('https://dsh-gateway.example.workers.dev/api/remote.mux', { cookie: 'dsh-auth-relay=abc; dsh-auth-gw-host=h1234567890abcdef' }),
    new URL('https://dsh-gateway.example.workers.dev/api/remote.mux'),
  )
  assert.deepEqual(r3, { hostId: 'h1234567890abcdef', stripHostPrefix: false, setHostCookie: false })

  // 4) 自定义泛域名子域路由
  const r4 = resolveInboundHost(
    mkReq('https://h1234567890abcdef.gw.example.com/api/status'),
    new URL('https://h1234567890abcdef.gw.example.com/api/status'),
  )
  assert.deepEqual(r4, { hostId: 'h1234567890abcdef', stripHostPrefix: false, setHostCookie: false })
})

test('normalizeGatewayUrl 与 RemoteGateway 身份生成、自定义中转地址、重置主机 ID', async () => {
  assert.equal(normalizeGatewayUrl(''), DEFAULT_GATEWAY_URL)
  assert.equal(normalizeGatewayUrl('https://gw.example.com/some/path'), 'https://gw.example.com')
  assert.throws(() => normalizeGatewayUrl('ftp://bad.example.com'))
  assert.equal(buildHostPublicUrl('https://mibaot.us.ci', 'h0123456789abcdef'), 'https://h0123456789abcdef.mibaot.us.ci')
  assert.equal(buildHostPublicUrl('https://dsh-gateway.foo.workers.dev', 'h0123456789abcdef'), 'https://dsh-gateway.foo.workers.dev/h0123456789abcdef')
  assert.equal(buildHostPublicUrl('http://127.0.0.1:8787', 'h0123456789abcdef'), 'http://127.0.0.1:8787/h0123456789abcdef')

  const home = tempHome()
  try {
    const gw = new RemoteGateway({ home: home.dir, bin: '/nonexistent/dsh-remote.mjs', logger: noopLogger, useSystemd: false })
    const id1 = await gw.ensureGatewayIdentity()
    assert.match(id1.hostId, /^h[0-9a-f]{16}$/)
    assert.equal(id1.secret.length >= 24, true)
    assert.equal(id1.gatewayUrl, DEFAULT_GATEWAY_URL)

    // 幂等复用
    const id2 = await gw.ensureGatewayIdentity()
    assert.equal(id2.hostId, id1.hostId)
    assert.equal(id2.secret, id1.secret)

    // 自定义中转地址
    const setRes = await gw.gatewaySetUrl({ gatewayUrl: 'https://custom-relay.example.com/' })
    assert.equal(setRes.ok, true)
    assert.equal(setRes.gatewayUrl, 'https://custom-relay.example.com')

    // 重置专属地址生成全新 hostId + secret
    const resetRes = await gw.gatewayReset()
    assert.equal(resetRes.ok, true)
    assert.notEqual(resetRes.hostId, id1.hostId)
    const saved = JSON.parse(readFileSync(join(home.dir, 'state', 'gateway-identity.json'), 'utf8'))
    assert.equal(saved.hostId, resetRes.hostId)
    assert.notEqual(saved.secret, id1.secret)

    // 双模式隔离校验：gateway-config.json 切为 quick 时 status.mode 为 quick 且不暴露 worker 地址
    const { writeFileSync } = await import('node:fs')
    writeFileSync(join(home.dir, 'state', 'gateway-config.json'), JSON.stringify({ mode: 'quick', gatewayUrl: DEFAULT_GATEWAY_URL }))
    const quickStatus = await gw.status({ qr: false })
    assert.equal(quickStatus.mode, 'quick')
    assert.equal(quickStatus.gateway, null)

    // 切回 worker 模式时 status.mode 恢复为 worker 并携带 gateway 信息
    writeFileSync(join(home.dir, 'state', 'gateway-config.json'), JSON.stringify({ mode: 'worker', gatewayUrl: DEFAULT_GATEWAY_URL }))
    const workerStatus = await gw.status({ qr: false })
    assert.equal(workerStatus.mode, 'worker')
    assert.equal(workerStatus.gateway?.hostId, resetRes.hostId)

    // 长期模式下即使尚未生成 gateway-identity 且残留旧 quick runtime.json，也绝不泄露 trycloudflare.com 链接
    rmSync(join(home.dir, 'state', 'gateway-identity.json'), { force: true })
    writeFileSync(join(home.dir, 'state', 'runtime.json'), JSON.stringify({
      pid: process.pid,
      listen: { host: '127.0.0.1', port: 49999 },
      publicUrl: 'https://stale-quick.trycloudflare.com',
      link: 'https://stale-quick.trycloudflare.com/#k=TEST_KEY_1234567890123456',
      appLink: 'https://stale-quick.trycloudflare.com/?token=stale',
      connectLink: 'https://stale-quick.trycloudflare.com/__dsh/connect?password=123',
      connectEnabled: true,
      tunnel: { mode: 'quick', state: 'running', url: 'https://stale-quick.trycloudflare.com' },
    }))
    const cleanWorkerStatus = await gw.status({ qr: false })
    assert.equal(cleanWorkerStatus.mode, 'worker')
    assert.equal(cleanWorkerStatus.publicUrl, null)
    assert.equal(cleanWorkerStatus.connectLink, null)
    assert.equal(cleanWorkerStatus.link, null)
  } finally {
    home.cleanup()
  }
})

test('createGatewayAgent：验证 X-Agent-Secret 鉴权、多值 Set-Cookie、大响应分块流式与 WS 首帧排队+二进制无损', async () => {
  // 1) 启动一个本地上游 HTTP + WS 服务（模拟 127.0.0.1:44691 relay）
  const localServer = http.createServer((req, res) => {
    if (req.url === '/multi-cookie') {
      res.setHeader('set-cookie', [
        'dsh-auth-relay=tok123; Path=/; HttpOnly',
        'dshr_sid=; Path=/; Max-Age=0',
      ])
      res.writeHead(200, { 'content-type': 'application/json', 'x-seen-cookie': req.headers.cookie || '' })
      res.end(JSON.stringify({ ok: true }))
      return
    }
    if (req.url === '/large') {
      const payload = Buffer.alloc(600 * 1024, 0x61) // 600KB > 384KB 触发分块流式
      res.writeHead(200, { 'content-type': 'text/javascript' })
      res.end(payload)
      return
    }
    res.writeHead(404)
    res.end('not found')
  })

  localServer.on('upgrade', (req, socket, head) => {
    // 故意延迟 80ms 再完成本地握手，专门验证 agent 首帧排队绝不丢帧！
    setTimeout(() => {
      const ws = acceptUpgrade(req, socket, head)
      if (!ws) return
      ws.on('message', (payload, isText) => {
        if (isText) ws.sendText(`echo-text:${payload.toString('utf8')}`)
        else ws.sendBinary(Buffer.concat([Buffer.from([0xaa, 0xbb]), payload]))
      })
    }, 80)
  })
  await new Promise((r) => localServer.listen(0, '127.0.0.1', r))
  const localPort = localServer.address().port

  // 2) 启动一个本地模拟中心 Worker（验证 secret、接收回包与 WS 帧）
  const expectedSecret = 'test-secret-0123456789abcdef'
  let seenSecret = null
  let agentConn = null
  const received = []
  const mockWorker = http.createServer()
  mockWorker.on('upgrade', (req, socket, head) => {
    seenSecret = req.headers['x-agent-secret']
    agentConn = acceptUpgrade(req, socket, head)
    agentConn.on('message', (payload, isText) => {
      if (isText) {
        const text = payload.toString('utf8')
        if (text === 'ping') { agentConn.sendText('pong'); return }
        received.push(JSON.parse(text))
      }
    })
  })
  await new Promise((r) => mockWorker.listen(0, '127.0.0.1', r))
  const workerPort = mockWorker.address().port

  const agent = createGatewayAgent({
    gatewayUrl: `http://127.0.0.1:${workerPort}`,
    hostId: 'h0123456789abcdef',
    secret: expectedSecret,
    localPort,
    logger: noopLogger,
  })

  try {
    agent.start()
    for (let i = 0; i < 40 && !agentConn; i += 1) await new Promise((r) => setTimeout(r, 50))
    assert.equal(Boolean(agentConn), true, 'agent must connect to mock worker')
    assert.equal(seenSecret, expectedSecret, 'agent must authenticate via X-Agent-Secret header')

    // A) 多条 Set-Cookie 保持数组 + 剔除路由 cookie dsh-auth-gw-host
    agentConn.sendText(JSON.stringify({
      type: 'req',
      id: 'req-cookie',
      method: 'GET',
      path: '/multi-cookie',
      headers: { cookie: 'dsh-auth-relay=real; dsh-auth-gw-host=h0123456789abcdef' },
    }))
    let cookieRes = null
    for (let i = 0; i < 40; i += 1) {
      cookieRes = received.find((m) => m.id === 'req-cookie')
      if (cookieRes) break
      await new Promise((r) => setTimeout(r, 30))
    }
    assert.equal(cookieRes.type, 'res')
    assert.equal(Array.isArray(cookieRes.headers['set-cookie']), true)
    assert.equal(cookieRes.headers['set-cookie'].length, 2)
    assert.equal(cookieRes.headers['x-seen-cookie'], 'dsh-auth-relay=real')

    // B) 600KB 大响应自动走 res-start / res-chunk / res-end 流式分块
    agentConn.sendText(JSON.stringify({ type: 'req', id: 'req-large', method: 'GET', path: '/large', headers: {} }))
    let largeEnd = null
    for (let i = 0; i < 60; i += 1) {
      largeEnd = received.find((m) => m.id === 'req-large' && m.type === 'res-end')
      if (largeEnd) break
      await new Promise((r) => setTimeout(r, 30))
    }
    assert.equal(Boolean(largeEnd), true, 'large response must finish with res-end')
    const chunks = received.filter((m) => m.id === 'req-large' && m.type === 'res-chunk')
    assert.equal(chunks.length >= 2, true, '600KB response should be split into multiple chunks')
    const reassembled = Buffer.concat(chunks.map((c) => Buffer.from(c.dataB64, 'base64')))
    assert.equal(reassembled.length, 600 * 1024)

    // C) WS 握手竞态（发 ws-open 后 0ms 立刻发文本首帧 + 二进制帧），即使上游延迟 80ms 仍零丢帧！
    agentConn.sendText(JSON.stringify({ type: 'ws-open', id: 'ws-1', path: '/ws', headers: {} }))
    agentConn.sendText(JSON.stringify({ type: 'ws-frame', id: 'ws-1', bin: false, data: 'hello-first-frame' }))
    agentConn.sendText(JSON.stringify({ type: 'ws-frame', id: 'ws-1', bin: true, data: Buffer.from([1, 2, 3, 4]).toString('base64') }))

    let wsReplies = []
    for (let i = 0; i < 40; i += 1) {
      wsReplies = received.filter((m) => m.id === 'ws-1' && m.type === 'ws-frame')
      if (wsReplies.length >= 2) break
      await new Promise((r) => setTimeout(r, 30))
    }
    assert.equal(wsReplies.length, 2, 'both queued text and binary frames must arrive')
    assert.equal(wsReplies[0].bin, false)
    assert.equal(wsReplies[0].data, 'echo-text:hello-first-frame')
    assert.equal(wsReplies[1].bin, true)
    assert.deepEqual(Buffer.from(wsReplies[1].data, 'base64'), Buffer.from([0xaa, 0xbb, 1, 2, 3, 4]))
  } finally {
    agent.stop()
    await new Promise((r) => mockWorker.close(r))
    await new Promise((r) => localServer.close(r))
  }
})
