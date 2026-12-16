import assert from 'node:assert/strict'
import http from 'node:http'
import { after, before, test } from 'node:test'
import { join } from 'node:path'
import { DEFAULTS } from '../src/config.mjs'
import { KeyRing, keyRingPath } from '../src/keys.mjs'
import { SessionStore } from '../src/sessions.mjs'
import { Upstream } from '../src/upstream.mjs'
import { createEdge } from '../src/proxy.mjs'
import { FRAME_CONTROL, FrameDecoder, openFrame } from '../src/crypto.mjs'
import { acceptUpgrade, connectWebSocket } from '../src/ws.mjs'
import { E2EClient, tempHome } from './helpers.mjs'

let fake
let home
let keys
let sessions
let upstream
let edge
let base
let psk
const logs = []

const captureLogger = {
  info(msg, fields) { logs.push({ level: 'info', msg, fields }) },
  warn(msg, fields) { logs.push({ level: 'warn', msg, fields }) },
  error(msg, fields) { logs.push({ level: 'error', msg, fields }) },
}

async function startControllableUpstream() {
  const token = 'controllable-upstream-token-123456'
  let bootstraps = 0
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://fake.invalid')
    if (url.pathname === '/' && url.searchParams.get('token')) {
      bootstraps += 1
      res.writeHead(303, {
        location: './',
        'set-cookie': `dsh-auth-test=ok-${String(bootstraps)}; Max-Age=2592000; Path=/; HttpOnly; SameSite=Strict`,
      })
      res.end()
      return
    }
    res.writeHead(404, { 'content-type': 'text/plain' })
    res.end('not found\n')
  })
  server.on('upgrade', (req, socket, head) => {
    const ws = acceptUpgrade(req, socket, head)
    if (!ws) return
    if (req.url.startsWith('/ws/close-soon')) {
      setTimeout(() => ws.close(1000, 'upstream bye'), 30)
      return
    }
    ws.on('message', (payload, isText) => {
      if (isText) ws.sendText(`echo:${payload.toString('utf8')}`)
      else ws.sendBinary(payload)
    })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return {
    port: server.address().port,
    token,
    close: () => new Promise((resolve) => server.close(resolve)),
  }
}

before(async () => {
  fake = await startControllableUpstream()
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
  keys = new KeyRing({ statePath: keyRingPath(config.stateDir), logger: captureLogger })
  sessions = new SessionStore({ logger: captureLogger })
  upstream = new Upstream({ config, logger: captureLogger })
  await upstream.start()
  await upstream.waitReady({ timeoutMs: 5000 })
  edge = createEdge({ config, keys, sessions, upstream, logger: captureLogger })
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

function waitFor(check, { timeoutMs = 1500, intervalMs = 10 } = {}) {
  return new Promise((resolve, reject) => {
    const started = Date.now()
    const tick = () => {
      try {
        if (check()) return resolve()
      } catch (error) {
        return reject(error)
      }
      if (Date.now() - started > timeoutMs) return reject(new Error('waitFor timeout'))
      setTimeout(tick, intervalMs)
    }
    tick()
  })
}

async function openE2eWs(client) {
  const ws = await connectWebSocket(`${base.replace('http://', 'ws://')}/__dsh/ws`, {
    headers: { cookie: client.cookie, origin: base },
  })
  const decoder = new FrameDecoder()
  const frames = []
  const closed = new Promise((resolve) => ws.on('close', (code, reason) => resolve({ code, reason })))
  ws.on('message', (payload, isText) => {
    if (isText) return
    for (const frame of decoder.push(payload)) {
      const opened = openFrame({
        key: client.keys.s2c,
        sid: client.sidBuf ?? Buffer.from(client.sid, 'base64url'),
        frame,
        aadExtra: Buffer.from('s2c'),
      })
      frames.push(opened)
    }
  })
  return { ws, frames, closed }
}

test('同一会话两条 WS 通道都被记录，PSK 轮换广播到全部通道', async () => {
  const client = new E2EClient({ base, psk })
  await client.bind()
  const session = sessions.get(client.sid)
  const a = await openE2eWs(client)
  const b = await openE2eWs(client)
  await waitFor(() => session.channels.size === 2)
  assert.equal(session.channels.size, 2)
  assert.equal(sessions.list().find((item) => item.sid === client.sid).channels, 2)

  const pushed = edge.pushRenewal(session, { kid: 'next-kid', psk: 'next-psk' })
  assert.equal(pushed, true)
  await waitFor(() => {
    const ra = a.frames.find((f) => f.type === FRAME_CONTROL && JSON.parse(f.plaintext.toString('utf8')).t === 'rotate')
    const rb = b.frames.find((f) => f.type === FRAME_CONTROL && JSON.parse(f.plaintext.toString('utf8')).t === 'rotate')
    return Boolean(ra && rb)
  })
  for (const conn of [a, b]) {
    const rotate = conn.frames.find((f) => f.type === FRAME_CONTROL && JSON.parse(f.plaintext.toString('utf8')).t === 'rotate')
    const body = JSON.parse(rotate.plaintext.toString('utf8'))
    assert.equal(body.renew.kid, 'next-kid')
    assert.equal(body.renew.psk, 'next-psk')
  }

  a.ws.close(1000, 'done')
  await waitFor(() => session.channels.size === 1)
  b.ws.close(1000, 'done')
  await waitFor(() => session.channels.size === 0)
  await a.closed
  await b.closed
})

test('上游关闭时先刷出加密 close 帧再关客户端，并留下开/关/停机日志', async () => {
  logs.length = 0
  const client = new E2EClient({ base, psk })
  await client.bind()
  const session = sessions.get(client.sid)
  const conn = await openE2eWs(client)
  await waitFor(() => session.channels.size === 1)

  const init = client.wsMessage(FRAME_CONTROL, Buffer.from(JSON.stringify({ t: 'init', p: '/ws/close-soon' })))
  conn.ws.sendBinary(init)

  await waitFor(() => conn.frames.some((f) => {
    if (f.type !== FRAME_CONTROL) return false
    try { return JSON.parse(f.plaintext.toString('utf8')).t === 'close' } catch { return false }
  }))
  const closeFrame = conn.frames.find((f) => f.type === FRAME_CONTROL && JSON.parse(f.plaintext.toString('utf8')).t === 'close')
  const body = JSON.parse(closeFrame.plaintext.toString('utf8'))
  assert.equal(body.code, 1000)
  assert.equal(body.reason, 'upstream bye')
  assert.ok(typeof body.channel === 'string' && body.channel.length > 0)
  assert.equal(typeof body.ts, 'number')

  const closeInfo = await conn.closed
  assert.equal(closeInfo.code, 1000)

  await waitFor(() => logs.some((item) => item.msg === 'e2e ws close'))
  assert.ok(logs.some((item) => item.msg === 'e2e ws open' && item.fields?.channelId))
  assert.ok(logs.some((item) => item.msg === 'e2e upstream ws close' && item.fields?.channelId))
  assert.ok(logs.some((item) => item.msg === 'e2e ws shutdown' && item.fields?.channelId))
  assert.ok(logs.some((item) => item.msg === 'e2e ws close' && item.fields?.channelId))
})
