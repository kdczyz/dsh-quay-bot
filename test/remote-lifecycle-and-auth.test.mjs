import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { loadConfig } from '../modules/remote/src/config.mjs'
import { KeyRing } from '../modules/remote/src/keys.mjs'
import { ConnectPassword } from '../modules/remote/src/password.mjs'
import { SessionStore } from '../modules/remote/src/sessions.mjs'
import { createEdge } from '../modules/remote/src/proxy.mjs'
import {
  generateRelayIdentity,
  derivePasswordKeyFromKdf,
  bindProof,
} from '../modules/remote/src/crypto.mjs'
import { RemoteGateway } from '../modules/remote/host.js'

const b64u = (buf) => Buffer.from(buf).toString('base64url')
const clientKeyPair = () => generateRelayIdentity()

const silentLogger = { info() {}, warn() {}, error() {}, debug() {} }

async function startFakeUpstream() {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ ok: true, url: req.url }))
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const { port } = server.address()
  return {
    port,
    close: () => new Promise((r) => server.close(r)),
  }
}

async function createAuthTestRelay({ fake, strict = false, password = 'correct-pass-99', cooldownMs = 600 }) {
  const home = mkdtempSync(join(tmpdir(), 'dsh-auth-cd-'))
  const config = loadConfig({ env: { ...process.env, DSH_REMOTE_HOME: home } })
  config.listen.host = '127.0.0.1'
  config.listen.port = 0
  config.e2e.enabled = true
  config.e2e.strict = strict
  config.proxy.passwordCooldownMs = cooldownMs

  const stateDir = join(home, 'state')
  mkdirSync(stateDir, { recursive: true })
  const keys = new KeyRing({
    statePath: join(stateDir, 'keys.json'),
    rotateHours: 168,
    graceMinutes: 60,
    relayRotateHours: 720,
    tunnelId: 'h1111222233334444',
  })
  const cp = new ConnectPassword({ stateDir })
  cp.set(password)

  const upstream = {
    ready: true,
    info: { host: '127.0.0.1', port: fake.port, cookie: null, authMode: 'none' },
    async ensure() { return this.info },
    async onUnauthorized() { return this.info },
  }
  const sessions = new SessionStore({ ttlSeconds: 3600 })
  const edge = createEdge({ config, keys, sessions, upstream, password: cp, logger: silentLogger })
  const addr = await edge.listen()
  return {
    home,
    base: `http://127.0.0.1:${addr.port}`,
    async close() {
      await edge.close()
      rmSync(home, { recursive: true, force: true })
    },
  }
}

async function attemptBindWithPassword(base, password) {
  const hs = await (await fetch(`${base}/__dsh/handshake`)).json()
  const kp = clientKeyPair()
  // 服务端下发的 pwKdf 才是派生依据：v2 口令记录带独立随机盐，只认 tunnelId 会与校验器不一致
  const pwKey = derivePasswordKeyFromKdf(password, hs.pwKdf, hs.tunnelId)
  const proof = bindProof(pwKey, {
    kid: hs.kid,
    spk: hs.spk,
    cpk: kp.spki,
    nonce: hs.nonce,
    tunnelId: hs.tunnelId,
    auth: 'password',
  })
  const res = await fetch(`${base}/__dsh/bind`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: base },
    body: JSON.stringify({
      v: 2,
      auth: 'password',
      tunnelId: hs.tunnelId,
      kid: hs.kid,
      cpk: kp.spki,
      nonce: hs.nonce,
      proof: b64u(proof),
    }),
  })
  return { status: res.status, headers: res.headers, body: await res.json() }
}

