import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { RemoteGateway, inspectLink, parseGatewayLink, resolveNodeRuntime } from '../modules/remote/host.js'

function tempHome() {
  const dir = mkdtempSync(join(tmpdir(), 'botmode-remote-'))
  mkdirSync(join(dir, 'state'), { recursive: true })
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) }
}

const LINK = 'https://unit-test-tunnel.trycloudflare.com/#k=TEST_PSK_PLACEHOLDER_0123456789abcdefghijkl'
const noopLogger = { info() {}, warn() {}, error() {} }

test('parseGatewayLink：fragment 密钥、query token 与非法输入', () => {
  const fragment = parseGatewayLink(LINK)
  assert.equal(fragment.origin, 'https://unit-test-tunnel.trycloudflare.com')
  assert.equal(fragment.key, 'TEST_PSK_PLACEHOLDER_0123456789abcdefghijkl')
  assert.equal(fragment.token, null)

  const query = parseGatewayLink('https://gw.example.com:8443/?token=abc123')
  assert.equal(query.origin, 'https://gw.example.com:8443')
  assert.equal(query.token, 'abc123')
  assert.equal(query.key, null)

  assert.equal(parseGatewayLink('not a url'), null)
  assert.equal(parseGatewayLink('ftp://x'), null)
  assert.equal(parseGatewayLink(''), null)
})

test('inspectLink：网关 / SSH / 缺凭证', () => {
  assert.deepEqual(
    { valid: inspectLink(LINK).valid, kind: inspectLink(LINK).kind, hasKey: inspectLink(LINK).hasKey },
    { valid: true, kind: 'gateway', hasKey: true },
  )
  assert.equal(inspectLink('ssh://me@10.0.0.5:22').kind, 'ssh')
  assert.equal(inspectLink('me@host.example:2222').kind, 'ssh')
  const bare = inspectLink('https://gw.example.com/#nothing')
  assert.equal(bare.valid, false)
  assert.equal(bare.reason, 'missing-credential')
  assert.equal(inspectLink('').reason, 'empty')
})

test('status：未启动时读不到 runtime，也不会崩', async () => {
  const home = tempHome()
  try {
    const gateway = new RemoteGateway({ home: home.dir, bin: '/nonexistent/dsh-remote.mjs', logger: noopLogger })
    const state = await gateway.status()
    assert.equal(state.running, false)
    assert.equal(state.healthy, false)
    assert.equal(state.link, null)
  } finally {
    home.cleanup()
  }
})

test('status：读取运行态、链接、token 与二维码', async () => {
  const home = tempHome()
  try {
    writeFileSync(join(home.dir, 'state', 'runtime.json'), JSON.stringify({
      pid: process.pid,
      startedAt: new Date().toISOString(),
      listen: { host: '127.0.0.1', port: 49123 },
      publicUrl: 'https://unit-test-tunnel.trycloudflare.com',
      link: LINK,
      pskKid: 'kid-123',
      tunnel: { mode: 'quick', state: 'running', url: 'https://unit-test-tunnel.trycloudflare.com', restarts: 0 },
    }))
    writeFileSync(join(home.dir, 'link.txt'), `${LINK}\n`)
    const gateway = new RemoteGateway({ home: home.dir, bin: '/nonexistent/dsh-remote.mjs', logger: noopLogger })
    const state = await gateway.status()
    assert.equal(state.running, true)
    assert.equal(state.healthy, false) // 没有真实 relay 在监听
    assert.equal(state.link, LINK)
    assert.equal(state.token, 'TEST_PSK_PLACEHOLDER_0123456789abcdefghijkl')
    assert.equal(state.keyKind, 'psk')
    assert.equal(state.pskKid, 'kid-123')
    assert.equal(state.tunnel.mode, 'quick')
    assert.equal(state.qrDataUrl.startsWith('data:image/svg+xml;base64,'), true)
    assert.equal(state.svg.startsWith('<svg'), true)
  } finally {
    home.cleanup()
  }
})

test('CLI 缺失时 up 立刻报错而不是挂住', async () => {
  const home = tempHome()
  try {
    const gateway = new RemoteGateway({
      home: home.dir,
      bin: join(home.dir, 'missing-cli.mjs'),
      logger: noopLogger,
    })
    await assert.rejects(gateway.up(), /失败/)
  } finally {
    home.cleanup()
  }
})

