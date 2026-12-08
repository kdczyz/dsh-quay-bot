/**
 * Supervisor：把 KeyRing / SessionStore / Upstream / Edge / Tunnel 串成一条链路，并负责：
 *   - 上游 launch token 与 cookie 的自动续期；
 *   - 对外 PSK 的定时轮换 + 向在线会话推送新密钥；
 *   - 隧道 URL 变化后重新生成链接；
 *   - 运行态落盘（runtime.json / link.txt）与优雅退出。
 */
import { existsSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { assertConfig } from './config.mjs'
import { KeyRing, keyRingPath } from './keys.mjs'
import { SessionStore } from './sessions.mjs'
import { Upstream } from './upstream.mjs'
import { createEdge } from './proxy.mjs'
import { ConnectPassword } from './password.mjs'
import { CredentialStore } from './credentials.mjs'
import { Tunnel } from './tunnel.mjs'
import { ensureDir, httpRequest, readJson, writeJsonAtomic } from './util.mjs'

export async function startSupervisor({ config, logger, registerSignals = true }) {
  assertConfig(config)
  ensureDir(config.stateDir)
  ensureDir(config.logs.dir)

  const runtimePath = join(config.stateDir, 'runtime.json')
  const linkPath = join(config.home, 'link.txt')

  const keys = new KeyRing({
    statePath: keyRingPath(config.stateDir),
    logger,
    rotateHours: config.tokens.rotateHours,
    graceMinutes: config.tokens.graceMinutes,
    relayRotateHours: config.e2e.relayKeyRotateHours,
  })

  const sessions = new SessionStore({
    ttlMs: config.e2e.sessionTtlHours * 3_600_000,
    challengeTtlMs: config.e2e.handshakeTtlSeconds * 1_000,
    logger,
  })

  const upstream = new Upstream({ config, logger })
  await upstream.start()
  const upstreamReady = await upstream.waitReady({ timeoutMs: 20_000 })
  if (!upstreamReady) logger.warn('upstream not ready yet; relay will keep retrying', { log: config.upstream.log })

  const connectPassword = new ConnectPassword({
    stateDir: config.stateDir,
    configPassword: config.proxy?.connectPassword ?? null,
    logger,
  })

  const credentials = new CredentialStore({
    stateDir: config.stateDir,
    logger,
  })

  const edge = createEdge({ config, keys, sessions, upstream, logger, connectPassword, credentials })
  const address = await edge.listen()
  logger.info('relay listening', { address: `${address.address}:${String(address.port)}` })

  const runtime = {
    pid: process.pid,
    inProcess: !registerSignals,
    startedAt: new Date().toISOString(),
    version: 1,
    listen: { host: config.listen.host, port: address.port },
    publicUrl: null,
    link: null,
    appLink: null,
    tunnel: null,
    pskKid: keys.activePsk()?.kid ?? null,
    tunnelId: keys.tunnelId,
    fingerprint: keys.fingerprint(),
    e2eStrict: Boolean(config.e2e.strict),
  }

  const persist = () => {
    const link = runtime.publicUrl ? keys.link(runtime.publicUrl) : null
    runtime.link = link
    runtime.pskKid = keys.activePsk()?.kid ?? null
    runtime.tunnelId = keys.tunnelId
    runtime.fingerprint = keys.fingerprint()
    runtime.e2eStrict = Boolean(config.e2e.strict)
    runtime.tunnel = tunnel.status()
    // App 直连通道只在非严格模式且显式开启时暴露；token 长期复用，避免已连接设备失效
    runtime.appLink = config.proxy.appBridge && !runtime.e2eStrict && runtime.publicUrl ? keys.appLink(runtime.publicUrl) : null
    // 口令已改为零知识校验器落盘，明文密码不再可读：深链只保留隧道地址，密码由手机端本地派生
    const secret = connectPassword.plaintext()
    runtime.connectLink = runtime.publicUrl && secret
      ? `${String(runtime.publicUrl).replace(/\/+$/u, '')}/__dsh/connect?password=${encodeURIComponent(secret)}`
      : null
    runtime.connectEnabled = connectPassword.enabled()
    writeJsonAtomic(runtimePath, runtime)
    if (link) {
      writeFileSync(linkPath, `${link}\n`, { mode: 0o600 })
    } else if (existsSync(linkPath)) {
      try { rmSync(linkPath, { force: true }) } catch {}
    }
  }

  const tunnel = new Tunnel({
    config,
    logger,
    onUrl: (url) => {
      runtime.publicUrl = url
      persist()
      logger.info('public endpoint ready', { url, link: runtime.link })
    },
    onState: (state) => {
      runtime.tunnelState = state
      // 隧道断开 / 退避且当前无有效公网地址时，立即清空旧 publicUrl，避免继续暴露已失效的缓存链接
      if (state !== 'running' && state !== 'disabled' && !tunnel.currentUrl) {
        runtime.publicUrl = null
      }
      persist()
    },
  })

  let rotationTimer = null
  let keyringWatchTimer = null
  let renewTimer = null

  const syncKeyringChanges = ({ checkScheduled = false } = {}) => {
    const prevTunnelId = runtime.tunnelId
    keys.reload()
    const currentTunnelId = keys.tunnelId
    if (prevTunnelId && currentTunnelId !== prevTunnelId) {
      const revoked = edge.revokeE2eSessions?.({ tunnelId: prevTunnelId, reason: 'tunnel rotated' }) ?? 0
      const revokedCreds = credentials.revokeByTunnel(prevTunnelId)
      runtime.tunnelId = currentTunnelId
      runtime.fingerprint = keys.fingerprint()
      persist()
      logger.info('tunnel identity changed', { prevTunnelId, currentTunnelId, revokedSessions: revoked, revokedCreds })
    }
    // 监听 config.json 中 e2e.strict 热切换（1.5s 内即刻生效，无需重启 relay）
    const cfgPath = config.configPath || join(config.home, 'config.json')
    if (existsSync(cfgPath)) {
      const latestCfg = readJson(cfgPath, null)
      if (latestCfg && typeof latestCfg.e2e?.strict === 'boolean' && latestCfg.e2e.strict !== Boolean(config.e2e.strict)) {
        config.e2e.strict = latestCfg.e2e.strict
        const revokedPlain = config.e2e.strict ? (edge.revokePlainSessions?.() ?? 0) : 0
        persist()
        logger.info('e2e strict mode changed', { strict: config.e2e.strict, revokedPlain })
      }
    }
    // 连接密码由 CLI 写入 0600 文件且只存 PBKDF2 校验器，明文不可读：深链不携带密码
    const secret = connectPassword.plaintext()
    const nextConnectLink = runtime.publicUrl && secret
      ? `${String(runtime.publicUrl).replace(/\/+$/u, '')}/__dsh/connect?password=${encodeURIComponent(secret)}`
      : null
    const connectChanged = nextConnectLink !== runtime.connectLink || connectPassword.enabled() !== runtime.connectEnabled
    if (connectChanged) {
      runtime.connectLink = nextConnectLink
      runtime.connectEnabled = connectPassword.enabled()
      // 密码变更即吊销旧的明文 connect 会话与密码模式 E2E 会话，防止已泄露旧密码的会话继续可用
      const revokedPlain = edge.revokePlainSessions?.('connect') ?? 0
      const revokedE2e = edge.revokeE2eSessions?.({ authMode: 'password', reason: 'password changed' }) ?? 0
      persist()
      logger.info('connect password changed', { enabled: runtime.connectEnabled, revokedPlain, revokedE2e })
    }
    // 与 persist() 共用同一判定：严格零知识模式下 App 直连通道关闭，nextAppLink 恒为 null，
    // 绝不能再拿 keys.appLink() 与 runtime.appLink(null) 比较——否则每 1.5s 触发一次
    // 「app link rotated」并反复吊销明文会话（曾导致 runtime.json 高频重写、已连接设备被踢）。
    const nextAppLink = (config.proxy.appBridge && !runtime.e2eStrict && runtime.publicUrl)
      ? keys.appLink(runtime.publicUrl)
      : null
    if (nextAppLink !== runtime.appLink) {
      const revoked = nextAppLink
        ? (edge.revokePlainSessions?.('app', { keepToken: keys.appToken() }) ?? 0)
        : 0
      runtime.appLink = nextAppLink
      persist()
      if (nextAppLink) logger.info('app link rotated', { appLink: nextAppLink, revokedSessions: revoked })
    }
    const next = checkScheduled ? keys.rotatePsk() : keys.activePsk()
    if (next && next.kid !== runtime.pskKid) {
      // 推送新 PSK：WS 在线会话立即收到，HTTP 会话在下一次响应元数据里收到
      for (const session of sessions.all()) {
        sessions.setRenewal(session, next)
        edge.pushRenewal(session, { kid: next.kid, psk: next.psk })
      }
      persist()
      logger.info('psk rotated and pushed', { kid: next.kid, sessions: sessions.size })
    }
    if (checkScheduled) {
      keys.rotateRelayIdentityIfDue()
    }
  }

  const startRotation = () => {
    // 轻量 mtime 监听：外部或 Host 进程内轮换 keyring.json 后 1.5s 内即刻装载并吊销旧会话，不再苦等 60s
    keyringWatchTimer = setInterval(() => {
      try {
        syncKeyringChanges({ checkScheduled: false })
      } catch (error) {
        logger.error('keyring watch failed', { error: String(error?.message ?? error) })
      }
    }, 1_500)
    keyringWatchTimer.unref?.()

    rotationTimer = setInterval(() => {
      try {
        syncKeyringChanges({ checkScheduled: true })
      } catch (error) {
        logger.error('rotation failed', { error: String(error?.message ?? error) })
      }
    }, 60_000)
    rotationTimer.unref?.()
  }

  const startUpstreamWatch = () => {
    renewTimer = setInterval(async () => {
      if (!upstream.ready) return
      const exp = upstream.info.cookieExpiresAt
      if (!exp) return
      if (exp - Date.now() < config.upstream.cookieRenewSkewSeconds * 1000) {
        try {
          await upstream.ensure({ force: true })
        } catch (error) {
          logger.warn('scheduled upstream renewal failed', { error: String(error?.message ?? error) })
        }
      }
    }, 30_000)
    renewTimer.unref?.()
  }

  const shutdown = async (signal = 'manual', { keepTunnel } = {}) => {
    logger.info('shutting down', { signal })
    if (existsSync(runtimePath)) rmSync(runtimePath, { force: true })
    clearInterval(keyringWatchTimer)
    clearInterval(rotationTimer)
    clearInterval(renewTimer)
    try {
      await tunnel.stop(keepTunnel === undefined ? {} : { keepProcess: keepTunnel })
    } catch {}
    try {
      upstream.stop()
    } catch {}
    try {
      sessions.close()
    } catch {}
    try {
      await edge.close()
    } catch {}
    logger.info('stopped')
  }

  if (registerSignals) {
    const onSignal = (signal) => {
      shutdown(signal)
        .catch((error) => logger.error('shutdown error', { error: String(error?.message ?? error) }))
        .finally(() => process.exit(0))
    }
    process.once('SIGINT', () => onSignal('SIGINT'))
    process.once('SIGTERM', () => onSignal('SIGTERM'))
  }

  persist()
  try {
    await tunnel.start()
  } catch (error) {
    logger.error('initial tunnel start failed; relay staying online while retrying', {
      error: String(error?.message ?? error),
    })
    persist()
  }
  if (config.public.mode === 'none') {
    runtime.publicUrl = config.proxy.publicUrl ?? null
    persist()
  }
  startRotation()
  startUpstreamWatch()

  return {
    keys,
    sessions,
    upstream,
    edge,
    tunnel,
    runtime,
    runtimePath,
    linkPath,
    async status() {
      const local = await httpRequest(`http://127.0.0.1:${String(address.port)}/__dsh/health`, { timeoutMs: 3000 }).catch(
        () => null,
      )
      const remote = runtime.publicUrl
        ? await httpRequest(`${runtime.publicUrl}/__dsh/health`, { timeoutMs: 10_000 }).catch(() => null)
        : null
      return {
        pid: process.pid,
        listen: runtime.listen,
        publicUrl: runtime.publicUrl,
        link: runtime.link,
        appLink: runtime.appLink ?? null,
        localHealth: local ? Boolean(JSON.parse(local.body.toString('utf8')).ok) : false,
        remoteHealth: remote ? Boolean(JSON.parse(remote.body.toString('utf8')).ok) : false,
        tunnel: tunnel.status(),
        upstream: upstream.describe(),
        keys: keys.describe(),
        sessions: sessions.size,
        edge: edge.describe(),
      }
    },
    shutdown,
  }
}