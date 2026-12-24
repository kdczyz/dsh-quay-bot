import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import http from 'node:http'
import net from 'node:net'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import {
  fetchWithProxy,
  isHttpOriginAllowed,
  parseHttpAllowlist,
  resolveProxyForUrl,
} from '../src/net-policy.mjs'
import { IdentityPinStore } from '../src/identity-pin-store.mjs'
import {
  ALL_RELAY_URLS,
  BACKUP_RELAY_URLS,
  PRIMARY_RELAY_URL,
  buildRelayCandidateList,
  buildTransportPlan,
  createRelayCircuitBreaker,
  discoverHostGateway,
  fetchRelayWithFailover,
  invalidateRoutingCache,
  selectReachableRelay,
} from '../src/relay-router.mjs'
import { createGatewayAgent } from '../src/gateway-agent.mjs'
import { acceptUpgrade, connectWebSocket } from '../src/ws.mjs'

test('httpServerAllowlist：默认放行回环与 HTTPS，支持 Tailscale CIDR / IPv6 / 主机名且非法规则失败关闭', () => {
  assert.equal(isHttpOriginAllowed('https://quaybot.cc.cd'), true)
  assert.equal(isHttpOriginAllowed('http://127.0.0.1:44691'), true)
  assert.equal(isHttpOriginAllowed('http://localhost:8080'), true)
  assert.equal(isHttpOriginAllowed('http://[::1]:8080'), true)
  assert.equal(isHttpOriginAllowed('http://100.94.25.80:44694', []), false)
  assert.equal(isHttpOriginAllowed('http://100.94.25.80:44694', ['100.64.0.0/10']), true)
  assert.equal(isHttpOriginAllowed('http://10.12.3.4:8080', ['10.0.0.0/8']), true)
  assert.equal(isHttpOriginAllowed('http://[fd7a:115c:a1e0::1]:8080', ['fd7a:115c:a1e0::/48']), true)
  assert.equal(isHttpOriginAllowed('http://relay.internal:8080', ['relay.internal']), true)
  assert.equal(isHttpOriginAllowed('http://evil.example.com', ['relay.internal']), false)
  assert.equal(
    isHttpOriginAllowed('http://100.94.25.80:44694', undefined, { DSH_REMOTE_HTTP_SERVER_ALLOWLIST: '100.64.0.0/10' }),
    true,
  )
  assert.throws(() => parseHttpAllowlist(['100.64.0.0/99']))
  assert.throws(() => parseHttpAllowlist(['http://bad-entry']))
})

test('resolveProxyForUrl：支持大小写代理变量与 NO_PROXY（域名/CIDR/端口/通配符）', () => {
  const env = {
    HTTPS_PROXY: 'http://127.0.0.1:7890',
    http_proxy: 'http://127.0.0.1:7891',
    NO_PROXY: 'localhost,.internal.local,100.64.0.0/10,api.example.com:8443',
  }
  assert.equal(resolveProxyForUrl('https://quaybot.cc.cd/auth', env), 'http://127.0.0.1:7890/')
  assert.equal(resolveProxyForUrl('wss://quaybot.cc.cd/ws', env), 'http://127.0.0.1:7890/')
  assert.equal(resolveProxyForUrl('http://example.com', env), 'http://127.0.0.1:7891/')
  assert.equal(resolveProxyForUrl('https://localhost:8443', env), null)
  assert.equal(resolveProxyForUrl('https://a.internal.local', env), null)
  assert.equal(resolveProxyForUrl('http://100.94.25.80:44694', env), null)
  assert.equal(resolveProxyForUrl('https://api.example.com:8443', env), null)
  assert.equal(resolveProxyForUrl('https://api.example.com:443', env), 'http://127.0.0.1:7890/')
  assert.equal(resolveProxyForUrl('https://quaybot.cc.cd', { HTTPS_PROXY: 'http://127.0.0.1:7890', NO_PROXY: '*' }), null)
})

