#!/usr/bin/env node
/**
 * DSH 自托管中继服务（零依赖，Node >= 18）
 *
 * 解决「持久连接必须登录、但官方中继没有登录页」的根因：
 *   - 自带账号门户 /auth（登录 / 注册 / 多设备签发），可直接被插件 iframe 内嵌；
 *   - 自带反向 Agent 通道 /agent/<hostId>（X-Agent-Secret + 双泳道 rt/bulk）；
 *   - 公网入口 /<hostId>/... 把 HTTP / WebSocket 原样透传给该主机上的 DSH Web；
 *   - 业务流量仍由本机 relay 做端到端加密（服务端只搬字节，不持有任何明文口令）。
 *
 * 启动：
 *   PORT=8787 PUBLIC_ORIGIN=https://relay.example.com node server/index.mjs
 */
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { acceptUpgrade } from './ws.mjs'
import { AccountStore, HOST_ID_RE } from './store.mjs'
import { renderAuthError, renderAuthPage } from './auth-page.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.PORT || process.env.DSH_RELAY_PORT || 8787)
const HOST = process.env.HOST || process.env.DSH_RELAY_HOST || '0.0.0.0'
const DATA_DIR = process.env.DATA_DIR || process.env.DSH_RELAY_DATA || join(HERE, 'data')
const PUBLIC_ORIGIN = (process.env.PUBLIC_ORIGIN || process.env.DSH_RELAY_ORIGIN || '').replace(/\/+$/u, '')
const ALLOW_REGISTER = String(process.env.ALLOW_REGISTER ?? '1') !== '0'
const MAX_BODY_BYTES = 64 * 1024 * 1024
const REQUEST_TIMEOUT_MS = 120_000
const AGENT_PING_MS = 25_000

const BIN_MAGIC = 0x44
const BIN_TYPE = { REQ: 0x01, REQ_CHUNK: 0x02, RES: 0x11, RES_CHUNK: 0x12, WS_BIN: 0x21 }

const store = new AccountStore({ dataDir: DATA_DIR, allowRegister: ALLOW_REGISTER })
const agents = new Map() // hostId -> { rt: ws|null, media: ws|null, bulk: ws|null }
const pending = new Map() // requestId -> pending record
const stats = { startedAt: new Date().toISOString(), requests: 0, errors: 0, wsOpen: 0 }

/* ───────────────────────────── 工具 ───────────────────────────── */

function log(level, message, extra) {
  const line = `[relay] ${message}${extra ? ` ${JSON.stringify(extra)}` : ''}`
  if (level === 'error') console.error(line)
  else if (level === 'warn') console.warn(line)
  else console.log(line)
}

function encodeBinFrame(type, meta, payloadBuf) {
  const metaBuf = Buffer.from(JSON.stringify(meta ?? {}), 'utf8')
  const body = payloadBuf && payloadBuf.length > 0 ? payloadBuf : null
  const out = Buffer.allocUnsafe(4 + metaBuf.length + (body ? body.length : 0))
  out[0] = BIN_MAGIC
  out[1] = type
  out.writeUInt16BE(metaBuf.length, 2)
  metaBuf.copy(out, 4)
  if (body) body.copy(out, 4 + metaBuf.length)
  return out
}

function decodeBinFrame(buf) {
  if (!buf || buf.length < 4 || buf[0] !== BIN_MAGIC) return null
  const type = buf[1]
  const metaLen = buf.readUInt16BE(2)
  if (buf.length < 4 + metaLen) return null
  let meta
  try {
    meta = JSON.parse(buf.subarray(4, 4 + metaLen).toString('utf8'))
  } catch {
    return null
  }
  return { type, meta, payload: buf.subarray(4 + metaLen) }
}

function sendJson(res, status, payload) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8')
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': String(body.length),
    'cache-control': 'no-store',
  })
  res.end(body)
}

function sendHtml(res, status, html) {
  const body = Buffer.from(html, 'utf8')
  res.writeHead(status, {
    'content-type': 'text/html; charset=utf-8',
    'content-length': String(body.length),
    'cache-control': 'no-store',
  })
  res.end(body)
}

