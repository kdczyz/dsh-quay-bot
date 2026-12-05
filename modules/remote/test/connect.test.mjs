import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { join } from 'node:path'
import { DEFAULTS } from '../src/config.mjs'
import { KeyRing, keyRingPath } from '../src/keys.mjs'
import { SessionStore } from '../src/sessions.mjs'
import { Upstream } from '../src/upstream.mjs'
import { createEdge } from '../src/proxy.mjs'
import { ConnectPassword } from '../src/password.mjs'
import { tempHome, startFakeUpstream } from './helpers.mjs'

const noopLogger = { info() {}, warn() {}, error() {} }

async function makeEdge({ password = null, fake }) {
  const home = tempHome()
  const config = {
    ...structuredClone(DEFAULTS),
    home: home.dir,
    stateDir: join(home.dir, 'state'),
    logs: { ...DEFAULTS.logs, dir: join(home.dir, 'logs') },
    listen: { host: '127.0.0.1', port: 0 },
    public: { ...DEFAULTS.public, mode: 'none' },
    proxy: { ...DEFAULTS.proxy, appBridge: false },
    upstream: {
      ...DEFAULTS.upstream,
      mode: 'fixed',
      port: fake.port,
      launchToken: fake.token,
      discoverIntervalMs: 60_000,
    },
  }
  const keys = new KeyRing({ statePath: keyRingPath(config.stateDir), logger: noopLogger })
  const sessions = new SessionStore({ logger: noopLogger })
  const upstream = new Upstream({ config, logger: noopLogger })
  await upstream.start()
  await upstream.waitReady({ timeoutMs: 5000 })
  const cp = password === null
    ? new ConnectPassword({ stateDir: config.stateDir, configPassword: null })
    : new ConnectPassword({ stateDir: config.stateDir, configPassword: password })
  const edge = createEdge({ config, keys, sessions, upstream, logger: noopLogger, connectPassword: cp })
  const address = await edge.listen()
  const base = `http://127.0.0.1:${String(address.port)}`
  return { home, config, edge, sessions, upstream, cp, base }
}

let fake
before(async () => { fake = await startFakeUpstream() })
after(async () => { await fake.close() })

test('connect 入口：未设置密码返回 503', async () => {
  const ctx = await makeEdge({ fake })
  try {
    const res = await fetch(`${ctx.base}/__dsh/connect?password=x`)
    assert.equal(res.status, 503)
    const body = await res.json()
    assert.equal(body.error, 'connect_password_not_set')
  } finally {
    await ctx.edge.close(); ctx.sessions.close(); ctx.upstream.stop(); ctx.home.cleanup()
  }
})

test('connect 入口：正确密码换发会话 cookie，错误密码 401', async () => {
  const ctx = await makeEdge({ password: 's3cret-pass', fake })
  try {
    const bad = await fetch(`${ctx.base}/__dsh/connect?password=wrong`)
    assert.equal(bad.status, 401)
    assert.equal((await bad.json()).error, 'bad_connect_password')

    const ok = await fetch(`${ctx.base}/__dsh/connect?password=s3cret-pass&format=json`, { redirect: 'manual' })
    assert.equal(ok.status, 200)
    const cookie = ok.headers.get('set-cookie') || ''
    assert.match(cookie, /dsh-auth-relay=/)
    assert.equal((await ok.json()).ok, true)
  } finally {
    await ctx.edge.close(); ctx.sessions.close(); ctx.upstream.stop(); ctx.home.cleanup()
  }
})

test('connect 入口：上游 launch token 变化后强制续期仍能连接（模拟网关重启）', async () => {
  const ctx = await makeEdge({ password: 'gw-restart', fake })
  try {
    // 模拟网关重启：launch token 变了
    ctx.upstream.info.launchToken = 'brand-new-launch-token-after-restart'
    const ok = await fetch(`${ctx.base}/__dsh/connect?password=gw-restart&format=json`, { redirect: 'manual' })
    assert.equal(ok.status, 200)
    assert.match(ok.headers.get('set-cookie') || '', /dsh-auth-relay=/)
  } finally {
    await ctx.edge.close(); ctx.sessions.close(); ctx.upstream.stop(); ctx.home.cleanup()
  }
})

test('ConnectPassword：set 落盘、verify 恒定、clear 关闭', async () => {
  const home = tempHome()
  const cp = new ConnectPassword({ stateDir: join(home.dir, 'state') })
  assert.equal(cp.enabled(), false)
  assert.equal(cp.set('my-pass'), true)
  assert.equal(cp.enabled(), true)
  assert.equal(cp.verify('my-pass'), true)
  assert.equal(cp.verify('nope'), false)
  assert.equal(cp.set(''), true)
  assert.equal(cp.enabled(), false)
  home.cleanup()
})
