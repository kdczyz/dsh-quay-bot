#!/usr/bin/env node
/**
 * DSH Gateway Agent — 本机反向连接客户端（对接中心 Cloudflare Worker 中转）
 *
 * 工作流：
 *   1. 读取 <home>/state/gateway-identity.json（hostId + secret + gatewayUrl，0600 权限，secret 不进命令行）；
 *   2. 主动连接 wss://<gateway>/agent/<hostId>（携带 X-Agent-Secret 鉴权头）；
 *   3. 收到 HTTP 请求（req / req-start..end）转发到本机 127.0.0.1:<localPort>，
 *      小响应单帧 Base64 回传，大响应（>384KB，如 844KB client.js）与 SSE/E2E 流自动走分块流式回传；
 *   4. 收到 ws-open 后使用 connectWebSocket 连接本机 relay，建连前到达的 ws-frame 全部排队不丢首帧，
 *      同时无损支持文本帧与二进制帧（/api/remote.mux、/__dsh/ws、/gw/ws/*）；
 *   5. 每 25s 发 "ping" 触发 Worker Hibernation Auto-Response "pong" 保活，断线指数退避重连，
 *      被同 hostId 新实例顶替（4000 replaced）时干净退出防互踢。
 */
import http from 'node:http'
import { mkdirSync, readFileSync, writeFileSync, renameSync, chmodSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { connectWebSocket } from './ws.mjs'

const CHUNK_BYTES = 384 * 1024
const HEARTBEAT_INTERVAL_MS = 25_000
const HEARTBEAT_TIMEOUT_MS = 55_000
const MAX_WS_QUEUE = 512
const MAX_REQ_BODY_BYTES = 64 * 1024 * 1024

function stripGatewayRoutingCookie(cookieHeader) {
  if (!cookieHeader || typeof cookieHeader !== 'string') return ''
  return cookieHeader
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s && !s.startsWith('dsh-auth-gw-host=') && !s.startsWith('dsh_gw_host='))
    .join('; ')
}

function toWssAgentUrl(gatewayUrl, hostId) {
  const parsed = new URL(gatewayUrl)
  const proto = parsed.protocol === 'http:' || parsed.protocol === 'ws:' ? 'ws:' : 'wss:'
  return `${proto}//${parsed.host}/agent/${encodeURIComponent(hostId)}`
}