async function readJsonBody(req) {
  const chunks = []
  let total = 0
  for await (const chunk of req) {
    total += chunk.length
    if (total > MAX_BODY_BYTES) throw Object.assign(new Error('请求体过大'), { status: 413 })
    chunks.push(chunk)
  }
  if (chunks.length === 0) return {}
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw Object.assign(new Error('请求体不是合法 JSON'), { status: 400 })
  }
}

function bearer(req) {
  const raw = String(req.headers.authorization || '')
  const match = /^Bearer\s+(.+)$/iu.exec(raw.trim())
  return match ? match[1].trim() : ''
}

function requireAccount(req) {
  const account = store.sessionFromToken(bearer(req))
  if (!account) throw Object.assign(new Error('登录已过期，请重新登录'), { status: 401 })
  return account
}

function originFor(req) {
  if (PUBLIC_ORIGIN) return PUBLIC_ORIGIN
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() || 'http'
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || `127.0.0.1:${PORT}`).split(',')[0].trim()
  return `${proto}://${host}`
}

function publicUrlFor(req, hostId) {
  return `${originFor(req)}/${hostId}`
}

function sanitizeForwardHeaders(rawHeaders) {
  const out = {}
  for (const [key, value] of Object.entries(rawHeaders || {})) {
    if (value === undefined) continue
    const lower = key.toLowerCase()
    if (
      lower === 'host'
      || lower === 'connection'
      || lower === 'keep-alive'
      || lower === 'proxy-authenticate'
      || lower === 'proxy-authorization'
      || lower === 'te'
      || lower === 'trailer'
      || lower === 'transfer-encoding'
      || lower === 'upgrade'
      || lower === 'content-length'
      || lower === 'sec-websocket-key'
      || lower === 'sec-websocket-version'
      || lower === 'sec-websocket-accept'
      || lower === 'sec-websocket-extensions'
    ) continue
    out[lower] = Array.isArray(value) ? value.join(', ') : String(value)
  }
  return out
}

function sanitizeResponseHeaders(rawHeaders, status) {
  const out = {}
  for (const [key, value] of Object.entries(rawHeaders || {})) {
    if (value === undefined) continue
    const lower = key.toLowerCase()
    if (lower === 'transfer-encoding' || lower === 'connection' || lower === 'keep-alive') continue
    if (lower === 'content-length' && status !== 204 && status !== 304) continue
    out[lower] = Array.isArray(value) ? value.join(', ') : String(value)
  }
  return out
}

/* ───────────────────────────── 反向 Agent ───────────────────────────── */

function normalizeAgentLane(raw) {
  const lane = String(raw || 'rt').trim().toLowerCase()
  if (lane === 'bulk' || lane === 'media') return lane
  return 'rt'
}

function isMediaWsPath(rawPath) {
  const raw = String(rawPath || '/').split('?')[0]
  return (
    raw.includes('/botmode/api/host-screen/ws')
    || raw.includes('/botmode/api/screen/ws')
    || raw.includes('/ws/screens/')
  )
}

function laneOf(hostId) {
  let lanes = agents.get(hostId)
  if (!lanes) {
    lanes = { rt: null, media: null, bulk: null }
    agents.set(hostId, lanes)
  }
  return lanes
}

function pickLane(hostId, prefer = 'rt') {
  const lanes = agents.get(hostId)
  if (!lanes) return null
  if (prefer === 'bulk' && lanes.bulk && !lanes.bulk.closed) return lanes.bulk
  if (prefer === 'media' && lanes.media && !lanes.media.closed) return lanes.media
  if (lanes.rt && !lanes.rt.closed) return lanes.rt
  if (lanes.media && !lanes.media.closed) return lanes.media
  if (lanes.bulk && !lanes.bulk.closed) return lanes.bulk
  return null
}

