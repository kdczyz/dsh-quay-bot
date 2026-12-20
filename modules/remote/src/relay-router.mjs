/**
 * 多域名容灾路由与四级传输路径选路器：
 *   LAN → P2P (WebRTC) → TURN → Relay
 *
 * 内置主中继域名与 8 个备用域名，支持：
 *   - GET /api/v1/routing/hosts/{id} 动态网关发现（5 分钟缓存，1013/失败立即失效重查）；
 *   - 多域名 /healthz 并发竞速探测与自动故障转移；
 *   - 严格校验 HTTP 白名单（httpServerAllowlist），兼容代理 env。
 */
import { fetchWithProxy, isHttpOriginAllowed } from './net-policy.mjs'

export const PRIMARY_RELAY_URL = 'https://quaybot.cc.cd'

export const BACKUP_RELAY_URLS = Object.freeze([
  'https://quay.us.ci',
  'https://quay.bot.cd',
  'https://quay.new.tg',
  'https://quay.ccwu.cc',
  'https://quay.kz.ci',
  'https://quay.xyz.ci',
  'https://quay.pc.ci',
  'https://quay.nl0.net',
])

export const ALL_RELAY_URLS = Object.freeze([PRIMARY_RELAY_URL, ...BACKUP_RELAY_URLS])

export const TRANSPORT_TIERS = Object.freeze(['lan', 'p2p', 'turn', 'relay'])

const ROUTING_CACHE_TTL_MS = 5 * 60 * 1000
const routingCache = new Map()

function cleanBaseUrl(raw) {
  return String(raw || '').trim().replace(/\/+$/u, '')
}

export function invalidateRoutingCache(hostId = null) {
  if (!hostId) {
    routingCache.clear()
    return
  }
  const suffix = `::${String(hostId).trim().toLowerCase()}`
  for (const key of routingCache.keys()) {
    if (key.endsWith(suffix)) routingCache.delete(key)
  }
}

/**
 * 动态查询目标 Host 对应的最优中继网关：`GET /api/v1/routing/hosts/{hostId}`。
 * 成功结果缓存 5 分钟（命中不续期）；服务端返回 1013 或建连失败时调用 invalidateRoutingCache。
 */
export async function discoverHostGateway({
  serverUrl = PRIMARY_RELAY_URL,
  hostId,
  authHeader = '',
  allowlist = undefined,
  env = process.env,
  timeoutMs = 3_500,
} = {}) {
  const base = cleanBaseUrl(serverUrl)
  const id = String(hostId || '').trim()
  if (!id) throw new Error('hostId 不能为空')
  const cacheKey = `${base}::${id.toLowerCase()}`
  const cached = routingCache.get(cacheKey)
  if (cached && cached.expiresAt > Date.now()) {
    return { ...cached.value, cached: true }
  }
  const url = `${base}/api/v1/routing/hosts/${encodeURIComponent(id)}`
  if (!isHttpOriginAllowed(url, allowlist, env)) {
    throw new Error(`不允许的明文 HTTP 路由发现地址: ${base}`)
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetchWithProxy(url, {
      method: 'GET',
      headers: {
        accept: 'application/json',
        ...(authHeader ? { authorization: authHeader } : {}),
      },
      signal: controller.signal,
    }, { env, timeoutMs })
    if (!res.ok) {
      throw new Error(`routing discovery HTTP ${res.status}`)
    }
    const data = await res.json()
    const apiUrl = cleanBaseUrl(data?.apiUrl || data?.gatewayUrl || base)
    const wsUrl = String(data?.wsUrl || '').trim() || `${apiUrl.replace(/^http/i, 'ws')}/ws/v1/connect`
    if (!isHttpOriginAllowed(apiUrl, allowlist, env) || !isHttpOriginAllowed(wsUrl, allowlist, env)) {
      throw new Error(`网关下发的跨站地址未通过安全策略校验: ${apiUrl}`)
    }
    const value = {
      ok: true,
      hostId: id,
      gatewayId: String(data?.gatewayId || 'self'),
      apiUrl,
      wsUrl,
      fallbacks: Array.isArray(data?.fallbacks)
        ? data.fallbacks.map(cleanBaseUrl).filter((u) => u && isHttpOriginAllowed(u, allowlist, env))
        : [],
      turnAvailable: Boolean(data?.turnAvailable),
      cached: false,
    }
    const ttlMs = Math.max(10_000, Math.min(ROUTING_CACHE_TTL_MS, Number(data?.ttlMs || ROUTING_CACHE_TTL_MS)))
    routingCache.set(cacheKey, { value, expiresAt: Date.now() + ttlMs })
    return value
  } finally {
    clearTimeout(timer)
  }
}

