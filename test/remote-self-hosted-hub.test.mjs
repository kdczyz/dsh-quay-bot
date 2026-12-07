import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  RemoteGateway,
  DEFAULT_GATEWAY_URL,
  SECONDARY_GATEWAY_URL,
  buildHostPublicUrl,
} from '../modules/remote/host.js'
import { ConnectPassword } from '../modules/remote/src/password.mjs'

const silentLogger = { info() {}, warn() {}, error() {}, debug() {} }

test('RemoteGateway 持久连接通道 1 / 通道 2（meapi.cc.cd:8444）切换、强制登录与连接密码自动同步', async () => {
  const home = mkdtempSync(join(tmpdir(), 'dsh-ch2-test-'))
  try {
    mkdirSync(join(home, 'state'), { recursive: true })
    writeFileSync(join(home, 'config.json'), JSON.stringify({
      version: 1,
      listen: { host: '127.0.0.1', port: 0 },
      public: { mode: 'none' },
      upstream: { mode: 'static', url: 'http://127.0.0.1:1' },
    }, null, 2))
    assert.equal(buildHostPublicUrl(DEFAULT_GATEWAY_URL, 'h1234567890abcdef'), 'https://h1234567890abcdef.mibaot.us.ci')
    assert.equal(buildHostPublicUrl(SECONDARY_GATEWAY_URL, 'alice'), 'https://meapi.cc.cd:8444/alice')

    const gw = new RemoteGateway({ home, hostManaged: true, logger: silentLogger })
    // 1) 未登录切入通道 2：必须拦截启动并提示 needsHubLogin
    const resCh2 = await gw.setGatewayChannel({ channel: 'self' })
    assert.equal(resCh2.ok, true)
    assert.equal(resCh2.channel, 'self')
    assert.equal(resCh2.needsHubLogin, true)
    assert.equal(resCh2.gatewayUrl, SECONDARY_GATEWAY_URL)
    assert.equal(resCh2.status.gateway.channel, 'self')
    assert.equal(resCh2.status.needsHubLogin, true)
    assert.equal(resCh2.status.hubAuthUrl, `${SECONDARY_GATEWAY_URL}/auth`)
    assert.equal(resCh2.status.gateway.publicUrl, null)

    const blockedUp = await gw.up()
    assert.equal(blockedUp.started, false)
    assert.equal(blockedUp.needsHubLogin, true)

    // 2) 通过 hubLogin 写入已认证账号并自动同步连接密码
    const fakeAccountSecret = '0123456789abcdef0123456789abcdef'
    const resLogin = await gw.hubLogin({
      email: 'alice@example.com',
      hostId: 'alice',
      secret: fakeAccountSecret,
      password: 'RelayUser2026',
      gatewayUrl: SECONDARY_GATEWAY_URL,
      publicUrl: `${SECONDARY_GATEWAY_URL}/alice`,
      autoStart: false,
    })
    assert.equal(resLogin.ok, true)
    assert.equal(resLogin.hubAccount.email, 'alice@example.com')
    assert.equal(resLogin.hubAccount.slug, 'alice')
    assert.equal(resLogin.status.needsHubLogin, false)
    assert.equal(resLogin.status.gateway.hostId, 'alice')
    assert.equal(resLogin.status.gateway.publicUrl, `${SECONDARY_GATEWAY_URL}/alice`)
    assert.equal(resLogin.status.hasPassword, true)
    assert.equal(resLogin.status.hubAccount.email, 'alice@example.com')
    assert.equal('secret' in resLogin.status.hubAccount, false)

    // 验证本地 ConnectPassword 已自动同步为账号登录密码，后期无需再单独设置连接密码
    const cp = new ConnectPassword({ stateDir: join(home, 'state') })
    assert.equal(cp.enabled(), true)
    assert.equal(cp.verify('RelayUser2026'), true)
    assert.equal(cp.verify('WrongPass123'), false)

    // 3) 退出登录立即清除通道 2 凭据并恢复 needsHubLogin
    const resLogout = await gw.hubLogout()
    assert.equal(resLogout.ok, true)
    assert.equal(resLogout.status.needsHubLogin, true)
    assert.equal(resLogout.status.hubAccount, null)

    // 4) 切回通道 1（Cloudflare 云中继）仍正常工作
    await gw.setEnabled({ enabled: false })
    const resCh1 = await gw.setGatewayChannel({ channel: 'cf' })
    assert.equal(resCh1.ok, true)
    assert.equal(resCh1.channel, 'cf')
    assert.equal(resCh1.gatewayUrl, DEFAULT_GATEWAY_URL)
    assert.equal(resCh1.status.gateway.channel, 'cf')
    await gw.dispose()
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})
