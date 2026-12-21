/**
 * 宿主机（Node）真实 WebRTC P2P / TURN DataChannel 传输层（基于纯 JS `werift`）。
 *
 * 设计原则：
 *   - 零原生 C++ addon 依赖，跨 macOS / Linux x64 / Linux ARM64 / Windows 稳定运行；
 *   - 仅搬运不透明 E2EE 密文二进制帧，ordered: true，标签固定 "dsh"；
 *   - 与服务端 `/api/v1/turn/credentials` 和 `/api/v1/webrtc/signal` 严格对齐；
 *   - 任何协商/ICE 失败自动清理并上抛，由上层无缝回退至 3 通道 WS Relay。
 */
import { RTCPeerConnection } from 'werift'
import { fetchWithProxy } from './net-policy.mjs'

export const DATA_CHANNEL_LABEL = 'dsh'

function normalizeIceServers(rawServers = []) {
  if (!Array.isArray(rawServers)) return []
  const out = []
  for (const s of rawServers) {
    if (!s || !s.urls) continue
    const urls = Array.isArray(s.urls) ? s.urls.filter(Boolean) : [String(s.urls)]
    if (urls.length === 0) continue
    const entry = { urls: urls.length === 1 ? urls[0] : urls }
    if (s.username) entry.username = String(s.username)
    if (s.credential) entry.credential = String(s.credential)
    out.push(entry)
  }
  return out
}

export async function fetchTurnIceServers({
  baseUrl,
  hostId = '',
  headers = {},
  env = process.env,
  timeoutMs = 5_000,
} = {}) {
  const clean = String(baseUrl || '').replace(/\/+$/u, '')
  const qs = hostId ? `?hostId=${encodeURIComponent(hostId)}` : ''
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetchWithProxy(`${clean}/api/v1/turn/credentials${qs}`, {
      method: 'GET',
      headers: { accept: 'application/json', ...headers },
      signal: controller.signal,
    }, { env, timeoutMs })
    if (!res.ok) return []
    const data = await res.json()
    return normalizeIceServers(data?.iceServers || [])
  } catch {
    return []
  } finally {
    clearTimeout(timer)
  }
}

export async function postWebrtcSignal({
  baseUrl,
  signal,
  headers = {},
  env = process.env,
  timeoutMs = 5_000,
} = {}) {
  const clean = String(baseUrl || '').replace(/\/+$/u, '')
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetchWithProxy(`${clean}/api/v1/webrtc/signal`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(signal),
      signal: controller.signal,
    }, { env, timeoutMs })
    return res.ok
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

export async function pollWebrtcSignals({
  baseUrl,
  hostId,
  connectionId = '',
  headers = {},
  env = process.env,
  timeoutMs = 5_000,
} = {}) {
  const clean = String(baseUrl || '').replace(/\/+$/u, '')
  const params = new URLSearchParams({ hostId: String(hostId || '') })
  if (connectionId) params.set('connectionId', String(connectionId))
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetchWithProxy(`${clean}/api/v1/webrtc/signal?${params.toString()}`, {
      method: 'GET',
      headers: { accept: 'application/json', ...headers },
      signal: controller.signal,
    }, { env, timeoutMs })
    if (!res.ok) return []
    const data = await res.json()
    return Array.isArray(data?.signals) ? data.signals : []
  } catch {
    return []
  } finally {
    clearTimeout(timer)
  }
}

/**
 * 创建一组用于 Host（Answer 端）或 Client（Offer 端）的 WebRTC DataChannel 会话。
 */