function writeJsonAtomicSync(filePath, payload) {
  try {
    mkdirSync(dirname(filePath), { recursive: true })
    const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`
    writeFileSync(tmp, `${JSON.stringify(payload, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
    if (process.platform !== 'win32') {
      try { chmodSync(tmp, 0o600) } catch {}
    }
    renameSync(tmp, filePath)
  } catch {}
}

function sanitizeResponseHeaders(headers) {
  const out = {}
  for (const [k, v] of Object.entries(headers || {})) {
    if (v === undefined) continue
    const lower = k.toLowerCase()
    if (lower === 'transfer-encoding' || lower === 'connection' || lower === 'keep-alive') continue
    out[lower] = v
  }
  return out
}

function shouldStreamImmediately(headers) {
  const ct = String(headers?.['content-type'] || '').toLowerCase()
  return ct.includes('text/event-stream') || ct.includes('application/octet-stream')
}

export function createGatewayAgent({
  gatewayUrl,
  hostId,
  secret,
  localHost = '127.0.0.1',
  localPort = 44691,
  statusPath = null,
  logger = console,
} = {}) {
  if (!gatewayUrl || !hostId || !secret) {
    throw new Error('gatewayUrl, hostId, secret are required')
  }

  const wssUrl = toWssAgentUrl(gatewayUrl, hostId)
  const bridges = new Map() // id -> { ws, queue, open, closed }
  const incomingReqs = new Map() // id -> { method, path, headers, chunks, totalBytes }

  let stopped = false
  let tunnelWs = null
  let reconnectTimer = null
  let heartbeatTimer = null
  let backoffMs = 1000
  let reconnects = 0
  let lastPongAt = 0
  let connectedAt = null
  let lastError = null

  const writeStatus = (state) => {
    if (!statusPath) return
    writeJsonAtomicSync(statusPath, {
      pid: process.pid,
      hostId,
      gatewayUrl,
      wssUrl,
      localPort,
      state,
      connected: state === 'connected',
      connectedAt,
      lastError,
      reconnects,
      updatedAt: new Date().toISOString(),
    })
  }

  const sendJson = (ws, obj) => {
    if (!ws || ws.closed) return false
    return ws.sendText(JSON.stringify(obj))
  }

  const forwardHttpRequest = (ws, { id, method, path, headers: rawHeaders, bodyBuf }) => {
    const headers = { ...(rawHeaders || {}) }
    const originalHost = headers['x-forwarded-host'] || headers.host || ''
    delete headers.host
    delete headers['content-length']
    delete headers['transfer-encoding']
    delete headers.connection
    if (originalHost && !headers['x-forwarded-host']) headers['x-forwarded-host'] = originalHost
    if (!headers['x-forwarded-proto']) headers['x-forwarded-proto'] = 'https'
    if (headers.cookie) {
      const cleaned = stripGatewayRoutingCookie(headers.cookie)
      if (cleaned) headers.cookie = cleaned
      else delete headers.cookie
    }

    let reqPath = path || '/'
    if (reqPath === `/${hostId}` || reqPath.startsWith(`/${hostId}/`)) {
      reqPath = reqPath.slice(hostId.length + 1) || '/'
    }

    const req = http.request(
      {
        host: localHost,
        port: localPort,
        method: method || 'GET',
        path: reqPath,
        headers,
      },
      (res) => {
        const status = res.statusCode || 200
        const outHeaders = sanitizeResponseHeaders(res.headers)
        const streamNow = shouldStreamImmediately(outHeaders)
        let streaming = false
        let buffered = []
        let bufferedLen = 0

        const sendChunked = (buf) => {
          for (let off = 0; off < buf.length; off += CHUNK_BYTES) {
            const slice = buf.subarray(off, Math.min(off + CHUNK_BYTES, buf.length))
            sendJson(ws, { type: 'res-chunk', id, dataB64: slice.toString('base64') })
          }
        }

        const startStream = () => {
          if (streaming) return
          streaming = true
          sendJson(ws, { type: 'res-start', id, status, headers: outHeaders })
          if (buffered.length > 0) {
            sendChunked(Buffer.concat(buffered))
            buffered = []
            bufferedLen = 0
          }
        }

        if (streamNow) startStream()

        res.on('data', (chunk) => {
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
          if (streaming) {
            sendChunked(buf)
          } else {
            buffered.push(buf)
            bufferedLen += buf.length
            if (bufferedLen > CHUNK_BYTES) startStream()
          }
        })

        res.on('end', () => {
          if (streaming) {
            sendJson(ws, { type: 'res-end', id })
          } else {
            const total = buffered.length > 0 ? Buffer.concat(buffered) : Buffer.alloc(0)
            sendJson(ws, {
              type: 'res',
              id,
              status,
              headers: outHeaders,
              bodyB64: total.length > 0 ? total.toString('base64') : '',
            })
          }
        })

        res.on('error', (err) => {
          if (streaming) {
            sendJson(ws, { type: 'res-end', id, error: String(err?.message || err) })
          } else {
            sendJson(ws, {
              type: 'res',
              id,
              status: 502,
              headers: { 'content-type': 'text/plain; charset=utf-8' },
              bodyB64: Buffer.from(`origin stream error: ${String(err?.message || err)}`).toString('base64'),
            })
          }
        })
      },
    )

    req.on('error', (err) => {
      sendJson(ws, {
        type: 'res',
        id,
        status: 502,
        headers: { 'content-type': 'text/plain; charset=utf-8' },
        bodyB64: Buffer.from(`origin error: ${String(err?.message || err)}`).toString('base64'),
      })
    })
    req.setTimeout(120_000, () => req.destroy(new Error('origin timeout')))
    if (bodyBuf && bodyBuf.length > 0) req.end(bodyBuf)
    else req.end()
  }

  const openLocalWs = async (ws, msg) => {
    const id = msg.id
    if (!id) return
    const bridge = { ws: null, queue: [], open: false, closed: false }
    bridges.set(id, bridge)

    const hs = msg.headers || {}
    const wsHeaders = {}
    const cleanedCookie = stripGatewayRoutingCookie(hs.cookie)
    if (cleanedCookie) wsHeaders.Cookie = cleanedCookie
    const originalHost = hs['x-forwarded-host'] || hs.host || ''
    if (originalHost) wsHeaders['X-Forwarded-Host'] = originalHost
    wsHeaders['X-Forwarded-Proto'] = hs['x-forwarded-proto'] || 'https'
    if (hs.origin) wsHeaders.Origin = hs.origin
    if (hs['sec-websocket-protocol']) wsHeaders['Sec-WebSocket-Protocol'] = hs['sec-websocket-protocol']
    if (hs['user-agent']) wsHeaders['User-Agent'] = hs['user-agent']

    let pathAndQuery = msg.path || '/'
    if (pathAndQuery === `/${hostId}` || pathAndQuery.startsWith(`/${hostId}/`)) {
      pathAndQuery = pathAndQuery.slice(hostId.length + 1) || '/'
    }
    const localUrl = `ws://${localHost}:${localPort}${pathAndQuery}`

    try {
      const localWs = await connectWebSocket(localUrl, { headers: wsHeaders, timeoutMs: 15_000 })
      if (bridge.closed) {
        try { localWs.close(1000, 'closed before open') } catch {}
        return
      }
      bridge.ws = localWs
      bridge.open = true

      localWs.on('message', (payload, isText) => {
        if (bridge.closed) return
        if (isText) {
          sendJson(ws, { type: 'ws-frame', id, bin: false, data: payload.toString('utf8') })
        } else {
          sendJson(ws, { type: 'ws-frame', id, bin: true, data: payload.toString('base64') })
        }
      })

      localWs.on('close', (code, reason) => {
        if (bridge.closed) return
        bridge.closed = true
        bridges.delete(id)
        sendJson(ws, { type: 'ws-close', id, code: code || 1000, reason: String(reason || '') })
      })

      localWs.on('error', (err) => {
        logger.warn?.(`[agent] local ws error ${id}: ${String(err?.message || err)}`)
      })

      // 按顺序冲刷建连期间排队的首帧，彻底避免首帧丢失导致客户端无限重连
      for (const queued of bridge.queue.splice(0)) {
        if (queued.bin) localWs.sendBinary(Buffer.from(queued.data || '', 'base64'))
        else localWs.sendText(String(queued.data ?? ''))
      }
    } catch (err) {
      bridge.closed = true
      bridges.delete(id)
      const reason = String(err?.message || err)
      logger.warn?.(`[agent] local ws connect failed ${id} (${pathAndQuery}): ${reason}`)
      sendJson(ws, { type: 'ws-close', id, code: 1011, reason: reason.slice(0, 120) })
    }
  }

  const handleTunnelMessage = (ws, payload, isText) => {
    lastPongAt = Date.now()
    if (!isText) return
    const text = payload.toString('utf8')
    if (text === 'pong') return
    let msg
    try { msg = JSON.parse(text) } catch { return }

    if (msg.type === 'req' && msg.id) {
      const bodyBuf = msg.bodyB64
        ? Buffer.from(msg.bodyB64, 'base64')
        : (msg.body ? Buffer.from(msg.body) : null)
      forwardHttpRequest(ws, {
        id: msg.id,
        method: msg.method,
        path: msg.path,
        headers: msg.headers,
        bodyBuf,
      })
      return
    }

    if (msg.type === 'req-start' && msg.id) {
      incomingReqs.set(msg.id, {
        method: msg.method,
        path: msg.path,
        headers: msg.headers,
        chunks: [],
        totalBytes: 0,
      })
      return
    }

    if (msg.type === 'req-chunk' && msg.id) {
      const entry = incomingReqs.get(msg.id)
      if (!entry) return
      const buf = msg.dataB64 ? Buffer.from(msg.dataB64, 'base64') : Buffer.alloc(0)
      entry.totalBytes += buf.length
      if (entry.totalBytes > MAX_REQ_BODY_BYTES) {
        incomingReqs.delete(msg.id)
        sendJson(ws, {
          type: 'res',
          id: msg.id,
          status: 413,
          headers: { 'content-type': 'text/plain; charset=utf-8' },
          bodyB64: Buffer.from('payload too large').toString('base64'),
        })
        return
      }
      entry.chunks.push(buf)
      return
    }

    if (msg.type === 'req-end' && msg.id) {
      const entry = incomingReqs.get(msg.id)
      if (!entry) return
      incomingReqs.delete(msg.id)
      forwardHttpRequest(ws, {
        id: msg.id,
        method: entry.method,
        path: entry.path,
        headers: entry.headers,
        bodyBuf: entry.chunks.length > 0 ? Buffer.concat(entry.chunks) : null,
      })
      return
    }

    if (msg.type === 'ws-open' && msg.id) {
      void openLocalWs(ws, msg)
      return
    }

    if (msg.type === 'ws-frame' && msg.id) {
      const bridge = bridges.get(msg.id)
      if (!bridge || bridge.closed) return
      if (!bridge.open || !bridge.ws) {
        if (bridge.queue.length < MAX_WS_QUEUE) {
          bridge.queue.push({ bin: Boolean(msg.bin), data: msg.data })
        }
        return
      }
      if (msg.bin) bridge.ws.sendBinary(Buffer.from(msg.data || '', 'base64'))
      else bridge.ws.sendText(String(msg.data ?? ''))
      return
    }

    if (msg.type === 'ws-close' && msg.id) {
      const bridge = bridges.get(msg.id)
      if (!bridge) return
      bridge.closed = true
      bridges.delete(msg.id)
      if (bridge.ws) {
        try { bridge.ws.close(msg.code || 1000, msg.reason || '') } catch {}
      }
    }
  }

  const cleanupBridges = () => {
    for (const bridge of bridges.values()) {
      bridge.closed = true
      try { bridge.ws?.close(1011, 'tunnel disconnected') } catch {}
    }
    bridges.clear()
    incomingReqs.clear()
  }

  const clearTimers = () => {
    if (heartbeatTimer) { clearInterval(heartbeatTimer); heartbeatTimer = null }
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null }
  }

  const scheduleReconnect = (delayMs) => {
    if (stopped) return
    clearTimers()
    reconnects += 1
    writeStatus('reconnecting')
    logger.log?.(`[agent] reconnecting in ${delayMs}ms (attempt #${reconnects})`)
    reconnectTimer = setTimeout(() => { void connectOnce() }, delayMs)
  }

  const connectOnce = async () => {
    if (stopped) return
    clearTimers()
    writeStatus(reconnects === 0 ? 'connecting' : 'reconnecting')
    try {
      const ws = await connectWebSocket(wssUrl, {
        headers: { 'X-Agent-Secret': secret },
        timeoutMs: 15_000,
      })
      if (stopped) {
        ws.close(1000, 'stopped')
        return
      }
      tunnelWs = ws
      backoffMs = 1000
      lastError = null
      connectedAt = new Date().toISOString()
      lastPongAt = Date.now()
      writeStatus('connected')
      logger.log?.(`[agent] connected ${wssUrl} -> ${localHost}:${localPort}`)

      ws.on('message', (payload, isText) => handleTunnelMessage(ws, payload, isText))
      ws.on('pong', () => { lastPongAt = Date.now() })

      heartbeatTimer = setInterval(() => {
        if (ws.closed) return
        if (Date.now() - lastPongAt > HEARTBEAT_TIMEOUT_MS) {
          lastError = 'heartbeat timeout'
          logger.warn?.('[agent] heartbeat timeout, reconnecting')
          ws.close(4001, 'heartbeat timeout')
          return
        }
        ws.sendText('ping')
      }, HEARTBEAT_INTERVAL_MS)

      ws.on('close', (code, reason) => {
        if (tunnelWs === ws) tunnelWs = null
        clearTimers()
        cleanupBridges()
        if (stopped) {
          writeStatus('stopped')
          return
        }
        // 同 hostId 被新实例接管，干净退出防双实例互踢死循环
        if (code === 4000) {
          lastError = 'replaced by newer agent'
          writeStatus('replaced')
          logger.log?.('[agent] replaced by newer agent instance, exiting')
          stopped = true
          return
        }
        lastError = `closed (${code}${reason ? `: ${reason}` : ''})`
        const delay = backoffMs
        backoffMs = Math.min(backoffMs * 2, 15_000)
        scheduleReconnect(delay)
      })

      ws.on('error', (err) => {
        lastError = String(err?.message || err)
        logger.error?.(`[agent] ws error: ${lastError}`)
      })
    } catch (err) {
      lastError = String(err?.message || err)
      logger.error?.(`[agent] connect failed: ${lastError}`)
      if (stopped) return
      // 密钥冲突（403）放慢重试频率避免刷屏
      const isAuthRejected = /\b403\b/.test(lastError)
      const delay = isAuthRejected ? 30_000 : backoffMs
      backoffMs = Math.min(backoffMs * 2, 15_000)
      scheduleReconnect(delay)
    }
  }

  return {
    start() {
      stopped = false
      void connectOnce()
    },
    stop() {
      stopped = true
      clearTimers()
      cleanupBridges()
      try { tunnelWs?.close(1000, 'shutdown') } catch {}
      tunnelWs = null
      writeStatus('stopped')
    },
  }
}

// 仅直接作为独立进程执行时启动 CLI
const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]
if (isMain) {
  const [rawHome, rawPort] = process.argv.slice(2)
  const HOME = (rawHome || process.env.DSH_REMOTE_HOME || '').replace(/^"|"$/g, '')
  const LOCAL_PORT = Number(rawPort || process.env.DSH_REMOTE_LOCAL_PORT || 44691)

  let identity = {}
  if (HOME) {
    try {
      identity = JSON.parse(readFileSync(join(HOME, 'state', 'gateway-identity.json'), 'utf8'))
    } catch {}
  }

  const gatewayUrl = (process.env.DSH_GATEWAY_URL || identity.gatewayUrl || '').trim()
  const hostId = (process.env.DSH_GATEWAY_HOST_ID || identity.hostId || '').trim()
  const secret = (process.env.DSH_GATEWAY_SECRET || identity.secret || '').trim()
  const statusPath = HOME ? join(HOME, 'state', 'gateway-agent-status.json') : null

  if (!gatewayUrl || !hostId || !secret) {
    console.error('usage: gateway-agent.mjs <home> [localPort] (missing gateway-identity.json)')
    process.exit(2)
  }

  const agent = createGatewayAgent({ gatewayUrl, hostId, secret, localPort: LOCAL_PORT, statusPath })
  process.on('SIGTERM', () => { agent.stop(); process.exit(0) })
  process.on('SIGINT', () => { agent.stop(); process.exit(0) })
  agent.start()
}