test('inspectLink 方法可直接给客户端调用', () => {
  const gateway = new RemoteGateway({ home: '/tmp', bin: '/nonexistent', logger: noopLogger })
  const result = gateway.inspectLink(LINK)
  assert.equal(result.valid, true)
  assert.equal(result.kind, 'gateway')
})

test('默认内置 dsh-remote CLI 开箱即用，且 recordUpstreamHintFromRequest 跳过 relay cookie', async () => {
  const { existsSync, readFileSync } = await import('node:fs')
  const home = tempHome()
  try {
    const gateway = new RemoteGateway({ home: home.dir, logger: noopLogger, useSystemd: false })
    assert.equal(gateway.bin.endsWith(join('remote', 'bin', 'dsh-remote.mjs')), true)
    assert.equal(existsSync(gateway.bin), true)

    // 只有 dsh-auth-relay 时应跳过（避免自循环）
    const skipped = await gateway.recordUpstreamHintFromRequest({
      socket: { localAddress: '::ffff:198.51.100.10', localPort: 3080 },
      headers: { cookie: 'dsh-auth-relay=self-loop-token' },
    })
    assert.equal(skipped, false)

    // 真实 dsh-auth-* cookie 应写入 upstream-hint.json
    const saved = await gateway.recordUpstreamHintFromRequest({
      socket: { localAddress: '::ffff:198.51.100.10', localPort: 3080 },
      headers: { cookie: 'dsh-auth-relay=ignored; dsh-auth-real=abc123' },
    })
    assert.equal(saved, true)
    const hint = JSON.parse(readFileSync(join(home.dir, 'state', 'upstream-hint.json'), 'utf8'))
    assert.equal(hint.host, '198.51.100.10')
    assert.equal(hint.port, 3080)
    assert.equal(hint.cookie, 'dsh-auth-real=abc123')
    assert.equal(hint.authMode, 'cookie')

    // 同一端口已存在有效 cookie 时，无 cookie 请求不应覆盖掉 cookie
    const keepCookie = await gateway.recordUpstreamHintFromRequest({
      socket: { localAddress: '::ffff:198.51.100.10', localPort: 3080 },
      headers: {},
    })
    assert.equal(keepCookie, false)

    // 新端口的免 cookie 内嵌桌面端网关：只有 /botmode/api/state 确实免认证返回 200 才写入 authMode=none
    const http = await import('node:http')
    const authlessServer = http.createServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end('{}')
    })
    await new Promise((resolve) => authlessServer.listen(0, '127.0.0.1', resolve))
    const authlessPort = authlessServer.address().port
    try {
      const authlessSaved = await gateway.recordUpstreamHintFromRequest({
        socket: { localAddress: '127.0.0.1', localPort: authlessPort },
        headers: {},
      })
      assert.equal(authlessSaved, true)
      const hint2 = JSON.parse(readFileSync(join(home.dir, 'state', 'upstream-hint.json'), 'utf8'))
      assert.equal(hint2.port, authlessPort)
      assert.equal(hint2.cookie, null)
      assert.equal(hint2.authMode, 'none')
    } finally {
      await new Promise((resolve) => authlessServer.close(resolve))
    }
  } finally {
    home.cleanup()
  }
})

test('resolveNodeRuntime：三端 Electron 桌面版与纯 Node 兼容解析', async () => {
  const plain = await resolveNodeRuntime({
    execPath: '/usr/bin/node',
    isElectron: false,
    useCache: false,
  })
  assert.deepEqual(plain, { command: '/usr/bin/node', extraEnv: {} })

  const macElectronWithBrew = await resolveNodeRuntime({
    execPath: '/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness',
    isElectron: true,
    platform: 'darwin',
    env: {},
    useCache: false,
    probe: async (cmd) => (cmd === '/opt/homebrew/bin/node' ? 22 : 0),
  })
  assert.deepEqual(macElectronWithBrew, { command: '/opt/homebrew/bin/node', extraEnv: {} })

  const winElectronFallback = await resolveNodeRuntime({
    execPath: 'C:\\Program Files\\DeepSeek Harness\\DeepSeek Harness.exe',
    isElectron: true,
    platform: 'win32',
    env: {},
    useCache: false,
    probe: async () => 0,
  })
  assert.deepEqual(winElectronFallback, {
    command: 'C:\\Program Files\\DeepSeek Harness\\DeepSeek Harness.exe',
    extraEnv: { ELECTRON_RUN_AS_NODE: '1' },
  })
})