export function createWebRtcSession({
  role = 'host',
  iceServers = [],
  iceTransportPolicy = 'all',
  onIceCandidate = () => {},
  onMessage = () => {},
  onOpen = () => {},
  onClose = () => {},
} = {}) {
  const pc = new RTCPeerConnection({
    iceServers: normalizeIceServers(iceServers),
    iceTransportPolicy: iceTransportPolicy === 'relay' ? 'relay' : 'all',
  })

  let channel = null
  let closed = false

  const close = async () => {
    if (closed) return
    closed = true
    try { channel?.close?.() } catch {}
    try { await pc.close() } catch {}
    onClose()
  }

  const bindChannel = (dc) => {
    channel = dc
    dc.binaryType = 'arraybuffer'
    dc.onopen = () => onOpen(dc)
    dc.onclose = () => { if (!closed) void close() }
    dc.onmessage = (evt) => {
      const data = evt?.data
      if (data instanceof ArrayBuffer) onMessage(Buffer.from(data))
      else if (ArrayBuffer.isView(data)) onMessage(Buffer.from(data.buffer, data.byteOffset, data.byteLength))
      else if (typeof data === 'string') onMessage(Buffer.from(data, 'utf8'))
    }
  }

  pc.onicecandidate = (evt) => {
    if (evt?.candidate) {
      onIceCandidate({
        candidate: evt.candidate.candidate,
        sdpMid: evt.candidate.sdpMid ?? '0',
        sdpMLineIndex: evt.candidate.sdpMLineIndex ?? 0,
      })
    }
  }

  pc.onconnectionstatechange = () => {
    const state = pc.connectionState
    if (state === 'failed' || state === 'closed') {
      void close()
    }
  }

  if (role === 'client') {
    const dc = pc.createDataChannel(DATA_CHANNEL_LABEL, { ordered: true })
    bindChannel(dc)
  } else {
    pc.ondatachannel = (evt) => {
      if (evt?.channel?.label === DATA_CHANNEL_LABEL || !channel) {
        bindChannel(evt.channel)
      }
    }
  }

  return {
    pc,
    async createOfferSdp() {
      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)
      return pc.localDescription?.sdp || offer.sdp
    },
    async acceptOfferAndCreateAnswer(offerSdp) {
      await pc.setRemoteDescription({ type: 'offer', sdp: offerSdp })
      const answer = await pc.createAnswer()
      await pc.setLocalDescription(answer)
      return pc.localDescription?.sdp || answer.sdp
    },
    async acceptAnswerSdp(answerSdp) {
      await pc.setRemoteDescription({ type: 'answer', sdp: answerSdp })
    },
    async addIceCandidate(candidate) {
      if (!candidate || !candidate.candidate) return
      await pc.addIceCandidate(candidate)
    },
    send(payload) {
      if (!channel || channel.readyState !== 'open') return false
      const buf = Buffer.isBuffer(payload) ? payload : Buffer.from(payload)
      channel.send(buf)
      return true
    },
    isOpen() {
      return Boolean(channel && channel.readyState === 'open')
    },
    close,
  }
}

/**
 * 宿主机侧轮询信令队列并自动应答 WebRTC P2P/TURN 连接请求。
 */
export function startHostWebRtcResponder({
  baseUrl,
  getBaseUrl = null,
  hostId,
  agentSecret,
  onChannelOpen = () => {},
  onChannelMessage = () => {},
  pollIntervalMs = 2_000,
  env = process.env,
} = {}) {
  const resolveBaseUrl = () => String((typeof getBaseUrl === 'function' ? getBaseUrl() : baseUrl) || baseUrl || '').trim()
  const headers = {
    'x-agent-host-id': String(hostId || ''),
    'x-agent-secret': String(agentSecret || ''),
  }
  const sessions = new Map()
  let stopped = false

  const loop = async () => {
    while (!stopped) {
      const currentBaseUrl = resolveBaseUrl()
      if (!currentBaseUrl) {
        await new Promise((r) => setTimeout(r, pollIntervalMs))
        continue
      }
      try {
        const signals = await pollWebrtcSignals({ baseUrl: currentBaseUrl, hostId, headers, env })
        for (const sig of signals) {
          const cid = String(sig.connectionId || '')
          if (!cid) continue
          if (sig.type === 'offer' && sig.sdp) {
            const old = sessions.get(cid)
            if (old) await old.close()
            const iceServers = await fetchTurnIceServers({ baseUrl: currentBaseUrl, hostId, headers, env })
            const sess = createWebRtcSession({
              role: 'host',
              iceServers,
              onIceCandidate: (candidate) => {
                void postWebrtcSignal({
                  baseUrl: resolveBaseUrl(),
                  headers,
                  env,
                  signal: { type: 'ice', hostId, connectionId: cid, targetRole: 'client', candidate },
                })
              },
              onOpen: () => onChannelOpen(cid, sess),
              onMessage: (buf) => onChannelMessage(cid, buf, sess),
              onClose: () => { sessions.delete(cid) },
            })
            sessions.set(cid, sess)
            const answerSdp = await sess.acceptOfferAndCreateAnswer(sig.sdp)
            await postWebrtcSignal({
              baseUrl: resolveBaseUrl(),
              headers,
              env,
              signal: { type: 'answer', hostId, connectionId: cid, targetRole: 'client', sdp: answerSdp },
            })
          } else if (sig.type === 'ice' && sig.candidate) {
            const sess = sessions.get(cid)
            if (sess) await sess.addIceCandidate(sig.candidate).catch(() => {})
          } else if (sig.type === 'close') {
            const sess = sessions.get(cid)
            if (sess) {
              sessions.delete(cid)
              await sess.close()
            }
          }
        }
      } catch {}
      if (stopped) break
      await new Promise((r) => setTimeout(r, pollIntervalMs))
    }
  }

  void loop()
  return {
    stop: async () => {
      stopped = true
      for (const s of [...sessions.values()]) await s.close()
      sessions.clear()
    },
    activeCount: () => sessions.size,
  }
}
