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

test('RemoteGateway 持久连接只保留中继连接（quaybot.cc.cd）：Cloudflare 入口下线、旧地址迁移、路径前缀地址、强制登录与连接密码自动同步', async () => {
  const home = mkdtempSync(join(tmpdir(), 'dsh-ch2-test-'))
  try {
    mkdirSync(join(home, 'state'), { recursive: true })
    writeFileSync(join(home, 'config.json'), JSON.stringify({
      version: 1,
      listen: { host: '127.0.0.1', port: 0 },
      public: { mode: 'none' },
      upstream: { mode: 'static', url: 'http://127.0.0.1:1' },
    }, null, 2))
    // Cloudflare 云中继入口已下线：常量与旧地址都收敛到中继连接
    assert.equal(DEFAULT_GATEWAY_URL, SECONDARY_GATEWAY_URL)
    assert.equal(DEFAULT_GATEWAY_URL, 'https://quaybot.cc.cd')
    assert.equal(buildHostPublicUrl('https://mibaot.us.ci', 'h1234567890abcdef'), 'https://quaybot.cc.cd/h1234567890abcdef')
    assert.equal(buildHostPublicUrl(DEFAULT_GATEWAY_URL, 'h1234567890abcdef'), 'https://quaybot.cc.cd/h1234567890abcdef')
    assert.equal(buildHostPublicUrl(SECONDARY_GATEWAY_URL, 'alice'), 'https://quaybot.cc.cd/alice')
    assert.equal(buildHostPublicUrl(SECONDARY_GATEWAY_URL, '1206047395'), 'https://quaybot.cc.cd/1206047395')
    assert.equal(buildHostPublicUrl(SECONDARY_GATEWAY_URL, 'h1234567890abcdef'), 'https://quaybot.cc.cd/h1234567890abcdef')

    const gw = new RemoteGateway({ home, hostManaged: true, logger: silentLogger })
    // 1) 未登录进入中继连接：必须拦截启动并提示 needsHubLogin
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

    // 3) 退出登录立即清除中继账号凭据并恢复 needsHubLogin
    const resLogout = await gw.hubLogout()
    assert.equal(resLogout.ok, true)
    assert.equal(resLogout.status.needsHubLogin, true)
    assert.equal(resLogout.status.hubAccount, null)

    // 4) Cloudflare 通道入口已删除：任何切回通道 1 的请求都必须被拒绝，偏好仍停在中继连接
    await gw.setEnabled({ enabled: false })
    await assert.rejects(() => gw.setGatewayChannel({ channel: 'cf' }), /Cloudflare 通道已移除/)
    const stAfterReject = await gw.status({ qr: false })
    assert.equal(stAfterReject.gateway.channel, 'self')
    assert.equal(stAfterReject.gateway.gatewayUrl, 'https://quaybot.cc.cd')
    assert.deepEqual(stAfterReject.gateway.channels, [{ id: 'self', url: 'https://quaybot.cc.cd' }])
    await gw.dispose()
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})