test('status：新进程启动中（runtime.link 为空）不应被旧 link.txt 误导', async () => {
  const home = tempHome()
  try {
    writeFileSync(join(home.dir, 'link.txt'), `${LINK}\n`)
    writeFileSync(join(home.dir, 'state', 'runtime.json'), JSON.stringify({
      pid: process.pid,
      startedAt: new Date().toISOString(),
      listen: { host: '127.0.0.1', port: 49123 },
      publicUrl: null,
      link: null,
      appLink: null,
      tunnel: { mode: 'quick', state: 'running', url: null, restarts: 0 },
    }))
    const gateway = new RemoteGateway({ home: home.dir, bin: '/nonexistent/dsh-remote.mjs', logger: noopLogger })
    const state = await gateway.status({ qr: false })
    assert.equal(state.running, true)
    assert.equal(state.link, null)
    assert.equal(state.appLink, null)
  } finally {
    home.cleanup()
  }
})

test('rotateApp 与 rotate 进程内直写密钥环与运行态：不依赖外部 spawn，无 ENOENT 且即时生效', async () => {
  const { readFileSync } = await import('node:fs')
  const home = tempHome()
  try {
    const oldAppLink = 'https://unit-test-tunnel.trycloudflare.com/?token=old-app-token-12345'
    writeFileSync(join(home.dir, 'state', 'runtime.json'), JSON.stringify({
      pid: process.pid,
      startedAt: new Date().toISOString(),
      listen: { host: '127.0.0.1', port: 49123 },
      publicUrl: 'https://unit-test-tunnel.trycloudflare.com',
      link: LINK,
      appLink: oldAppLink,
      pskKid: 'kid-old',
      tunnel: { mode: 'quick', state: 'running', url: 'https://unit-test-tunnel.trycloudflare.com', restarts: 0 },
    }))
    writeFileSync(join(home.dir, 'link.txt'), `${LINK}\n`)

    // 故意把 bin 设为不存在的路径，验证 rotateApp / rotate 不再走脆弱的子进程 spawn
    const gateway = new RemoteGateway({
      home: home.dir,
      bin: '/nonexistent/dsh-remote.mjs',
      logger: noopLogger,
      useSystemd: false,
    })

    const appRotated = await gateway.rotateApp()
    assert.equal(appRotated.rotated, true)
    assert.equal(Boolean(appRotated.appLink), true)
    assert.notEqual(appRotated.appLink, oldAppLink)
    assert.equal(appRotated.appLink.startsWith('https://unit-test-tunnel.trycloudflare.com/?token='), true)
    assert.equal(appRotated.appQrDataUrl.startsWith('data:image/svg+xml;base64,'), true)
    const runtimeAfterApp = JSON.parse(readFileSync(join(home.dir, 'state', 'runtime.json'), 'utf8'))
    assert.equal(runtimeAfterApp.appLink, appRotated.appLink)

    const pskRotated = await gateway.rotate()
    assert.equal(pskRotated.rotated, true)
    assert.equal(Boolean(pskRotated.link), true)
    assert.notEqual(pskRotated.link, LINK)
    assert.equal(pskRotated.link.startsWith('https://unit-test-tunnel.trycloudflare.com/#k='), true)
    const linkFile = readFileSync(join(home.dir, 'link.txt'), 'utf8').trim()
    assert.equal(linkFile, pskRotated.link)
  } finally {
    home.cleanup()
  }
})

test('resolveNodeRuntime：即使 isElectron=false，识别 macOS .app 路径仍优先探测系统 node 并避免缓存坏回退', async () => {
  const macAppPath = '/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness'
  const resolved = await resolveNodeRuntime({
    execPath: macAppPath,
    isElectron: false,
    platform: 'darwin',
    env: {},
    useCache: false,
    probe: async (cmd) => (cmd === '/opt/homebrew/bin/node' ? 22 : 0),
  })
  assert.deepEqual(resolved, { command: '/opt/homebrew/bin/node', extraEnv: {} })
})