test('密码错误 3 次及以上触发冷却（E2EE v2 /__dsh/bind 与 /__dsh/connect 均强制拦截，冷却结束后恢复）', async () => {
  const fake = await startFakeUpstream()
  const gw = await createAuthTestRelay({ fake, strict: false, password: 'correct-pass-99', cooldownMs: 550 })
  try {
    // 1) 浏览器扫码打开无密码的 GET /__dsh/connect 应直接返回密码解锁 HTML（不含密码/token）
    const unlockRes = await fetch(`${gw.base}/__dsh/connect`, {
      headers: { accept: 'text/html' },
    })
    assert.equal(unlockRes.status, 200)
    const unlockHtml = await unlockRes.text()
    assert.ok(unlockHtml.includes('id="pw-form"'))
    assert.ok(unlockHtml.includes('密码验证'))
    assert.ok(!unlockHtml.includes('correct-pass-99'))

    // 2) E2EE v2 /__dsh/bind：连续输错 3 次
    const fail1 = await attemptBindWithPassword(gw.base, 'wrong-1')
    assert.equal(fail1.status, 401)
    assert.equal(fail1.body.error, 'bad_connect_password')
    assert.equal(fail1.body.remaining, 2)

    const fail2 = await attemptBindWithPassword(gw.base, 'wrong-2')
    assert.equal(fail2.status, 401)
    assert.equal(fail2.body.remaining, 1)

    const fail3 = await attemptBindWithPassword(gw.base, 'wrong-3')
    assert.equal(fail3.status, 401)
    assert.ok(Number(fail3.body.cooldownSec) >= 1)
    assert.ok(Number(fail3.headers.get('retry-after')) >= 1)

    // 第 4 次在冷却期内即使输入正确密码也必须返回 429 password_cooldown
    const blockedBind = await attemptBindWithPassword(gw.base, 'correct-pass-99')
    assert.equal(blockedBind.status, 429)
    assert.equal(blockedBind.body.error, 'password_cooldown')
    assert.ok(Number(blockedBind.headers.get('retry-after')) >= 1)

    // 同时 /__dsh/connect 共享同一冷却状态，也返回 429
    const blockedConnect = await fetch(`${gw.base}/__dsh/connect?format=json`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password: 'correct-pass-99' }),
    })
    assert.equal(blockedConnect.status, 429)
    assert.equal((await blockedConnect.json()).error, 'password_cooldown')

    // 等待冷却结束，输入正确密码成功绑定并清零失败计数
    await new Promise((r) => setTimeout(r, 620))
    const okBind = await attemptBindWithPassword(gw.base, 'correct-pass-99')
    assert.equal(okBind.status, 200)
    assert.ok(typeof okBind.body.sid === 'string' && okBind.body.sid.length > 0)

    // 清零后再错 1 次不会立刻冷却（remaining 重新回到 2）
    const failAgain = await attemptBindWithPassword(gw.base, 'wrong-again')
    assert.equal(failAgain.status, 401)
    assert.equal(failAgain.body.remaining, 2)
  } finally {
    await gw.close()
    await fake.close()
  }
})

test('hostManaged 生命周期：无需连接密码、零 token 分发、跟随 DSH 启停与手动关闭不跟随', async () => {
  const fake = await startFakeUpstream()
  const home = mkdtempSync(join(tmpdir(), 'dsh-host-managed-'))
  try {
    mkdirSync(join(home, 'state'), { recursive: true })
    // 写入 upstream-hint 让本地 relay 直接对接 fake upstream
    writeFileSync(join(home, 'state', 'upstream-hint.json'), JSON.stringify({
      host: '127.0.0.1',
      port: fake.port,
      authMode: 'none',
      pid: process.pid,
      updatedAt: Date.now(),
    }))
    // 写入无 cloudflared 外部依赖的本地离线配置（模拟已就绪的隧道域名，便于单测验证全生命周期）
    writeFileSync(join(home, 'config.json'), JSON.stringify({
      version: 1,
      listen: { host: '127.0.0.1', port: 0 },
      public: { mode: 'none' },
      upstream: { mode: 'auto', log: null, logs: [] },
      proxy: { publicUrl: 'https://demo-tunnel.example.com', appBridge: true },
      e2e: { enabled: true, strict: false },
    }))

    const gw = new RemoteGateway({ home, hostManaged: true, logger: silentLogger })

    // 1) 不再要求本地连接密码：直接跟随 DSH 启动
    const st0 = await gw.status({ qr: false })
    assert.equal(st0.hostManaged, true)
    assert.equal(st0.hasPassword, false)

    // 2) 跟随 DSH 启动（offline 配置解析为非 worker 模式）：syncWithHostStart 自动启动本地 relay
    const auto1 = await gw.syncWithHostStart()
    assert.equal(auto1, true)
    const stRunning = await gw.status({ qr: true })
    assert.equal(stRunning.running, true)
    assert.equal(stRunning.healthy, true)
    assert.equal(stRunning.followEnabled, true)
    assert.equal(stRunning.qrUrl, 'https://demo-tunnel.example.com/__dsh/connect')
    assert.equal(stRunning.token, null)
    assert.equal(stRunning.link, null)
    assert.equal(stRunning.appLink, null)
    assert.ok(!stRunning.qrUrl.includes('token='))

    // 5) 模拟 DSH 关闭：dispose() 停止 relay，但保留 followEnabled=true
    await gw.dispose()
    const stAfterDispose = await gw.status({ qr: false })
    assert.equal(stAfterDispose.running, false)
    assert.equal(stAfterDispose.followEnabled, true)

    // 6) 模拟 DSH 重启：syncWithHostStart() 自动重新拉起隧道
    const auto2 = await gw.syncWithHostStart()
    assert.equal(auto2, true)
    assert.equal((await gw.status({ qr: false })).running, true)

    // 7) 手动关闭隧道（down()）：立即停止且 followEnabled=false，此后 DSH 重启不再自动拉起
    await gw.down()
    const stAfterDown = await gw.status({ qr: false })
    assert.equal(stAfterDown.running, false)
    assert.equal(stAfterDown.followEnabled, false)
    assert.equal(await gw.syncWithHostStart(), false)
    assert.equal((await gw.status({ qr: false })).running, false)

    // 8) 滑动开关重新开启（setEnabled(true)）恢复运行与跟随
    const reEnabled = await gw.setEnabled({ enabled: true })
    assert.equal(reEnabled.ok, true)
    assert.equal(reEnabled.enabled, true)
    assert.equal(reEnabled.status.running, true)
    assert.equal(reEnabled.status.followEnabled, true)

    await gw.dispose()
  } finally {
    rmSync(home, { recursive: true, force: true })
    await fake.close()
  }
})

