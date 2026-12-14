/**
 * 回归：设备身份只允许有一个来源。
 *
 * 历史故障：登录路径用 state/hub-device-key，历史版本却把设备标识写在 state/device-id.json，
 * 两者不同步 → 同一台机器被中继登记成第二台设备，原设备的密钥从此永远不轮换，
 * 设备列表里还多出一台标签认不出的机器（「DSH 本机」）。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { pickDeviceKey, resolveDeviceLabel } from '../modules/remote/host.js'

const LEGACY_KEY = 'dev_0606a4f0f0e2cc8620e682e8'

test('hub-device-key 优先，缺失时迁移旧 device-id.json，非法值重新生成', () => {
  // 1) 已有合法 key：原样使用，不迁移
  const kept = pickDeviceKey({ existing: 'a'.repeat(48), legacy: LEGACY_KEY })
  assert.deepEqual(kept, { key: 'a'.repeat(48), migrated: false })

  // 2) hub-device-key 缺失但旧 device-id.json 有值：迁移旧 key，同一台机器不再多登记一台设备
  const migrated = pickDeviceKey({ existing: '', legacy: LEGACY_KEY })
  assert.deepEqual(migrated, { key: LEGACY_KEY, migrated: true })

  // 3) 两边都没有：生成 48 位十六进制
  const fresh = pickDeviceKey({ existing: '', legacy: '' })
  assert.equal(fresh.migrated, false)
  assert.match(fresh.key, /^[a-f0-9]{48}$/u)

  // 4) 都是非法值：不会被当成身份，重新生成
  const repaired = pickDeviceKey({ existing: 'x', legacy: 'y' })
  assert.match(repaired.key, /^[a-f0-9]{48}$/u)
  assert.equal(repaired.migrated, false)

  // 5) 与网关 sanitizeDeviceKey 的边界一致（8-64 位 [A-Za-z0-9_-]）
  assert.equal(pickDeviceKey({ existing: 'dev_abc12345' }).key, 'dev_abc12345')
  assert.equal(pickDeviceKey({ existing: 'a'.repeat(7) }).migrated, false)
  assert.equal(pickDeviceKey({ existing: 'a'.repeat(65) }).migrated, false)
})

test('设备标签取真实主机名：macOS GUI 没有 HOSTNAME 时不再落成「DSH 本机」', () => {
  // macOS 的 hostname 常见形态是 Mac.lan / Mac.local，两种后缀都要剥掉
  assert.equal(resolveDeviceLabel({ hostname: 'Mac.local' }), 'Mac')
  assert.equal(resolveDeviceLabel({ hostname: 'Mac.lan' }), 'Mac')
  assert.equal(resolveDeviceLabel({ hostname: 'studio.home' }), 'studio')
  // ComputerName（macOS 系统里的「电脑名称」）优先于 hostname
  assert.equal(resolveDeviceLabel({ computerName: '1412的MacBook Air', hostname: 'Mac.lan' }), '1412的MacBook Air')
  // 环境变量仍然最优先（Windows / 服务场景）
  assert.equal(resolveDeviceLabel({ envName: 'WIN-DESK', computerName: 'ignored', hostname: 'ignored.local' }), 'WIN-DESK')
  // 什么都没有时按平台兜底，但绝不等于旧的「DSH 本机」
  assert.equal(resolveDeviceLabel({ platform: 'darwin' }), 'darwin 主机')
  assert.notEqual(resolveDeviceLabel({ platform: 'darwin' }), 'DSH 本机')
  assert.equal(resolveDeviceLabel({ hostname: 'x'.repeat(80) }).length, 40)
})