test('端到端：RemoteGateway.rotateApp() 进程内轮换后，运行中的 supervisor 快速热重载并吊销旧 App 会话', async () => {
  const http = await import('node:http')
  const { loadConfig } = await import('../modules/remote/src/config.mjs')
  const { startSupervisor } = await import('../modules/remote/src/supervisor.mjs')
  const home = tempHome()
  const upstreamServer = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ ok: true, path: req.url }))
  })
  await new Promise((resolve) => upstreamServer.listen(0, '127.0.0.1', resolve))
  const upstreamPort = upstreamServer.address().port
  let supervisor = null
  try {
    writeFileSync(join(home.dir, 'state', 'upstream-hint.json'), JSON.stringify({
      host: '127.0.0.1',
      port: upstreamPort,
      cookie: null,
      authMode: 'none',
      pid: process.pid,
      updatedAt: Date.now(),
    }))
    writeFileSync(join(home.dir, 'config.json'), JSON.stringify({
      version: 1,
      listen: { host: '127.0.0.1', port: 0 },
      public: { mode: 'none' },
      upstream: { mode: 'auto', logs: [] },
      proxy: { appBridge: true, publicUrl: 'http://127.0.0.1' },
    }))
    const config = loadConfig({
      configPath: join(home.dir, 'config.json'),
      env: { ...process.env, DSH_REMOTE_HOME: home.dir },
    })
    supervisor = await startSupervisor({ config, logger: noopLogger, registerSignals: false })
    const relayPort = supervisor.runtime.listen.port
    const base = `http://127.0.0.1:${relayPort}`
    // 1. 用旧 appLink 换取 cookie，确认可正常访问
    const oldAppLink = supervisor.runtime.appLink
    const oldToken = new URL(oldAppLink).searchParams.get('token')
    const ex1 = await fetch(`${base}/?token=${oldToken}`, { redirect: 'manual' })
    assert.equal(ex1.status, 303)
    const oldCookie = (ex1.headers.get('set-cookie') ?? '').split(';')[0]
    const okRes = await fetch(`${base}/api/ping`, { headers: { cookie: oldCookie } })
    assert.equal(okRes.status, 200)

    // 2. 通过 RemoteGateway.rotateApp() 轮换（故意给不存在的 bin，不走外部 spawn）
    const gateway = new RemoteGateway({
      home: home.dir,
      bin: '/nonexistent/dsh-remote.mjs',
      logger: noopLogger,
      useSystemd: false,
    })
    const rotated = await gateway.rotateApp()
    assert.equal(rotated.rotated, true)
    const newToken = new URL(rotated.appLink).searchParams.get('token')
    assert.notEqual(newToken, oldToken)

    // 3. 新 token 立刻可用，旧 token 立刻 401
    const exNew = await fetch(`${base}/?token=${newToken}`, { redirect: 'manual' })
    assert.equal(exNew.status, 303)
    const newCookie = (exNew.headers.get('set-cookie') ?? '').split(';')[0]
    const exOld = await fetch(`${base}/?token=${oldToken}`, { redirect: 'manual' })
    assert.equal(exOld.status, 401)

    // 4. 等待 supervisor 轻量 mtime 监听（<= 3s）自动吊销旧 cookie，同时保留已用新令牌换取的新 cookie
    let oldCookieRevoked = false
    for (let i = 0; i < 20; i += 1) {
      const probeRes = await fetch(`${base}/api/ping`, { headers: { cookie: oldCookie } })
      if (probeRes.status === 401) {
        oldCookieRevoked = true
        break
      }
      await new Promise((r) => setTimeout(r, 200))
    }
    assert.equal(oldCookieRevoked, true, 'supervisor must revoke old app cookie within ~2s after rotation')
    const newCookieRes = await fetch(`${base}/api/ping`, { headers: { cookie: newCookie } })
    assert.equal(newCookieRes.status, 200, 'new app cookie issued from rotated token must stay valid')
  } finally {
    await supervisor?.shutdown('test')
    await new Promise((resolve) => upstreamServer.close(resolve))
    home.cleanup()
  }
})