test('fetchWithProxy：通过真实本地 HTTP 代理转发请求并正确透传响应', async () => {
  let seenUrl = ''
  let seenHeader = ''
  const proxy = http.createServer((req, res) => {
    seenUrl = req.url || ''
    seenHeader = String(req.headers['x-test'] || '')
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ ok: true, proxied: true }))
  })
  await new Promise((r) => proxy.listen(0, '127.0.0.1', r))
  const port = proxy.address().port
  try {
    const res = await fetchWithProxy('http://proxy-target.invalid/healthz', {
      headers: { 'X-Test': 'hello-proxy' },
    }, { env: { HTTP_PROXY: `http://127.0.0.1:${port}` } })
    assert.equal(res.ok, true)
    const body = await res.json()
    assert.equal(body.proxied, true)
    assert.equal(seenUrl, 'http://proxy-target.invalid/healthz')
    assert.equal(seenHeader, 'hello-proxy')
  } finally {
    await new Promise((r) => proxy.close(r))
  }
})

test('connectWebSocket：通过 HTTP CONNECT 代理建立 WebSocket 双向通信', async () => {
  const wsServer = http.createServer()
  let srvConn = null
  wsServer.on('upgrade', (req, socket, head) => {
    const conn = acceptUpgrade(req, socket, head)
    if (!conn) return
    srvConn = conn
    conn.on('error', () => {})
    conn.on('message', (payload) => {
      conn.sendText(`echo:${payload.toString('utf8')}`)
    })
  })
  await new Promise((r) => wsServer.listen(0, '127.0.0.1', r))
  const wsPort = wsServer.address().port

  let connectSeen = ''
  const sockets = new Set()
  const proxy = http.createServer()
  proxy.on('connect', (req, clientSocket) => {
    connectSeen = req.url || ''
    const [host, portStr] = connectSeen.split(':')
    sockets.add(clientSocket)
    clientSocket.on('close', () => sockets.delete(clientSocket))
    const up = net.connect(Number(portStr), host, () => {
      sockets.add(up)
      up.on('close', () => sockets.delete(up))
      clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n')
      up.pipe(clientSocket)
      clientSocket.pipe(up)
    })
    up.on('error', () => clientSocket.destroy())
    clientSocket.on('error', () => up.destroy())
  })
  await new Promise((r) => proxy.listen(0, '127.0.0.1', r))
  const proxyPort = proxy.address().port

  let conn = null
  try {
    conn = await connectWebSocket(`ws://127.0.0.1:${wsPort}/ws`, {
      env: { HTTP_PROXY: `http://127.0.0.1:${proxyPort}` },
      timeoutMs: 5_000,
    })
    conn.on('error', () => {})
    const reply = await new Promise((resolve) => {
      conn.once('message', (payload) => resolve(payload.toString('utf8')))
      conn.sendText('ping-via-proxy')
    })
    assert.equal(connectSeen, `127.0.0.1:${wsPort}`)
    assert.equal(reply, 'echo:ping-via-proxy')
  } finally {
    try { conn?.socket?.destroy() } catch {}
    try { srvConn?.socket?.destroy() } catch {}
    for (const s of sockets) s.destroy()
    proxy.closeAllConnections?.()
    wsServer.closeAllConnections?.()
    await new Promise((r) => proxy.close(r))
    await new Promise((r) => wsServer.close(r))
  }
})

test('WebSocket socket reset without error listener does not crash the process', async () => {
  const srv = http.createServer()
  let closed = false
  srv.on('upgrade', (req, socket, head) => {
    const conn = acceptUpgrade(req, socket, head)
    if (!conn) return
    conn.on('close', () => { closed = true })
  })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  const port = srv.address().port
  const key = randomBytes(16).toString('base64')
  const client = net.connect(port, '127.0.0.1')
  try {
    await new Promise((resolve, reject) => {
      client.once('connect', resolve)
      client.once('error', reject)
    })
    client.write(
      `GET /ws HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`,
    )
    await new Promise((resolve, reject) => {
      let buf = ''
      const onData = (chunk) => {
        buf += chunk.toString('latin1')
        if (!buf.includes('\r\n\r\n')) return
        client.off('data', onData)
        if (!buf.startsWith('HTTP/1.1 101')) reject(new Error(buf.split('\r\n')[0]))
        else resolve()
      }
      client.on('data', onData)
      client.once('error', reject)
    })
    if (typeof client.resetAndDestroy === 'function') client.resetAndDestroy()
    else client.destroy()
    const deadline = Date.now() + 1500
    while (!closed && Date.now() < deadline) await new Promise((r) => setTimeout(r, 20))
    assert.equal(closed, true)
  } finally {
    try { client.destroy() } catch {}
    srv.closeAllConnections?.()
    await new Promise((r) => srv.close(r))
  }
})