function attachAgent({ hostId, lane, ws }) {
  const lanes = laneOf(hostId)
  const previous = lanes[lane]
  if (previous && !previous.closed) {
    try { previous.close(4000, 'replaced') } catch {}
  }
  lanes[lane] = ws
  store.markOnline(hostId, true)
  log('info', 'agent connected', { hostId, lane })

  const heartbeat = setInterval(() => {
    if (ws.closed) return
    try { ws.sendText('ping') } catch {}
  }, AGENT_PING_MS)
  heartbeat.unref?.()

  ws.on('message', (payload, isText) => handleAgentMessage({ hostId, lane, ws, payload, isText }))
  ws.on('close', (code) => {
    clearInterval(heartbeat)
    if (lanes[lane] === ws) lanes[lane] = null
    if (!lanes.rt && !lanes.media && !lanes.bulk) {
      agents.delete(hostId)
      store.markOnline(hostId, false)
    }
    // 该主机上所有在途请求立即失败，避免浏览器挂到超时
    for (const [id, entry] of pending) {
      if (entry.hostId !== hostId) continue
      pending.delete(id)
      entry.fail({ status: 502, message: '中继：主机已断开' })
    }
    log('warn', 'agent disconnected', { hostId, lane, code })
  })
  ws.on('error', (error) => log('warn', 'agent ws error', { hostId, lane, error: String(error?.message ?? error) }))
}

function handleAgentMessage({ hostId, lane, ws, payload, isText }) {
  if (!isText) {
    const frame = decodeBinFrame(payload)
    if (!frame) return
    const { type, meta, payload: body } = frame
    if (type === BIN_TYPE.RES || type === BIN_TYPE.RES_CHUNK) {
      const entry = pending.get(meta?.id)
      if (!entry) return
      if (type === BIN_TYPE.RES) {
        pending.delete(meta.id)
        entry.complete({ status: meta.status, headers: meta.headers, body: Buffer.from(body) })
      } else {
        entry.chunk(Buffer.from(body))
      }
      return
    }
    if (type === BIN_TYPE.WS_BIN && meta?.id) {
      const bridge = wsBridges.get(meta.id)
      if (bridge && !bridge.closed) {
        try { bridge.ws.sendBinary(Buffer.from(body)) } catch {}
      }
    }
    return
  }

  const text = payload.toString('utf8')
  if (text === 'ping') { try { ws.sendText('pong') } catch {} ; return }
  if (text === 'pong') return
  let msg
  try { msg = JSON.parse(text) } catch { return }

  if (msg.type === 'res-start' && msg.id) {
    const entry = pending.get(msg.id)
    if (!entry) return
    entry.start(msg.status, msg.headers)
    return
  }
  if (msg.type === 'res-end' && msg.id) {
    const entry = pending.get(msg.id)
    if (!entry) return
    pending.delete(msg.id)
    if (msg.error) entry.fail({ status: 502, message: String(msg.error) })
    else entry.end()
    return
  }
  if (msg.type === 'ws-frame' && msg.id) {
    const bridge = wsBridges.get(msg.id)
    if (!bridge || bridge.closed) return
    try {
      if (msg.bin) bridge.ws.sendBinary(Buffer.from(String(msg.data || ''), 'base64'))
      else bridge.ws.sendText(String(msg.data ?? ''))
    } catch {}
    return
  }
  if (msg.type === 'ws-close' && msg.id) {
    const bridge = wsBridges.get(msg.id)
    if (!bridge) return
    bridge.closed = true
    wsBridges.delete(msg.id)
    try { bridge.ws.close(msg.code || 1000, msg.reason || '') } catch {}
    return
  }
  if (msg.type === 'agent-policy') {
    log('info', 'agent policy', { hostId, lane, e2eStrict: msg.e2eStrict })
  }
}

/* ───────────────────────────── 公网 HTTP 透传 ───────────────────────────── */