test('进程内自托管完整闭环：无可用外部 Node 时 up 直接进程内启动、并发去重、支持 rotateApp，且 down/dispose 安全释放不杀宿主', async () => {
  const http = await import('node:http')
  const { existsSync } = await import('node:fs')
  const home = tempHome()
  const upstreamServer = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ ok: true }))
  })
  await new Promise((resolve) => upstreamServer.listen(0, '127.0.0.1', resolve))
  const upstreamPort = upstreamServer.address().port
  let gateway = null
  try {
    writeFileSync(join(home.dir, 'state', 'upstream-hint.json'), JSON.stringify({
      host: '127.0.0.1',
      port: upstreamPort,
      cookie: null,
      authMode: 'none',
      pid: process.pid,
      updatedAt: Date.now(),
    }))
    writeFileSync(join(home.dir, 'config.json'), JSON.stringify({
      version: 1,
      listen: { host: '127.0.0.1', port: 0 },
      public: { mode: 'none' },
      upstream: { mode: 'auto', logs: [] },
      proxy: { appBridge: true, publicUrl: 'http://127.0.0.1' },
    }))

    // 模拟 Electron 禁用 RunAsNode 且宿主机无独立 node 的场景（runnable=false）
    const unrunnableRuntime = await resolveNodeRuntime({
      execPath: '/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness',
      isElectron: true,
      platform: 'darwin',
      env: {},
      useCache: false,
      probe: async () => 0,
    })
    assert.equal(unrunnableRuntime.runnable, false)

    gateway = new RemoteGateway({
      home: home.dir,
      logger: noopLogger,
      useSystemd: false,
      resolveRuntime: async () => unrunnableRuntime,
    })

    // 并发两次 up() 应单飞去重且直接进程内自托管，不触发任何 spawn
    const [upA, upB] = await Promise.all([gateway.up(), gateway.up()])
    assert.equal(upA.running, true)
    assert.equal(upA.healthy, true)
    assert.equal(upB.pid, upA.pid)
    assert.equal(upA.pid, process.pid)
    assert.equal(upA.lastAction?.mode, 'in-process')
    assert.equal(Boolean(upA.appLink), true)

    // 进程内自托管状态下轮换 App 令牌正常生效
    const rotated = await gateway.rotateApp()
    assert.equal(rotated.rotated, true)
    assert.notEqual(rotated.appLink, upA.appLink)

    // dispose() 优雅释放端口与 runtime.json，不误杀宿主进程
    const disposed = await gateway.dispose()
    assert.equal(disposed, true)
    assert.equal(existsSync(join(home.dir, 'state', 'runtime.json')), false)

    // 再次 up() 可正常重建，down() 也能安全停止而不杀 process.pid
    const up2 = await gateway.up()
    assert.equal(up2.running, true)
    assert.equal(up2.healthy, true)
    const stopped = await gateway.down()
    assert.equal(stopped.stopped, true)
    assert.equal(stopped.running, false)
  } finally {
    await gateway?.dispose?.()
    await new Promise((resolve) => upstreamServer.close(resolve))
    home.cleanup()
  }
})

test('假在线防护：隧道处于 backoff 时不暴露旧死链接，healthy=false，rotateApp 返回 tunnel-not-ready', async () => {
  const home = tempHome()
  try {
    writeFileSync(join(home.dir, 'state', 'runtime.json'), JSON.stringify({
      pid: process.pid,
      startedAt: new Date().toISOString(),
      listen: { host: '127.0.0.1', port: 49123 },
      publicUrl: 'https://stale-dead-tunnel.trycloudflare.com',
      link: LINK,
      appLink: 'https://stale-dead-tunnel.trycloudflare.com/?token=stale-token',
      pskKid: 'kid-stale',
      tunnel: {
        mode: 'quick',
        protocol: 'auto',
        state: 'backoff',
        url: null,
        restarts: 224,
        lastError: '等待 cloudflared URL 超时',
      },
    }))
    writeFileSync(join(home.dir, 'link.txt'), `${LINK}\n`)

    const gateway = new RemoteGateway({
      home: home.dir,
      bin: '/nonexistent/dsh-remote.mjs',
      logger: noopLogger,
      useSystemd: false,
    })
    const state = await gateway.status({ qr: true })
    assert.equal(state.running, true)
    assert.equal(state.healthy, false)
    assert.equal(state.tunnelReady, false)
    assert.equal(state.link, null)
    assert.equal(state.appLink, null)
    assert.equal(state.publicUrl, null)
    assert.equal(state.tunnel.state, 'backoff')
    assert.equal(state.tunnel.restarts, 224)
    assert.equal(state.tunnel.lastError, '等待 cloudflared URL 超时')

    const rotated = await gateway.rotateApp()
    assert.equal(rotated.rotated, false)
    assert.equal(rotated.error, 'tunnel-not-ready')
  } finally {
    home.cleanup()
  }
})