/**
 * 并发探测候选域名池 `/healthz`，返回最快可达的中继域名（优先 preferred）。
 */
export async function selectReachableRelay({
  candidates = ALL_RELAY_URLS,
  preferred = PRIMARY_RELAY_URL,
  allowlist = undefined,
  env = process.env,
  timeoutMs = 2_500,
} = {}) {
  const ordered = [...new Set([preferred, ...candidates].map(cleanBaseUrl).filter(Boolean))]
    .filter((u) => {
      try {
        return isHttpOriginAllowed(u, allowlist, env)
      } catch {
        return false
      }
    })
  if (ordered.length === 0) {
    throw new Error('无可用的中继候选地址')
  }

  const probeOne = async (baseUrl) => {
    const t0 = Date.now()
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const res = await fetchWithProxy(`${baseUrl}/healthz`, {
        method: 'GET',
        signal: controller.signal,
        headers: { accept: 'application/json,text/plain' },
      }, { env, timeoutMs })
      if (!res.ok) return null
      return { url: baseUrl, rttMs: Date.now() - t0 }
    } catch {
      return null
    } finally {
      clearTimeout(timer)
    }
  }

  // 先快速探测首选域名（不打扰其他备用域名）
  const firstHit = await probeOne(ordered[0])
  if (firstHit) return { ...firstHit, fallbackUsed: false, attempts: 1 }

  // 首选不可达时并发竞速探测其余候选
  const rest = ordered.slice(1)
  if (rest.length === 0) {
    throw new Error(`所有中继地址均不可达（已探测 ${ordered.join(', ')}）`)
  }
  const results = await Promise.all(rest.map(probeOne))
  const healthy = results.filter(Boolean).sort((a, b) => a.rttMs - b.rttMs)
  if (healthy.length === 0) {
    throw new Error(`所有 ${ordered.length} 个中继地址均不可达`)
  }
  return { ...healthy[0], fallbackUsed: true, attempts: ordered.length }
}

/**
 * 四级传输路径决策计划：LAN → P2P (WebRTC) → TURN → Relay。
 */
export function buildTransportPlan({
  lanAvailable = false,
  lanCandidates = [],
  webrtcEnabled = true,
  forceRelay = false,
  stunUrls = [],
  turnUrls = [],
  relayUrl = PRIMARY_RELAY_URL,
  relayFallbacks = BACKUP_RELAY_URLS,
} = {}) {
  const steps = []
  if (!forceRelay && lanAvailable && Array.isArray(lanCandidates) && lanCandidates.length > 0) {
    steps.push({ tier: 'lan', targets: lanCandidates.slice(), encrypted: true, priority: 1 })
  }
  if (!forceRelay && webrtcEnabled) {
    steps.push({
      tier: 'p2p',
      iceServers: stunUrls.length > 0 ? [{ urls: stunUrls }] : [],
      iceTransportPolicy: 'all',
      encrypted: true,
      priority: 2,
    })
    if (Array.isArray(turnUrls) && turnUrls.length > 0) {
      steps.push({
        tier: 'turn',
        iceServers: [{ urls: turnUrls }],
        iceTransportPolicy: 'relay',
        encrypted: true,
        priority: 3,
      })
    }
  }
  steps.push({
    tier: 'relay',
    primary: cleanBaseUrl(relayUrl),
    fallbacks: relayFallbacks.map(cleanBaseUrl).filter((u) => u && u !== cleanBaseUrl(relayUrl)),
    encrypted: true,
    priority: 4,
  })
  return { tiers: steps.map((s) => s.tier), steps }
}
