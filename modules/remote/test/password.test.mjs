/**
 * 连接密码存储：零明文落盘、v2 校验器与客户端派生一致、历史明文自动迁移。
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { join } from 'node:path'
import { readFileSync, statSync, writeFileSync } from 'node:fs'
import { createHash, pbkdf2Sync } from 'node:crypto'

import { ConnectPassword } from '../src/password.mjs'
import { derivePasswordKey, passwordKdfSalt } from '../src/crypto.mjs'
import { readJson } from '../src/util.mjs'
import { tempHome } from './helpers.mjs'

const noopLogger = { info() {}, warn() {}, error() {}, debug() {} }
const TUNNEL_ID = 'h0123456789abcdef'

const passwordFile = (dir) => join(dir, 'connect-password.json')

test('set 只落盘 PBKDF2 校验器，明文永不写文件也永不返回', () => {
  const home = tempHome()
  try {
    const cp = new ConnectPassword({ stateDir: home.dir, logger: noopLogger })
    assert.equal(cp.set('correct-horse-99'), true)

    const raw = readFileSync(passwordFile(home.dir), 'utf8')
    assert.ok(!raw.includes('correct-horse-99'), '磁盘上不得出现明文密码')

    const record = readJson(passwordFile(home.dir))
    assert.equal(record.version, 2)
    assert.equal(record.kdf, 'PBKDF2-SHA256')
    assert.equal(record.iterations, 100_000)
    assert.equal(typeof record.salt, 'string')
    assert.equal(typeof record.verifier, 'string')
    assert.equal(record.value, undefined)
    assert.equal(record.hash, undefined)

    // 0600：仅本机用户可读
    assert.equal(statSync(passwordFile(home.dir)).mode & 0o777, 0o600)

    // 任何调用方都拿不到明文，深链因此不可能拼出 ?password=
    assert.equal(cp.plaintext(), null)
    assert.equal(new ConnectPassword({ stateDir: home.dir, logger: noopLogger }).plaintext(), null)
    assert.equal(cp.describe().format, 'pbkdf2-v2')
  } finally {
    home.cleanup()
  }
})

test('客户端按 kdfParams 派生等于服务端校验器；错误口令恒不匹配', () => {
  const home = tempHome()
  try {
    const cp = new ConnectPassword({ stateDir: home.dir, logger: noopLogger })
    cp.set('relay-pass-2026')

    const kdf = cp.kdfParams(TUNNEL_ID)
    assert.equal(kdf.algo, 'PBKDF2-SHA256')
    assert.ok(kdf.salt.startsWith('dsh-e2e-pw:v2:'))
    assert.ok(kdf.salt !== passwordKdfSalt(TUNNEL_ID), 'v2 记录必须用独立随机盐，不能复用 tunnelId 盐')

    // 与 shim / 手机端同样的派生：password + 下发的 salt + iterations
    const clientKey = pbkdf2Sync('relay-pass-2026', kdf.salt, kdf.iterations, 32, 'sha256')
    const serverKey = cp.derivedKey(TUNNEL_ID)
    assert.equal(clientKey.toString('base64url'), serverKey.toString('base64url'))

    assert.equal(cp.verify('relay-pass-2026'), true)
    assert.equal(cp.verify('relay-pass-2025'), false)
    assert.equal(cp.verify(''), false)
  } finally {
    home.cleanup()
  }
})

test('历史明文 value 记录加载时原位迁移为 v2 并擦除明文', () => {
  const home = tempHome()
  try {
    writeFileSync(passwordFile(home.dir), JSON.stringify({
      value: 'legacy-plain-77',
      hash: 'stale-legacy-hash',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }))

    const cp = new ConnectPassword({ stateDir: home.dir, logger: noopLogger })
    assert.equal(cp.enabled(), true)
    assert.equal(cp.verify('legacy-plain-77'), true)

    const raw = readFileSync(passwordFile(home.dir), 'utf8')
    assert.ok(!raw.includes('legacy-plain-77'), '迁移后不得残留明文')
    const record = readJson(passwordFile(home.dir))
    assert.equal(record.version, 2)
    assert.equal(record.value, undefined)

    // 迁移后的校验器仍能对上旧密码，且可按新盐做零知识派生
    const kdf = cp.kdfParams(TUNNEL_ID)
    const clientKey = pbkdf2Sync('legacy-plain-77', kdf.salt, kdf.iterations, 32, 'sha256')
    assert.equal(clientKey.toString('base64url'), cp.derivedKey(TUNNEL_ID).toString('base64url'))
  } finally {
    home.cleanup()
  }
})

test('仅存旧 hash 的历史文件仍可校验，但不提供零知识派生态', () => {
  const home = tempHome()
  try {
    // 旧版 digest：sha256('dsh-remote.connect-password.v1\\0' + password) base64url
    const legacyHash = createHash('sha256')
      .update(`dsh-remote.connect-password.v1\u0000old-pass-42`)
      .digest('base64url')
    writeFileSync(passwordFile(home.dir), JSON.stringify({ hash: legacyHash }))

    const cp = new ConnectPassword({ stateDir: home.dir, logger: noopLogger })
    assert.equal(cp.enabled(), true)
    assert.equal(cp.verify('old-pass-42'), true)
    assert.equal(cp.verify('nope'), false)
    assert.equal(cp.kdfParams(TUNNEL_ID), null)
    assert.equal(cp.derivedKey(TUNNEL_ID), null)
    assert.equal(cp.describe().format, 'legacy-hash')
  } finally {
    home.cleanup()
  }
})

test('配置/环境变量口令走无状态派生，不落盘明文', () => {
  const home = tempHome()
  try {
    const cp = new ConnectPassword({ stateDir: home.dir, configPassword: 'env-pass-31', logger: noopLogger })
    assert.equal(cp.enabled(), true)
    assert.equal(cp.plaintext(), null)
    assert.equal(cp.describe().format, 'memory')

    const kdf = cp.kdfParams(TUNNEL_ID)
    assert.equal(kdf.salt, passwordKdfSalt(TUNNEL_ID))
    assert.equal(
      cp.derivedKey(TUNNEL_ID).toString('base64url'),
      derivePasswordKey('env-pass-31', TUNNEL_ID).toString('base64url'),
    )
    assert.equal(cp.kdfParams(''), null, '缺 tunnelId 时不能给出可复用盐值')
    assert.equal(cp.verify('env-pass-31'), true)
  } finally {
    home.cleanup()
  }
})

test('改密码会换盐与指纹，旧派生密钥立即失效', () => {
  const home = tempHome()
  try {
    const cp = new ConnectPassword({ stateDir: home.dir, logger: noopLogger })
    cp.set('first-pass')
    const firstFingerprint = cp.fingerprint()
    const firstKey = cp.derivedKey(TUNNEL_ID)

    cp.set('second-pass')
    assert.notEqual(cp.fingerprint(), firstFingerprint)
    assert.notEqual(cp.derivedKey(TUNNEL_ID).toString('base64url'), firstKey.toString('base64url'))
    assert.equal(cp.verify('first-pass'), false)
    assert.equal(cp.verify('second-pass'), true)
  } finally {
    home.cleanup()
  }
})