test('down() 彻底清理僵尸 relay 与孤儿 cloudflared 进程，并清零状态文件', async () => {
  const { spawn } = await import('node:child_process')
  const { existsSync } = await import('node:fs')
  const home = tempHome()
  const zombieRelay = spawn(process.execPath, ['-e', 'setInterval(() => {}, 60000)'], { stdio: 'ignore' })
  const orphanTunnel = spawn(process.execPath, ['-e', 'setInterval(() => {}, 60000)'], { stdio: 'ignore' })
  try {
    writeFileSync(join(home.dir, 'state', 'runtime.json'), JSON.stringify({
      pid: zombieRelay.pid,
      startedAt: new Date().toISOString(),
      listen: { host: '127.0.0.1', port: 49124 },
      publicUrl: 'https://stale.trycloudflare.com',
      link: LINK,
      appLink: 'https://stale.trycloudflare.com/?token=stale',
      tunnel: { mode: 'quick', state: 'backoff', url: null, restarts: 5, lastError: 'timeout' },
    }))
    writeFileSync(join(home.dir, 'state', 'tunnel.json'), JSON.stringify({
      mode: 'quick',
      port: 49124,
      url: 'https://stale.trycloudflare.com',
      pid: orphanTunnel.pid,
    }))
    writeFileSync(join(home.dir, 'link.txt'), `${LINK}\n`)

    const gateway = new RemoteGateway({ home: home.dir, logger: noopLogger, useSystemd: false })
    const result = await gateway.down()
    assert.equal(result.stopped, true)
    assert.equal(result.running, false)
    assert.equal(existsSync(join(home.dir, 'state', 'runtime.json')), false)
    assert.equal(existsSync(join(home.dir, 'state', 'tunnel.json')), false)
    assert.equal(existsSync(join(home.dir, 'link.txt')), false)

    const alive = (pid) => {
      try {
        process.kill(pid, 0)
        return true
      } catch {
        return false
      }
    }
    assert.equal(alive(zombieRelay.pid), false, 'zombie relay must be killed')
    assert.equal(alive(orphanTunnel.pid), false, 'orphan tunnel process must be killed')
  } finally {
    try { zombieRelay.kill('SIGKILL') } catch {}
    try { orphanTunnel.kill('SIGKILL') } catch {}
    home.cleanup()
  }
})