function forwardHttp({ hostId, req, res, restPath }) {
  stats.requests += 1
  const lane = pickLane(hostId, String(req.headers['x-dsh-lane'] || 'rt'))
  if (!lane) {
    sendJson(res, 502, { error: 'host_offline', hint: '该节点的主机未连入中继（请确认 DSH 侧已启动持久连接）' })
    return
  }
  const id = randomUUID()
  const headers = sanitizeForwardHeaders(req.headers)
  headers['x-forwarded-host'] = String(req.headers.host || '')
  headers['x-forwarded-proto'] = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim()
  headers['x-forwarded-for'] = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '')

  let responded = false
  const timer = setTimeout(() => {
    if (responded) return
    responded = true
    pending.delete(id)
    if (!res.headersSent) sendJson(res, 504, { error: 'origin_timeout', hint: '主机 120s 内没有响应' })
    else res.end()
  }, REQUEST_TIMEOUT_MS)
  timer.unref?.()

  const entry = {
    hostId,
    responded: () => responded,
    start(status, resHeaders) {
      if (responded) return
      responded = true
      try {
        res.writeHead(status || 200, sanitizeResponseHeaders(resHeaders, status || 200))
        res.flushHeaders?.()
      } catch {}
    },
    chunk(buf) {
      if (!res.writableEnded) res.write(buf)
    },
    complete({ status, headers: resHeaders, body }) {
      clearTimeout(timer)
      responded = true
      try {
        const outHeaders = sanitizeResponseHeaders(resHeaders, status || 200)
        if (body && body.length <= 64 * 1024) outHeaders['content-length'] = String(body.length)
        res.writeHead(status || 200, outHeaders)
        res.end(body && body.length > 0 ? body : undefined)
      } catch {}
    },
    end() {
      clearTimeout(timer)
      responded = true
      if (!res.writableEnded) res.end()
    },
    fail({ status, message }) {
      clearTimeout(timer)
      if (!responded && !res.headersSent) {
        responded = true
        sendJson(res, status || 502, { error: 'relay_forward_failed', hint: message || '中转失败' })
        return
      }
      responded = true
      if (!res.writableEnded) res.end()
    },
  }
  pending.set(id, entry)

  const chunks = []
  let total = 0
  req.on('data', (chunk) => {
    total += chunk.length
    if (total > MAX_BODY_BYTES) { req.destroy(); return }
    chunks.push(chunk)
  })
  req.on('end', () => {
    const body = chunks.length > 0 ? Buffer.concat(chunks) : null
    const meta = {
      id,
      method: req.method,
      path: restPath,
      headers,
    }
    try {
      lane.sendBinary(encodeBinFrame(BIN_TYPE.REQ, meta, body))
    } catch (error) {
      pending.delete(id)
      entry.fail({ status: 502, message: `发送失败：${String(error?.message ?? error)}` })
    }
  })
  req.on('error', () => {
    pending.delete(id)
    entry.fail({ status: 400, message: '客户端请求中断' })
  })
}

/* ───────────────────────────── 公网 WebSocket 透传 ───────────────────────────── */

const wsBridges = new Map() // bridgeId -> { ws, closed, laneWs }

function forwardUpgrade({ hostId, req, socket, head, restPath }) {
  const lane = pickLane(hostId, isMediaWsPath(restPath) ? 'media' : 'rt')
  if (!lane) {
    socket.end('HTTP/1.1 502 Bad Gateway\r\ncontent-type: application/json\r\n\r\n{"error":"host_offline"}')
    return
  }
  const browserWs = acceptUpgrade(req, socket, head)
  if (!browserWs) return
  stats.wsOpen += 1
  const id = randomUUID()
  const bridge = { ws: browserWs, laneWs: lane, closed: false }
  wsBridges.set(id, bridge)

  const headers = sanitizeForwardHeaders(req.headers)
  headers['x-forwarded-host'] = String(req.headers.host || '')
  headers['x-forwarded-proto'] = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim()

  try {
    lane.sendText(JSON.stringify({ type: 'ws-open', id, path: restPath, headers }))
  } catch {
    bridge.closed = true
    wsBridges.delete(id)
    try { browserWs.close(1011, 'relay send failed') } catch {}
    return
  }

  browserWs.on('message', (payload, isText) => {
    if (bridge.closed) return
    const laneWs = bridge.laneWs
    if (!laneWs || laneWs.closed) return
    try {
      if (isText) {
        laneWs.sendText(JSON.stringify({ type: 'ws-frame', id, bin: false, data: payload.toString('utf8') }))
      } else {
        laneWs.sendBinary(encodeBinFrame(BIN_TYPE.WS_BIN, { id }, payload))
      }
    } catch {}
  })
  browserWs.on('close', (code, reason) => {
    if (bridge.closed) return
    bridge.closed = true
    wsBridges.delete(id)
    try {
      bridge.laneWs?.sendText(JSON.stringify({ type: 'ws-close', id, code: code || 1000, reason: String(reason || '') }))
    } catch {}
  })
  browserWs.on('error', () => {
    if (bridge.closed) return
    bridge.closed = true
    wsBridges.delete(id)
  })
}

