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
  derivePasswordKey,
  bindProof,
} from '../modules/remote/src/crypto.mjs'
import { RemoteGateway } from '../modules/remote/host.js'
import workerDefault from '../modules/remote/src/gateway-worker.js'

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
  const pwKey = derivePasswordKey(password, hs.tunnelId)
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
    assert.equal(unlockRes.status, 401)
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

test('hostManaged 生命周期：强制先设密码、零 token/密码分发、跟随 DSH 启停与手动关闭不跟随', async () => {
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

    // 1) 未创建密码：禁止启动，syncWithHostStart 返回 false
    const st0 = await gw.status({ qr: false })
    assert.equal(st0.hostManaged, true)
    assert.equal(st0.hasPassword, false)
    const upNoPw = await gw.up()
    assert.equal(upNoPw.started, false)
    assert.equal(upNoPw.needsPassword, true)
    assert.equal(await gw.syncWithHostStart(), false)

    // 2) 空密码/短密码被拒绝
    await assert.rejects(() => gw.setConnectPassword(''), /不能为空/)
    await assert.rejects(() => gw.setConnectPassword('123'), /不少于 4 位|不能少于 4 位/)

    // 3) 创建密码后：支持直接修改且绝不泄露明文密码或 token
    const setRes = await gw.setConnectPassword('test-pass-2026')
    assert.equal(setRes.hasPassword, true)
    assert.equal(setRes.token, null)
    assert.equal(setRes.link, null)
    assert.equal(setRes.appLink, null)
    assert.ok(!JSON.stringify(setRes).includes('test-pass-2026'))

    // 4) 跟随 DSH 启动（offline 配置解析为非 worker 模式）：syncWithHostStart 自动启动本地 relay
    const auto1 = await gw.syncWithHostStart()
    assert.equal(auto1, true)
    const stRunning = await gw.status({ qr: true })
    assert.equal(stRunning.running, true)
    assert.equal(stRunning.healthy, true)
    assert.equal(stRunning.followEnabled, true)
    assert.equal(stRunning.qrUrl, 'https://demo-tunnel.example.com/__dsh/connect')
    assert.ok(typeof stRunning.qrDataUrl === 'string' && stRunning.qrDataUrl.startsWith('data:image/'))
    assert.equal(stRunning.token, null)
    assert.equal(stRunning.link, null)
    assert.equal(stRunning.appLink, null)
    assert.ok(!stRunning.qrUrl.includes('test-pass-2026'))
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

    // 9) 持久模式未做声明+人机检测时：setMode('worker') 与 up() 必须拦截并返回 needsPersistentVerify
    const swRes = await gw.setMode({ mode: 'worker' })
    assert.equal(swRes.needsPersistentVerify, true)
    assert.equal(swRes.status.running, false)
    const upPersistentBlocked = await gw.up()
    assert.equal(upPersistentBlocked.started, false)
    assert.equal(upPersistentBlocked.needsPersistentVerify, true)

    await gw.dispose()
  } finally {
    rmSync(home, { recursive: true, force: true })
    await fake.close()
  }
})

test('Cloudflare Worker Turnstile 端点：/__turnstile 输出检测页，/__turnstile/verify 拒绝伪造票据并核验合法 HMAC 票据', async () => {
  const env = {
    TURNSTILE_SITEKEY: '0x4AAAAAAA-unit-test-sitekey-000',
    TURNSTILE_SECRET: 'unit-test-turnstile-secret-0123456789',
  }
  const pageRes = await workerDefault.fetch(new Request('https://mibaot.us.ci/__turnstile?theme=dark'), env)
  assert.equal(pageRes.status, 200)
  const html = await pageRes.text()
  assert.ok(html.includes('cf-turnstile'))
  assert.ok(html.includes('0x4AAAAAAA-unit-test-sitekey-000'))
  assert.ok(html.includes('dsh-turnstile-result'))

  // 缺参数 → 400
  const emptyRes = await workerDefault.fetch(new Request('https://mibaot.us.ci/__turnstile/verify', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({}),
  }), env)
  assert.equal(emptyRes.status, 400)

  // 伪造 passToken → 403
  const forgedRes = await workerDefault.fetch(new Request('https://mibaot.us.ci/__turnstile/verify', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ passToken: 'forged.signature' }),
  }), env)
  assert.equal(forgedRes.status, 403)
  assert.equal((await forgedRes.json()).verified, false)

  // 使用合法 TURNSTILE_SECRET 签发一张未过期票据 → 200 verified: true
  const exp = Date.now() + 60_000
  const hmacKey = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(env.TURNSTILE_SECRET),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', hmacKey, new TextEncoder().encode(`dsh-turnstile-pass:v1:${exp}`)))
  const sigHex = [...sig].map((b) => b.toString(16).padStart(2, '0')).join('')
  const validPassToken = `v1.${exp}.${sigHex}`

  const validRes = await workerDefault.fetch(new Request('https://mibaot.us.ci/__turnstile/verify', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ passToken: validPassToken }),
  }), env)
  assert.equal(validRes.status, 200)
  const validBody = await validRes.json()
  assert.equal(validBody.ok, true)
  assert.equal(validBody.verified, true)
})

