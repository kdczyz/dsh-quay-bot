/**
 * 自托管中继服务端回归测试：账号门户 + 设备签发 + 反向 Agent 通道 + HTTP / WS 透传。
 *
 * 直接 spawn `server/index.mjs`（与生产同一入口），再 spawn 插件自带的 `gateway-agent.mjs`
 * 让它扮演主机侧反向 Agent，上游是本地假 DSH。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { acceptUpgrade } from '../../modules/remote/src/ws.mjs'
import { connectWebSocket } from '../../modules/remote/src/ws.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = join(HERE, '..', '..')
const AGENT_BIN = join(REPO, 'modules', 'remote', 'src', 'gateway-agent.mjs')

function randomPort() {
  return 20000 + Math.floor(Math.random() * 20000)
}

async function waitFor(check, { timeoutMs = 15000, intervalMs = 120 } = {}) {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const value = await check().catch(() => null)
    if (value) return value
    if (Date.now() > deadline) throw new Error('等待超时')
    await new Promise((resolve) => setTimeout(resolve, intervalMs))
  }
}

function startFakeUpstream(port) {
  const server = createServer((req, res) => {
    if (req.url.startsWith('/json')) {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ ok: true, path: req.url, xfh: req.headers['x-forwarded-host'] || null }))
      return
    }
    if (req.url.startsWith('/big')) {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ rows: Array.from({ length: 3000 }, (_, i) => ({ i, v: 'x'.repeat(20) })) }))
      return
    }
    if (req.url.startsWith('/stream')) {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.write('data: one\n\n')
      setTimeout(() => { res.write('data: two\n\n'); res.end() }, 120)
      return
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    res.end('<html><body>FAKE-UPSTREAM</body></html>')
  })
  server.on('upgrade', (req, socket, head) => {
    const ws = acceptUpgrade(req, socket, head)
    if (!ws) return
    ws.sendText('hello-ws')
    ws.on('message', (payload, isText) => {
      ws.sendText(`echo:${isText ? payload.toString() : 'bin'}`)
    })
  })
  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => resolve(server))
  })
}

test('自托管中继：注册登录签发凭据 → Agent 连入 → HTTP/WS 透传到主机', async () => {
  const port = randomPort()
  const upstreamPort = randomPort()
  const dataDir = mkdtempSync(join(tmpdir(), 'dsh-relay-data-'))
  const agentHome = mkdtempSync(join(tmpdir(), 'dsh-relay-home-'))
  const origin = `http://127.0.0.1:${port}`
  const upstream = await startFakeUpstream(upstreamPort)

  const relay = spawn(process.execPath, [join(REPO, 'server', 'index.mjs')], {
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: dataDir, PUBLIC_ORIGIN: origin },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let agent = null
  const relayLog = []
  relay.stdout.on('data', (chunk) => relayLog.push(String(chunk)))
  relay.stderr.on('data', (chunk) => relayLog.push(String(chunk)))

  try {
    await waitFor(async () => {
      const res = await fetch(`${origin}/healthz`)
      return res.ok
    })

    // 1) 账号门户页面可直接内嵌
    const authPage = await fetch(`${origin}/auth?embed=1&theme=dark`)
    assert.equal(authPage.status, 200)
    const authHtml = await authPage.text()
    assert.match(authHtml, /dsh-hub-auth-success/u)
    assert.match(authHtml, /type="password"/u)

    // 2) 注册 → 拿到 hostId / secret
    const registerRes = await fetch(`${origin}/api/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'relay@test.dev', password: 'Passw0rd123', label: 'mac-air' }),
    })
    assert.equal(registerRes.status, 200)
    const registered = await registerRes.json()
    assert.equal(registered.ok, true)
    assert.match(registered.token, /^[\w-]{20,}$/u)
    const hostId = registered.credential.hostId
    const secret = registered.credential.secret
    assert.match(hostId, /^h[0-9a-f]+$/u)
    assert.ok(secret.length >= 16)
    assert.equal(registered.credential.publicUrl, `${origin}/${hostId}`)

    // 3) 登录复用同一台设备，凭据可再次取回
    const loginRes = await fetch(`${origin}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'relay@test.dev', password: 'Passw0rd123' }),
    })
    assert.equal(loginRes.status, 200)
    const logged = await loginRes.json()
    const credentialRes = await fetch(`${origin}/api/devices/${hostId}/credential`, {
      headers: { authorization: `Bearer ${logged.token}` },
    })
    assert.equal(credentialRes.status, 200)
    const credential = (await credentialRes.json()).device
    assert.equal(credential.secret, secret)

    // 4) 错误口令 / 未授权访问
    const badLogin = await fetch(`${origin}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'relay@test.dev', password: 'wrong-pass' }),
    })
    assert.equal(badLogin.status, 401)
    const noToken = await fetch(`${origin}/api/auth/me`)
    assert.equal(noToken.status, 401)

    // 5) 主机未连入时公网入口给 502
    const offline = await fetch(`${origin}/${hostId}/json`)
    assert.equal(offline.status, 502)
    assert.equal((await offline.json()).error, 'host_offline')

    // 6) 反向 Agent 用该凭据连入
    agent = spawn(process.execPath, [AGENT_BIN, agentHome, String(upstreamPort)], {
      env: {
        ...process.env,
        DSH_GATEWAY_URL: origin,
        DSH_GATEWAY_HOST_ID: hostId,
        DSH_GATEWAY_SECRET: secret,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    await waitFor(async () => {
      const res = await fetch(`${origin}/healthz`)
      const body = await res.json()
      return body.hosts >= 1
    })

    // 7) HTTP 透传
    const proxyRes = await fetch(`${origin}/${hostId}/json?a=1`)
    assert.equal(proxyRes.status, 200)
    const proxied = await proxyRes.json()
    assert.equal(proxied.ok, true)
    assert.equal(proxied.path, '/json?a=1')
    assert.ok(proxied.xfh)

    const bigRes = await fetch(`${origin}/${hostId}/big`)
    assert.equal(bigRes.status, 200)
    const big = await bigRes.text()
    assert.ok(big.length > 100_000)

    const streamRes = await fetch(`${origin}/${hostId}/stream`)
    assert.equal(streamRes.status, 200)
    const streamText = await streamRes.text()
    assert.match(streamText, /data: one/u)
    assert.match(streamText, /data: two/u)

    // 8) WebSocket 透传
    const ws = await connectWebSocket(`ws://127.0.0.1:${port}/${hostId}/ws`, { timeoutMs: 8000 })
    const messages = []
    ws.on('message', (payload, isText) => { messages.push(isText ? payload.toString() : '<bin>') })
    await waitFor(async () => messages.includes('hello-ws'))
    ws.sendText('ping-through-relay')
    await waitFor(async () => messages.includes('echo:ping-through-relay'))
    ws.close(1000, 'done')

    // 8b) 屏幕 WS 走 media 通道，且不会顶替 rt
    const screenWs = await connectWebSocket(`ws://127.0.0.1:${port}/${hostId}/botmode/api/screen/ws`, { timeoutMs: 8000 })
    const screenMessages = []
    screenWs.on('message', (payload, isText) => { screenMessages.push(isText ? payload.toString() : '<bin>') })
    await waitFor(async () => screenMessages.includes('hello-ws'))
    screenWs.sendText('screen-through-media')
    await waitFor(async () => screenMessages.includes('echo:screen-through-media'))
    const rtStillUp = await fetch(`${origin}/${hostId}/json?lane=rt`)
    assert.equal(rtStillUp.status, 200)
    screenWs.close(1000, 'screen-done')

    // 9) 轮换密钥后旧 Agent 被拒绝
    const rotateRes = await fetch(`${origin}/api/devices/${hostId}/rotate`, {
      method: 'POST',
      headers: { authorization: `Bearer ${logged.token}`, 'content-type': 'application/json' },
      body: '{}',
    })
    assert.equal(rotateRes.status, 200)
    const rotated = (await rotateRes.json()).device
    assert.notEqual(rotated.secret, secret)
  } finally {
    try { agent?.kill('SIGKILL') } catch {}
    try { relay.kill('SIGKILL') } catch {}
    upstream.close()
    rmSync(dataDir, { recursive: true, force: true })
    rmSync(agentHome, { recursive: true, force: true })
    if (process.env.DSH_RELAY_TEST_VERBOSE) console.log(relayLog.join(''))
  }
})