test('IdentityPinStore：首次固定、同指纹放行、突变拒绝（Fail Closed）、撤销墓碑不可覆盖', () => {
  const dir = mkdtempSync(join(tmpdir(), 'quay-pin-'))
  const file = join(dir, 'pins.json')
  try {
    const s1 = new IdentityPinStore(file)
    const first = s1.verifyOrPin('h0123456789abcdef', { fingerprint: 'aaaa1111', spk: 'spk-1', kid: 'k1' })
    assert.equal(first.ok, true)
    assert.equal(first.firstUse, true)

    // 跨实例持久化校验
    const s2 = new IdentityPinStore(file)
    const same = s2.verifyOrPin('H0123456789ABCDEF', { fingerprint: 'aaaa1111', spk: 'spk-1', kid: 'k2' })
    assert.equal(same.ok, true)
    assert.equal(same.firstUse, false)

    // 指纹突变必须拒绝
    const badFp = s2.verifyOrPin('h0123456789abcdef', { fingerprint: 'bbbb2222', spk: 'spk-1' })
    assert.equal(badFp.ok, false)
    assert.equal(badFp.code, 'PEER_IDENTITY_MISMATCH')

    // 公钥突变必须拒绝
    const badSpk = s2.verifyOrPin('h0123456789abcdef', { fingerprint: 'aaaa1111', spk: 'spk-evil' })
    assert.equal(badSpk.ok, false)
    assert.equal(badSpk.code, 'PEER_IDENTITY_MISMATCH')

    // 撤销墓碑不可重新绑定
    s2.revoke('h0123456789abcdef', 'compromised')
    const afterRevoke = s2.verifyOrPin('h0123456789abcdef', { fingerprint: 'aaaa1111', spk: 'spk-1' })
    assert.equal(afterRevoke.ok, false)
    assert.equal(afterRevoke.code, 'DEVICE_REVOKED')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('relay-router：包含全部 9 个中继域名、支持故障转移/动态路由缓存与四级选路计划', async () => {
  assert.equal(PRIMARY_RELAY_URL, 'https://quaybot.cc.cd')
  assert.equal(BACKUP_RELAY_URLS.length, 8)
  for (const d of ['quay.us.ci', 'quay.bot.cd', 'quay.new.tg', 'quay.ccwu.cc', 'quay.kz.ci', 'quay.xyz.ci', 'quay.pc.ci', 'quay.nl0.net']) {
    assert.equal(ALL_RELAY_URLS.includes(`https://${d}`), true)
  }

  const dead = http.createServer((req, res) => { res.writeHead(503); res.end('down') })
  const alive = http.createServer((req, res) => {
    if (req.url === '/healthz') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ ok: true }))
      return
    }
    if (req.url?.startsWith('/api/v1/routing/hosts/')) {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({
        ok: true,
        gatewayId: 'gw-test',
        apiUrl: `http://127.0.0.1:${alive.address().port}`,
        wsUrl: `ws://127.0.0.1:${alive.address().port}/ws/v1/connect`,
        turnAvailable: true,
        ttlMs: 60_000,
      }))
      return
    }
    res.writeHead(404); res.end()
  })
  await new Promise((r) => dead.listen(0, '127.0.0.1', r))
  await new Promise((r) => alive.listen(0, '127.0.0.1', r))
  const deadUrl = `http://127.0.0.1:${dead.address().port}`
  const aliveUrl = `http://127.0.0.1:${alive.address().port}`

  try {
    const picked = await selectReachableRelay({
      preferred: deadUrl,
      candidates: [deadUrl, aliveUrl],
      env: {},
    })
    assert.equal(picked.url, aliveUrl)
    assert.equal(picked.fallbackUsed, true)

    invalidateRoutingCache()
    const r1 = await discoverHostGateway({ serverUrl: aliveUrl, hostId: 'h0123456789abcdef', env: {} })
    const r2 = await discoverHostGateway({ serverUrl: aliveUrl, hostId: 'h0123456789abcdef', env: {} })
    assert.equal(r1.cached, false)
    assert.equal(r2.cached, true)
    assert.equal(r1.turnAvailable, true)

    const plan = buildTransportPlan({
      lanAvailable: true,
      lanCandidates: [{ ip: '192.168.1.10', port: 58917 }],
      webrtcEnabled: true,
      stunUrls: ['stun:161.33.207.91:3478'],
      turnUrls: ['turn:161.33.207.91:3478'],
    })
    assert.deepEqual(plan.tiers, ['lan', 'p2p', 'turn', 'relay'])
  } finally {
    await new Promise((r) => dead.close(r))
    await new Promise((r) => alive.close(r))
  }
})