test('升级/重装插件保持旧偏好（临时/持久模式、已阅读条款与人机验证永久免重验）且跨进程绝不误杀宿主', async () => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-upgrade-prefs-'))
  const remoteHome = join(root, 'remote-home')
  const backupPrefsPath = join(root, 'botmode', 'remote-preferences.json')
  try {
    mkdirSync(join(remoteHome, 'state'), { recursive: true })
    const cp = new ConnectPassword({ stateDir: join(remoteHome, 'state') })
    cp.set('keep-my-pass-2026')

    // 1) 模拟老用户：曾经启用过持久模式并完成条款同意 + 人机验证（即便 passExp 已过 30 天）
    const expiredExp = Date.now() - 86_400_000
    writeFileSync(join(remoteHome, 'state', 'gateway-config.json'), JSON.stringify({
      mode: 'worker',
      enabled: true,
      gatewayUrl: 'https://mibaot.us.ci',
      updatedAt: new Date().toISOString(),
      persistentConsent: {
        accepted: true,
        passToken: 'v1.old-verified-token.sig',
        passExp: expiredExp,
        verifiedAt: '2026-10-01T00:00:00.000Z',
      },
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
    assert.equal(st1.persistentVerified, true, '已验证过的用户即使超过 30 天也不得要求反复验证')

    // 2) gatewaySetUrl 不得抹掉已通过的 persistentConsent 与 enabled
    await gw1.gatewaySetUrl({ gatewayUrl: 'https://mibaot.us.ci' })
    const stAfterUrl = await gw1.status({ qr: false })
    assert.equal(stAfterUrl.persistentVerified, true)
    assert.equal(stAfterUrl.followEnabled, true)

    // 3) 模拟插件卸载/重装时主配置文件 gateway-config.json 被清空：新实例应自动从镜像备份恢复偏好与验证状态
    rmSync(join(remoteHome, 'state', 'gateway-config.json'), { force: true })
    const gwReinstalled = new RemoteGateway({ home: remoteHome, backupPrefsPath, hostManaged: true, logger: silentLogger })
    const stReinstalled = await gwReinstalled.status({ qr: false })
    assert.equal(stReinstalled.mode, 'worker', '重装后必须保留持久隧道偏好')
    assert.equal(stReinstalled.followEnabled, true, '重装后必须保留开启状态')
    assert.equal(stReinstalled.persistentVerified, true, '重装后无需反复阅读条款与人机验证')

    // 4) 用户切换到临时隧道（quick）后（先暂停跟随避免单测触发外网 cloudflared），即使残留有 gateway-identity.json，
    //    升级/重装后也必须保持 quick 且不丢持久验证记录
    await gwReinstalled.setEnabled({ enabled: false })
    await gwReinstalled.setMode({ mode: 'quick' })
    const gwAfterUpgradeQuick = new RemoteGateway({ home: remoteHome, backupPrefsPath, hostManaged: true, logger: silentLogger })
    const stQuick = await gwAfterUpgradeQuick.status({ qr: false })
    assert.equal(stQuick.mode, 'quick', '切换为临时隧道后升级必须保持临时隧道偏好')
    assert.equal(stQuick.persistentVerified, true, '切去临时隧道再切回持久隧道时也无需反复验证')

    // 若重装后 gateway-config.json 丢了，但备份里记着 quick，依然恢复 quick 而非被 gateway-identity 拉回 worker
    rmSync(join(remoteHome, 'state', 'gateway-config.json'), { force: true })
    const gwReinstallQuick = new RemoteGateway({ home: remoteHome, backupPrefsPath, hostManaged: true, logger: silentLogger })
    const stReinstallQuick = await gwReinstallQuick.status({ qr: false })
    assert.equal(stReinstallQuick.mode, 'quick')
    assert.equal(stReinstallQuick.persistentVerified, true)

    // 5) 跨进程宿主保护：模拟另一个存活的 DSH 宿主进程写入了 inProcess=true 的 runtime.json
    //    另一实例执行 dispose() 时，绝不得删除该 runtime.json 或杀死对方宿主进程
    const fakeHostRuntime = {
      pid: 99999999,
      inProcess: true,
      startedAt: new Date().toISOString(),
      listen: { host: '127.0.0.1', port: 44691 },
    }
    writeFileSync(join(remoteHome, 'state', 'runtime.json'), JSON.stringify(fakeHostRuntime))
    await gwReinstallQuick.dispose()
    const { readFile } = await import('node:fs/promises')
    const runtimeAfterDispose = JSON.parse(await readFile(join(remoteHome, 'state', 'runtime.json'), 'utf8'))
    assert.equal(runtimeAfterDispose.pid, 99999999, '非本进程持有的 runtime.json 在 dispose() 时绝不可被误删')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
