import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { KeyRing, keyRingPath } from '../src/keys.mjs'
import { tempHome } from './helpers.mjs'

const noopLogger = { info() {}, warn() {}, error() {} }

function makeRing(home, overrides = {}) {
  return new KeyRing({ statePath: keyRingPath(join(home, 'state')), logger: noopLogger, ...overrides })
}

test('初始密钥环：有 active PSK，链接把密钥放在 fragment', () => {
  const home = tempHome()
  try {
    const ring = makeRing(home.dir)
    const active = ring.activePsk()
    assert.ok(active)
    assert.equal(active.psk.length >= 40, true)
    const link = ring.link('https://demo.trycloudflare.com/')
    assert.equal(link.startsWith('https://demo.trycloudflare.com/#k='), true)
    assert.equal(link.includes(active.psk), true)
    assert.equal(link.includes('?'), false)
    assert.ok(ring.identity.kid)
    assert.ok(ring.identity.spki)
  } finally {
    home.cleanup()
  }
})

test('PSK 轮换：旧密钥进入宽限窗口，仍可验证但不再是 active', () => {
  const home = tempHome()
  try {
    const ring = makeRing(home.dir, { graceMinutes: 30 })
    const first = ring.activePsk()
    const next = ring.rotatePsk(Date.now(), { force: true })
    assert.notEqual(next.kid, first.kid)
    assert.equal(ring.activePsk().kid, next.kid)
    const candidates = ring.candidates()
    assert.equal(candidates.some((item) => item.kid === first.kid), true)
    assert.equal(candidates.some((item) => item.kid === next.kid), true)
    assert.equal(ring.findPskByValue(first.psk).kid, first.kid)
  } finally {
    home.cleanup()
  }
})

test('轮换到期判定：25% 剩余寿命触发', () => {
  const home = tempHome()
  try {
    const ring = makeRing(home.dir, { rotateHours: 1 })
    const active = ring.activePsk()
    const lifetime = active.expiresAt - active.createdAt
    active.createdAt = Date.now() - lifetime * 0.8
    active.expiresAt = Date.now() + lifetime * 0.2
    assert.equal(ring.rotationDue(), true)
    active.expiresAt = Date.now() + lifetime * 0.9
    assert.equal(ring.rotationDue(), false)
  } finally {
    home.cleanup()
  }
})

test('reload：外部 CLI 轮换后长驻实例能装载新状态', async () => {
  const home = tempHome()
  try {
    const persistent = makeRing(home.dir)
    const before = persistent.activePsk().kid
    const cli = makeRing(home.dir)
    const rotated = cli.rotatePsk(Date.now(), { force: true })
    assert.equal(persistent.activePsk().kid, before)
    const changed = persistent.reload()
    assert.equal(changed, true)
    assert.equal(persistent.activePsk().kid, rotated.kid)
  } finally {
    home.cleanup()
  }
})

test('legacy token：签发、校验与过期', () => {
  const home = tempHome()
  try {
    const ring = makeRing(home.dir)
    const token = ring.issueLegacyToken()
    assert.equal(ring.verifyLegacyToken(token), true)
    assert.equal(ring.verifyLegacyToken('nope'), false)
    ring.state.legacy[0].expiresAt = Date.now() - 1
    assert.equal(ring.verifyLegacyToken(token), false)
  } finally {
    home.cleanup()
  }
})

test('relay 身份默认不自动轮换以保持指纹稳定，手动重置仍可轮换', () => {
  const home = tempHome()
  try {
    const ring = makeRing(home.dir)
    const firstKid = ring.identity.kid
    const firstFp = ring.fingerprint()
    // 即使经过 48 小时，默认配置也不会自动轮换长期身份或改变指纹
    assert.equal(ring.rotateRelayIdentityIfDue(Date.now() + 48 * 3_600_000), false)
    assert.equal(ring.identity.kid, firstKid)
    assert.equal(ring.fingerprint(), firstFp)
    // 显式手动重置隧道身份仍可正常轮换
    ring.rotateIdentityAndTunnel()
    assert.notEqual(ring.identity.kid, firstKid)
    assert.notEqual(ring.fingerprint(), firstFp)
  } finally {
    home.cleanup()
  }
})

test('relay 身份轮换保留上一代用于兼容', () => {
  const home = tempHome()
  try {
    const ring = makeRing(home.dir, { relayRotateHours: 1 })
    const first = ring.identity.kid
    const rotated = ring.rotateRelayIdentityIfDue(Date.now() + 3_600_000)
    assert.equal(rotated, true)
    assert.notEqual(ring.identity.kid, first)
    assert.equal(ring.identitiesForHandshake().length, 2)
  } finally {
    home.cleanup()
  }
})
test('账号设备：tunnelId 可对齐 hostId，且只迁移一次、保留长期身份与 PSK', () => {
  const home = tempHome()
  try {
    const ring = makeRing(home.dir)
    const legacyTunnel = ring.tunnelId
    const kid = ring.identity.kid
    const pskKid = ring.activePsk().kid

    // 账号设备形如 <slug>/remoteN：tunnelId 必须等于 hostId，否则账号票据绑定 host_mismatch
    assert.equal(ring.adoptTunnelId('1206047395/remote3'), true)
    assert.equal(ring.tunnelId, '1206047395/remote3')
    // 身份与 PSK 不受影响（只有 tunnel 命名空间变化）
    assert.equal(ring.identity.kid, kid)
    assert.equal(ring.activePsk().kid, pskKid)
    // 幂等：已经一致就不再重写
    assert.equal(ring.adoptTunnelId('1206047395/remote3'), false)

    // 落盘后可重新装载，说明不是内存态
    const reloaded = makeRing(home.dir)
    assert.equal(reloaded.tunnelId, '1206047395/remote3')
    assert.notEqual(legacyTunnel, reloaded.tunnelId)
    // 非法值不采纳
    assert.equal(ring.adoptTunnelId(''), false)
    assert.equal(ring.adoptTunnelId('short'), false)
  } finally {
    home.cleanup()
  }
})

test('tunnelId 锚定 gateway-identity.json 的账号 hostId（遗留 legacy 文件曾把隧道钉在旧值）', () => {
  const home = tempHome()
  try {
    const stateDir = join(home.dir, 'state')
    mkdirSync(stateDir, { recursive: true })
    // 账号设备身份：keyring 里残留 legacy tunnelId 也必须让位给账号 hostId
    writeFileSync(join(stateDir, 'gateway-identity.json'), JSON.stringify({
      hostId: '1206047395/remote3',
      secret: 'f'.repeat(64),
      gatewayUrl: 'https://quaybot.cc.cd',
    }))
    const ring = makeRing(home.dir)
    assert.equal(ring.tunnelId, '1206047395/remote3')
    // 新建 keyring 时会用账号 hostId 作为初始 tunnelId，避免从第一天就分叉
    assert.equal(ring.state.tunnelId, '1206047395/remote3')
  } finally {
    home.cleanup()
  }
})