test('多域名熔断与故障转移：自定义域隔离、503/超时熔断切域、401 不误熔断', async () => {
  // 1) 官方域自动展开全部 9 域；私有自定义域严格隔离
  const officialList = buildRelayCandidateList('https://quay.us.ci')
  assert.equal(officialList[0], 'https://quay.us.ci')
  assert.equal(officialList.length, 9)
  const customList = buildRelayCandidateList('https://my-private-relay.example.com')
  assert.deepEqual(customList, ['https://my-private-relay.example.com'])

  // 2) 熔断器：并发已熔断时不重复翻倍冷却时间，健康域置顶，全熔断按最早到期半开探测
  let now = 1_000_000
  const cb = createRelayCircuitBreaker({ failureThreshold: 2, baseCooldownMs: 60_000, maxCooldownMs: 300_000, now: () => now })
  assert.equal(cb.recordFailure('https://a.test', 'err1').opened, false)
  const open1 = cb.recordFailure('https://a.test', 'err2')
  assert.equal(open1.opened, true)
  assert.equal(cb.isOpen('https://a.test'), true)
  const concurrent = cb.recordFailure('https://a.test', 'err3-same-window', { immediateOpen: true })
  assert.equal(concurrent.openUntil, open1.openUntil)
  cb.recordSuccess('https://b.test')
  assert.deepEqual(cb.orderCandidates(['https://a.test', 'https://c.test', 'https://b.test']), [
    'https://b.test',
    'https://c.test',
    'https://a.test',
  ])
  now += 61_000
  assert.equal(cb.isOpen('https://a.test'), false)

  // 3) fetchRelayWithFailover：503 切备用域成功；401 不熔断且不切域
  let hitsA = 0
  let hitsB = 0
  const srvA = http.createServer((req, res) => {
    hitsA += 1
    if (req.url === '/fail') { res.writeHead(503); res.end('down'); return }
    if (req.url === '/slow') { setTimeout(() => { if (!res.writableEnded) { res.writeHead(200); res.end('late') } }, 500); return }
    res.writeHead(401, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ ok: false, error: 'unauthorized' }))
  })
  const srvB = http.createServer((req, res) => {
    hitsB += 1
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ ok: true, from: 'B' }))
  })
  await new Promise((r) => srvA.listen(0, '127.0.0.1', r))
  await new Promise((r) => srvB.listen(0, '127.0.0.1', r))
  const urlA = `http://127.0.0.1:${srvA.address().port}`
  const urlB = `http://127.0.0.1:${srvB.address().port}`
  try {
    const httpCb = createRelayCircuitBreaker({ failureThreshold: 2, baseCooldownMs: 60_000 })
    const r401 = await fetchRelayWithFailover({
      preferred: urlA,
      candidates: [urlA, urlB],
      path: '/auth-check',
      circuit: httpCb,
      env: {},
    })
    assert.equal(r401.response.status, 401)
    assert.equal(r401.baseUrl, urlA)
    assert.equal(httpCb.isOpen(urlA), false)
    assert.equal(hitsB, 0)

    const r503 = await fetchRelayWithFailover({
      preferred: urlA,
      candidates: [urlA, urlB],
      path: '/fail',
      circuit: httpCb,
      env: {},
    })
    assert.equal(r503.response.status, 200)
    assert.equal(r503.baseUrl, urlB)
    assert.equal(r503.fallbackUsed, true)
    assert.equal(httpCb.isOpen(urlA), true)
    assert.equal(hitsA, 2)
    assert.equal(hitsB, 1)

    // 主域已熔断后，后续请求直接命中健康域 B（不再打 A）
    const rNext = await fetchRelayWithFailover({
      preferred: urlA,
      candidates: [urlA, urlB],
      path: '/fail',
      circuit: httpCb,
      env: {},
    })
    assert.equal(rNext.baseUrl, urlB)
    assert.equal(hitsA, 2)
    assert.equal(hitsB, 2)

    // 超时熔断切换
    const timeoutCb = createRelayCircuitBreaker({ failureThreshold: 2, baseCooldownMs: 60_000 })
    const rSlow = await fetchRelayWithFailover({
      preferred: urlA,
      candidates: [urlA, urlB],
      path: '/slow',
      timeoutMs: 120,
      circuit: timeoutCb,
      env: {},
    })
    assert.equal(rSlow.baseUrl, urlB)
    assert.equal(rSlow.fallbackUsed, true)
    assert.equal(timeoutCb.isOpen(urlA), true)
  } finally {
    srvA.closeAllConnections?.()
    srvB.closeAllConnections?.()
    await new Promise((r) => srvA.close(r))
    await new Promise((r) => srvB.close(r))
  }
})