/* ───────────────────────────── HTTP 路由 ───────────────────────────── */

const server = createServer((req, res) => {
  handleHttp(req, res).catch((error) => {
    stats.errors += 1
    const status = error?.status || 500
    log('error', 'request failed', { url: req.url, error: String(error?.message ?? error) })
    if (!res.headersSent) sendJson(res, status, { ok: false, error: String(error?.message ?? error) })
    else res.end()
  })
})

server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url || '/', `http://relay.invalid`)
  const parts = url.pathname.split('/').filter(Boolean)
  if (parts[0] === 'agent' && parts[1]) {
    const hostId = parts[1]
    const secret = String(req.headers['x-agent-secret'] || '')
    const auth = store.authenticateAgent(hostId, secret)
    if (!auth) {
      socket.end('HTTP/1.1 403 Forbidden\r\ncontent-type: application/json\r\n\r\n{"error":"account_required"}')
      return
    }
    if (auth.error) {
      socket.end(`HTTP/1.1 403 Forbidden\r\ncontent-type: application/json\r\n\r\n{"error":"${auth.error}"}`)
      return
    }
    const ws = acceptUpgrade(req, socket, head)
    if (!ws) return
    const lane = normalizeAgentLane(req.headers['x-agent-lane'])
    attachAgent({ hostId, lane, ws })
    return
  }

  const hostPart = parts[0]
  const hostEntry = store.lookupPublicHost(hostPart)
  if (!hostEntry) {
    socket.end('HTTP/1.1 404 Not Found\r\ncontent-type: application/json\r\n\r\n{"error":"missing_host"}')
    return
  }
  forwardUpgrade({ hostId: hostPart, req, socket, head, restPath: url.pathname + url.search })
})