test('up() 检测到退化僵尸进程（tunnel=backoff）时自动清理并重建', async () => {
  const { spawn } = await import('node:child_process')
  const http = await import('node:http')
  const home = tempHome()
  const zombieRelay = spawn(process.execPath, ['-e', 'setInterval(() => {}, 60000)'], { stdio: 'ignore' })
  const upstreamServer = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ ok: true }))
  })
  await new Promise((resolve) => upstreamServer.listen(0, '127.0.0.1', resolve))
  const upstreamPort = upstreamServer.address().port
  let gateway = null
  try {
    writeFileSync(join(home.dir, 'state', 'upstream-hint.json'), JSON.stringify({
      host: '127.0.0.1',
      port: upstreamPort,
      cookie: null,
      authMode: 'none',
      pid: process.pid,
      updatedAt: Date.now(),
    }))
    writeFileSync(join(home.dir, 'config.json'), JSON.stringify({
      version: 1,
      listen: { host: '127.0.0.1', port: 0 },
      public: { mode: 'none' },
      upstream: { mode: 'auto', logs: [] },
      proxy: { appBridge: true, publicUrl: 'http://127.0.0.1' },
    }))
    writeFileSync(join(home.dir, 'state', 'runtime.json'), JSON.stringify({
      pid: zombieRelay.pid,
      startedAt: new Date().toISOString(),
      listen: { host: '127.0.0.1', port: 49125 },
      publicUrl: 'https://stale.trycloudflare.com',
      link: LINK,
      appLink: 'https://stale.trycloudflare.com/?token=stale',
      tunnel: { mode: 'quick', state: 'backoff', url: null, restarts: 10, lastError: 'timeout' },
    }))

    const unrunnable = await resolveNodeRuntime({
      execPath: '/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness',
      isElectron: true,
      platform: 'darwin',
      env: {},
      useCache: false,
      probe: async () => 0,
    })
    gateway = new RemoteGateway({
      home: home.dir,
      logger: noopLogger,
      useSystemd: false,
      resolveRuntime: async () => unrunnable,
    })

    const up = await gateway.up()
    assert.equal(up.running, true)
    assert.equal(up.healthy, true)
    assert.equal(up.pid, process.pid)
    assert.notEqual(up.pid, zombieRelay.pid)
    let zombieStillAlive = false
    try {
      process.kill(zombieRelay.pid, 0)
      zombieStillAlive = true
    } catch {}
    assert.equal(zombieStillAlive, false, 'degraded zombie relay must be replaced on up()')
  } finally {
    await gateway?.down?.().catch(() => {})
    try { zombieRelay.kill('SIGKILL') } catch {}
    await new Promise((resolve) => upstreamServer.close(resolve))
    home.cleanup()
  }
})

test('status：cloudflared 进程已死或 relay 已停止时，绝不返回残留的失效公网链接', async () => {
  const home = tempHome()
  try {
    // 1) relay 存活但 tunnel.pid 已不存在（99999999）
    writeFileSync(join(home.dir, 'state', 'runtime.json'), JSON.stringify({
      pid: process.pid,
      startedAt: new Date().toISOString(),
      listen: { host: '127.0.0.1', port: 49126 },
      publicUrl: 'https://dead-child.trycloudflare.com',
      link: LINK,
      appLink: 'https://dead-child.trycloudflare.com/?token=dead-tok',
      tunnel: {
        mode: 'quick',
        state: 'running',
        url: 'https://dead-child.trycloudflare.com',
        pid: 99999999,
        restarts: 0,
      },
    }))
    writeFileSync(join(home.dir, 'link.txt'), `${LINK}\n`)

    const gateway = new RemoteGateway({ home: home.dir, bin: '/nonexistent/dsh-remote.mjs', logger: noopLogger, useSystemd: false })
    const deadTunnelState = await gateway.status({ qr: false })
    assert.equal(deadTunnelState.running, true)
    assert.equal(deadTunnelState.tunnelReady, false)
    assert.equal(deadTunnelState.healthy, false)
    assert.equal(deadTunnelState.link, null)
    assert.equal(deadTunnelState.appLink, null)
    assert.equal(deadTunnelState.tunnel.state, 'exited')

    // 2) relay 已停止（pid 不存在），即使残留 runtime.json 和 link.txt 也不应返回旧死链
    writeFileSync(join(home.dir, 'state', 'runtime.json'), JSON.stringify({
      pid: 99999998,
      startedAt: new Date().toISOString(),
      listen: { host: '127.0.0.1', port: 49126 },
      publicUrl: 'https://stopped-relay.trycloudflare.com',
      link: LINK,
      appLink: 'https://stopped-relay.trycloudflare.com/?token=dead-tok',
      tunnel: { mode: 'quick', state: 'running', url: 'https://stopped-relay.trycloudflare.com', restarts: 0 },
    }))
    const stoppedState = await gateway.status({ qr: false })
    assert.equal(stoppedState.running, false)
    assert.equal(stoppedState.healthy, false)
    assert.equal(stoppedState.link, null)
    assert.equal(stoppedState.appLink, null)
    assert.equal(stoppedState.publicUrl, null)
  } finally {
    home.cleanup()
  }
})