test('升级/重装插件保持持久连接偏好且跨进程绝不误杀宿主', async () => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-upgrade-prefs-'))
  const remoteHome = join(root, 'remote-home')
  const backupPrefsPath = join(root, 'botmode', 'remote-preferences.json')
  try {
    mkdirSync(join(remoteHome, 'state'), { recursive: true })
    const cp = new ConnectPassword({ stateDir: join(remoteHome, 'state') })
    cp.set('keep-my-pass-2026')

    // 1) 持久模式免验证直接可用
    writeFileSync(join(remoteHome, 'state', 'gateway-config.json'), JSON.stringify({
      mode: 'worker',
      enabled: true,
      gatewayUrl: 'https://mibaot.us.ci',
      updatedAt: new Date().toISOString(),
    }, null, 2))
    writeFileSync(join(remoteHome, 'state', 'gateway-identity.json'), JSON.stringify({
      hostId: 'h1234567890abcdef',
      secret: 'abcdefghijklmnopqrstuvwxyz123456',
      gatewayUrl: 'https://mibaot.us.ci',
    }, null, 2))

    const gw1 = new RemoteGateway({ home: remoteHome, backupPrefsPath, hostManaged: true, logger: silentLogger })
    const st1 = await gw1.status({ qr: false })
    assert.equal(st1.mode, 'worker')
    assert.equal(st1.followEnabled, true)
    assert.equal(st1.turnstileUrl, undefined)

    // 2) gatewaySetUrl 不得抹掉 enabled
    await gw1.gatewaySetUrl({ gatewayUrl: 'https://mibaot.us.ci' })
    const stAfterUrl = await gw1.status({ qr: false })
    assert.equal(stAfterUrl.followEnabled, true)

    // 3) 模拟插件卸载/重装时主配置文件 gateway-config.json 被清空：新实例应自动从镜像备份恢复偏好
    rmSync(join(remoteHome, 'state', 'gateway-config.json'), { force: true })
    const gwReinstalled = new RemoteGateway({ home: remoteHome, backupPrefsPath, hostManaged: true, logger: silentLogger })
    const stReinstalled = await gwReinstalled.status({ qr: false })
    assert.equal(stReinstalled.mode, 'worker', '重装后必须保留持久隧道偏好')
    assert.equal(stReinstalled.followEnabled, true, '重装后必须保留开启状态')

    // 4) 临时连接模式已移除：切换请求被拒绝，偏好仍保持持久连接
    await gwReinstalled.setEnabled({ enabled: false })
    await assert.rejects(() => gwReinstalled.setMode({ mode: 'quick' }), /临时连接模式已移除/)
    const gwAfterUpgrade = new RemoteGateway({ home: remoteHome, backupPrefsPath, hostManaged: true, logger: silentLogger })
    const stAfterModeReject = await gwAfterUpgrade.status({ qr: false })
    assert.equal(stAfterModeReject.mode, 'worker', '临时模式请求不得改变持久连接偏好')

    rmSync(join(remoteHome, 'state', 'gateway-config.json'), { force: true })
    const gwReinstalledAgain = new RemoteGateway({ home: remoteHome, backupPrefsPath, hostManaged: true, logger: silentLogger })
    const stReinstall = await gwReinstalledAgain.status({ qr: false })
    assert.equal(stReinstall.mode, 'worker')

    // 5) 跨进程宿主保护：非本进程持有的 runtime.json 在 dispose() 时绝不可被误删
    const fakeHostRuntime = {
      pid: 99999999,
      inProcess: true,
      startedAt: new Date().toISOString(),
      listen: { host: '127.0.0.1', port: 44691 },
    }
    writeFileSync(join(remoteHome, 'state', 'runtime.json'), JSON.stringify(fakeHostRuntime))
    await gwReinstalledAgain.dispose()
    const { readFile } = await import('node:fs/promises')
    const runtimeAfterDispose = JSON.parse(await readFile(join(remoteHome, 'state', 'runtime.json'), 'utf8'))
    assert.equal(runtimeAfterDispose.pid, 99999999, '非本进程持有的 runtime.json 在 dispose() 时绝不可被误删')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('hubGithubStart/Poll/Cancel 完成回调兑换并持久化账号，且能正确处理错误与取消', async () => {
  const { createServer } = await import('node:http')
  const { readFile } = await import('node:fs/promises')
  const root = mkdtempSync(join(tmpdir(), 'dsh-remote-github-'))
  const remoteHome = join(root, 'remote')
  const backupPrefsPath = join(root, 'botmode', 'remote-preferences.json')
  mkdirSync(join(remoteHome, 'state'), { recursive: true })
  mkdirSync(join(root, 'botmode'), { recursive: true })

  let seenTicket = ''
  const mockRelay = createServer(async (req, res) => {
    const u = new URL(req.url || '/', 'http://127.0.0.1')
    if (req.method === 'POST' && u.pathname === '/api/auth/github/plugin-ticket') {
      const chunks = []
      for await (const c of req) chunks.push(c)
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
      seenTicket = String(body.ticket || '')
      res.writeHead(200, { 'content-type': 'application/json' })
      if (seenTicket === 'valid-gh-ticket') {
        res.end(JSON.stringify({
          ok: true,
          email: 'gh-user@example.com',
          slug: 'gh-user',
          hostId: 'gh-user/mac1',
          secret: 'github-agent-secret-0123456789abcdef',
          accountTicketSecret: 'gh-ticket-secret-0123456789abcdef',
          publicUrl: 'http://127.0.0.1/gh-user/mac1',
        }))
        return
      }
      res.statusCode = 401
      res.end(JSON.stringify({ ok: false, error: 'plugin_ticket_invalid', message: '票据无效' }))
      return
    }
    res.writeHead(404)
    res.end('not found')
  })

  await new Promise((r) => mockRelay.listen(0, '127.0.0.1', r))
  const relayPort = mockRelay.address().port
  const relayBase = `http://127.0.0.1:${relayPort}`
  const gw = new RemoteGateway({
    home: remoteHome,
    backupPrefsPath,
    hostManaged: true,
    requireHubLogin: true,
    gatewayUrl: relayBase,
    logger: silentLogger,
  })
  // 跳过拉起真实本地 relay/agent，只验证 OAuth 回调与凭据持久化链路
  const origHubLogin = gw.hubLogin.bind(gw)
  gw.hubLogin = (args) => origHubLogin({ ...args, autoStart: false })

  try {
    // 1) 正常流程：启动 → 回调带票据 → 兑换成功 → 轮询返回 success 且落盘
    const started = await gw.hubGithubStart({ gatewayUrl: relayBase, openBrowser: false })
    assert.equal(started.ok, true)
    assert.equal(started.state, 'pending')
    const startUrl = new URL(started.authUrl)
    assert.equal(startUrl.origin, relayBase)
    assert.equal(startUrl.pathname, '/api/auth/github/start')
    assert.equal(startUrl.searchParams.get('purpose'), 'bind')
    assert.ok(startUrl.searchParams.get('deviceKey'))
    assert.ok(startUrl.searchParams.get('deviceLabel'))
    const returnUrl = startUrl.searchParams.get('returnUrl')
    assert.equal(returnUrl, started.returnUrl)
    assert.match(returnUrl, /^http:\/\/127\.0\.0\.1:\d+\/callback$/u)

    const cbRes = await fetch(`${returnUrl}?dsh_github_ticket=valid-gh-ticket`)
    assert.equal(cbRes.status, 200)
    const cbHtml = await cbRes.text()
    assert.match(cbHtml, /GitHub 登录成功/u)
    assert.equal(seenTicket, 'valid-gh-ticket')

    const polled = await gw.hubGithubPoll({ flowId: started.flowId })
    assert.equal(polled.state, 'success')
    assert.equal(polled.hubAccount.email, 'gh-user@example.com')
    assert.equal(polled.hubAccount.hostId, 'gh-user/mac1')

    const saved = JSON.parse(await readFile(join(remoteHome, 'state', 'hub-account.json'), 'utf8'))
    assert.equal(saved.email, 'gh-user@example.com')
    assert.equal(saved.secret, 'github-agent-secret-0123456789abcdef')
    const savedCfg = JSON.parse(await readFile(join(remoteHome, 'config.json'), 'utf8'))
    assert.equal(savedCfg.e2e.accountTicketSecret, 'gh-ticket-secret-0123456789abcdef')

    // 2) 错误分支：回调缺少票据
    const started2 = await gw.hubGithubStart({ gatewayUrl: relayBase, openBrowser: false })
    const errCb = await fetch(`${started2.returnUrl}?error_description=denied`)
    assert.equal(errCb.status, 400)
    const polledErr = await gw.hubGithubPoll({ flowId: started2.flowId })
    assert.equal(polledErr.state, 'error')
    assert.match(polledErr.error, /denied/u)

    // 3) 取消流程：立即返回 idle
    const started3 = await gw.hubGithubStart({ gatewayUrl: relayBase, openBrowser: false })
    await gw.hubGithubCancel({ flowId: started3.flowId })
    const polledIdle = await gw.hubGithubPoll({ flowId: started3.flowId })
    assert.equal(polledIdle.state, 'idle')
  } finally {
    await gw.dispose().catch(() => {})
    mockRelay.close()
    rmSync(root, { recursive: true, force: true })
  }
})

test('hubLogin 缺失 accountTicketSecret 时兜底拉取并写入 config，且运行中会重启本地 relay', async () => {
  const { createServer } = await import('node:http')
  const { readFile } = await import('node:fs/promises')
  const root = mkdtempSync(join(tmpdir(), 'dsh-ticket-fallback-'))
  const remoteHome = join(root, 'remote')
  const backupPrefsPath = join(root, 'botmode', 'remote-preferences.json')
  mkdirSync(join(remoteHome, 'state'), { recursive: true })
  mkdirSync(join(root, 'botmode'), { recursive: true })

  let seenHostId = ''
  let seenSecret = ''
  const mockRelay = createServer((req, res) => {
    const u = new URL(req.url || '/', 'http://127.0.0.1')
    if (req.method === 'GET' && u.pathname === '/api/account/host/ticket-secret') {
      seenHostId = String(req.headers['x-agent-host-id'] || '')
      seenSecret = String(req.headers['x-agent-secret'] || '')
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' })
      res.end(JSON.stringify({
        ok: true,
        hostId: seenHostId,
        accountTicketSecret: 'recovered-ticket-secret-0123456789abcdef',
      }))
      return
    }
    res.writeHead(404)
    res.end('not found')
  })

  await new Promise((r) => mockRelay.listen(0, '127.0.0.1', r))
  const relayBase = `http://127.0.0.1:${mockRelay.address().port}`
  const gw = new RemoteGateway({
    home: remoteHome,
    backupPrefsPath,
    hostManaged: true,
    requireHubLogin: true,
    gatewayUrl: relayBase,
    logger: silentLogger,
  })

  const events = []
  gw.down = async (opts) => { events.push(['down', opts]); return { ok: true } }
  gw.up = async (opts) => { events.push(['up', opts]); return { ok: true } }
  writeFileSync(join(remoteHome, 'state', 'runtime.json'), JSON.stringify({
    pid: process.pid,
    inProcess: true,
    listen: { host: '127.0.0.1', port: 44691 },
  }))

  try {
    const res = await gw.hubLogin({
      email: 'recover@example.com',
      hostId: 'recover/mac1',
      slug: 'recover',
      secret: 'agent-secret-0123456789abcdef',
      gatewayUrl: relayBase,
      autoStart: true,
    })
    assert.equal(res.ok, true)
    assert.equal(seenHostId, 'recover/mac1')
    assert.equal(seenSecret, 'agent-secret-0123456789abcdef')
    const savedCfg = JSON.parse(await readFile(join(remoteHome, 'config.json'), 'utf8'))
    assert.equal(savedCfg.e2e.accountTicketSecret, 'recovered-ticket-secret-0123456789abcdef')
    assert.deepEqual(events, [
      ['down', { keepFollowState: true }],
      ['up', { restart: false }],
    ])
  } finally {
    await gw.dispose().catch(() => {})
    mockRelay.close()
    rmSync(root, { recursive: true, force: true })
  }
})