async function handleHttp(req, res) {
  const url = new URL(req.url || '/', `http://relay.invalid`)
  const pathname = url.pathname
  const method = req.method || 'GET'

  if (pathname === '/healthz') {
    const online = [...agents.keys()].length
    sendJson(res, 200, {
      ok: true,
      startedAt: stats.startedAt,
      accounts: store.accountCount(),
      hosts: online,
      requests: stats.requests,
      wsOpen: stats.wsOpen,
      errors: stats.errors,
    })
    return
  }

  if (pathname === '/auth' || pathname === '/auth/') {
    try {
      const embed = url.searchParams.get('embed') === '1'
      const theme = url.searchParams.get('theme') === 'light' ? 'light' : 'dark'
      const parentOrigin = url.searchParams.get('parentOrigin') || ''
      const deviceLabel = url.searchParams.get('deviceLabel') || ''
      sendHtml(res, 200, renderAuthPage({
        embed,
        theme,
        parentOrigin,
        deviceLabel,
        publicOrigin: originFor(req),
        allowRegister: ALLOW_REGISTER,
      }))
    } catch (error) {
      sendHtml(res, 500, renderAuthError(String(error?.message ?? error), 500))
    }
    return
  }

  if (pathname === '/api/auth/register' && method === 'POST') {
    const body = await readJsonBody(req)
    const result = store.register({ email: body.email, password: body.password, label: body.label ?? null })
    const credential = store.deviceCredential(
      store.sessionFromToken(result.token),
      result.device?.hostId,
    )
    sendJson(res, 200, {
      ok: true,
      token: result.token,
      account: result.account,
      device: result.device,
      credential: credential ? { ...credential, gatewayUrl: originFor(req), publicUrl: publicUrlFor(req, credential.hostId) } : null,
    })
    return
  }

  if (pathname === '/api/auth/login' && method === 'POST') {
    const body = await readJsonBody(req)
    const result = store.login({ email: body.email, password: body.password })
    const account = store.sessionFromToken(result.token)
    const credential = store.deviceCredential(account, result.device?.hostId)
    sendJson(res, 200, {
      ok: true,
      token: result.token,
      account: result.account,
      device: result.device,
      credential: credential ? { ...credential, gatewayUrl: originFor(req), publicUrl: publicUrlFor(req, credential.hostId) } : null,
    })
    return
  }

  if (pathname === '/api/auth/logout' && method === 'POST') {
    store.logout(bearer(req))
    sendJson(res, 200, { ok: true })
    return
  }

  if (pathname === '/api/auth/me' && method === 'GET') {
    const account = requireAccount(req)
    sendJson(res, 200, { ok: true, account: store.publicAccount(account) })
    return
  }

  if (pathname === '/api/devices' && method === 'GET') {
    const account = requireAccount(req)
    sendJson(res, 200, { ok: true, devices: store.publicAccount(account).devices })
    return
  }

  if (pathname === '/api/devices' && method === 'POST') {
    const account = requireAccount(req)
    const body = await readJsonBody(req)
    const device = store.createDevice(account, body.label ?? null)
    sendJson(res, 200, { ok: true, device })
    return
  }

  const deviceMatch = /^\/api\/devices\/([^/]+)(?:\/(credential|rotate))?$/u.exec(pathname)
  if (deviceMatch) {
    const account = requireAccount(req)
    const hostId = decodeURIComponent(deviceMatch[1])
    const action = deviceMatch[2] || ''
    if (action === 'credential' && method === 'GET') {
      const credential = store.deviceCredential(account, hostId)
      if (!credential) { sendJson(res, 404, { ok: false, error: '设备不存在' }); return }
      sendJson(res, 200, {
        ok: true,
        device: { ...credential, gatewayUrl: originFor(req), publicUrl: publicUrlFor(req, hostId) },
      })
      return
    }
    if (action === 'rotate' && method === 'POST') {
      sendJson(res, 200, { ok: true, device: store.rotateDevice(account, hostId) })
      return
    }
    if (!action && method === 'DELETE') {
      store.removeDevice(account, hostId)
      sendJson(res, 200, { ok: true })
      return
    }
  }

  // 公网入口：/<hostId>/...（首个路径段即节点 id）
  const parts = pathname.split('/').filter(Boolean)
  const hostId = parts[0]
  if (hostId && HOST_ID_RE.test(hostId)) {
    const entry = store.lookupPublicHost(hostId)
    if (!entry) {
      sendJson(res, 404, { error: 'missing_host', hint: 'use your dedicated /<hostId>/ link' })
      return
    }
    forwardHttp({ hostId, req, res, restPath: pathname + url.search })
    return
  }

  sendJson(res, 404, { error: 'not_found', hint: 'GET /auth 登录页 · GET /healthz 健康检查' })
}

server.listen(PORT, HOST, () => {
  log('info', `relay listening on http://${HOST}:${PORT}`, {
    publicOrigin: PUBLIC_ORIGIN || '(from request host)',
    dataDir: DATA_DIR,
    allowRegister: ALLOW_REGISTER,
    accounts: store.accountCount(),
  })
})

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    log('info', `shutting down (${signal})`)
    for (const lanes of agents.values()) {
      for (const ws of Object.values(lanes)) {
        try { ws?.close(1001, 'relay shutting down') } catch {}
      }
    }
    server.close(() => process.exit(0))
    setTimeout(() => process.exit(0), 1500).unref?.()
  })
}