test('gateway-agent：主域名连接拒绝/超时后自动熔断切到备用域名并更新状态', async () => {
  const { readFileSync } = await import('node:fs')
  const tmp = mkdtempSync(join(tmpdir(), 'dsh-agent-failover-'))
  const statusPath = join(tmp, 'gateway-agent-status.json')
  // 获取一个肯定未监听的本地端口模拟连接失败
  const closedSrv = net.createServer()
  await new Promise((r) => closedSrv.listen(0, '127.0.0.1', r))
  const deadPort = closedSrv.address().port
  await new Promise((r) => closedSrv.close(r))

  const wsConns = []
  const backupSrv = http.createServer()
  backupSrv.on('upgrade', (req, socket) => {
    const conn = acceptUpgrade(req, socket)
    if (!conn) return
    wsConns.push(conn)
    conn.on('message', (payload, isText) => {
      if (isText && String(payload) === 'ping') {
        try { conn.sendText('pong') } catch {}
      }
    })
  })
  await new Promise((r) => backupSrv.listen(0, '127.0.0.1', r))
  const deadUrl = `http://127.0.0.1:${deadPort}`
  const backupUrl = `http://127.0.0.1:${backupSrv.address().port}`

  const agent = createGatewayAgent({
    gatewayUrl: deadUrl,
    candidateUrls: [deadUrl, backupUrl],
    hostId: 'h0123456789abcdef/mac1',
    secret: 'test-agent-secret-0123456789abcdef',
    lanes: ['rt'],
    lanDirect: false,
    connectTimeoutMs: 1_500,
    failoverDelayMs: 60,
    circuitFailureThreshold: 1,
    circuitCooldownMs: 30_000,
    statusPath,
    logger: { info() {}, warn() {}, error() {}, log() {} },
  })
  const prevWebRtc = process.env.DSH_REMOTE_WEBRTC
  process.env.DSH_REMOTE_WEBRTC = '0'
  try {
    agent.start()
    const deadline = Date.now() + 4_000
    let st = null
    while (Date.now() < deadline) {
      try {
        st = JSON.parse(readFileSync(statusPath, 'utf8'))
        if (st.connected && st.gatewayUrl === backupUrl) break
      } catch {}
      await new Promise((r) => setTimeout(r, 50))
    }
    assert.ok(st, 'status file should exist')
    assert.equal(st.connected, true)
    assert.equal(st.configuredGatewayUrl, deadUrl)
    assert.equal(st.gatewayUrl, backupUrl)
    assert.ok(st.failoverCount >= 1)
    assert.equal(st.circuit?.domains?.[deadUrl]?.state, 'open')
    assert.equal(st.circuit?.domains?.[backupUrl]?.state, 'closed')
  } finally {
    if (prevWebRtc === undefined) delete process.env.DSH_REMOTE_WEBRTC
    else process.env.DSH_REMOTE_WEBRTC = prevWebRtc
    agent.stop()
    for (const c of wsConns) { try { c.socket?.destroy() } catch {} }
    backupSrv.closeAllConnections?.()
    await new Promise((r) => backupSrv.close(r))
    rmSync(tmp, { recursive: true, force: true })
  }
})
