import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chmodSync, existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:http'
import { loadConfig } from '../src/config.mjs'
import {
  Tunnel,
  countQuicFailures,
  detectFakeIpInterception,
  detectRateLimitError,
  isLocalNetworkHealthError,
  parseMetricsOrigin,
  probeCloudflaredReady,
  summarizeTunnelLogError,
} from '../src/tunnel.mjs'

const noopLogger = { info() {}, warn() {}, error() {} }

test('tunnel 日志诊断：识别 198.18.x Fake-IP / VPN 拦截与 QUIC 建连失败', () => {
  const sample = [
    '2026-12-01T10:00:01Z ERR Failed to dial a quic connection error="failed to dial to edge with quic: timeout: no recent network activity" connIndex=0 ip=198.18.0.67',
    '2026-12-01T10:00:03Z ERR Failed to dial a quic connection error="timeout" connIndex=1 ip=198.18.0.68',
  ].join('\n')

  assert.equal(detectFakeIpInterception(sample), true)
  assert.equal(countQuicFailures(sample), 2)

  const autoSummary = summarizeTunnelLogError(sample, { protocol: 'auto' })
  assert.match(autoSummary, /198\.18\.x/)
  assert.match(autoSummary, /HTTP\/2/)

  const http2Summary = summarizeTunnelLogError(sample, { protocol: 'http2' })
  assert.match(http2Summary, /198\.18\.x/)
  assert.match(http2Summary, /直连|TUN/)
})

test('Tunnel auto 协议：遇到 198.18.x QUIC 拦截时自动切换 --protocol http2 建连，且 stop(keepProcess=false) 清理进程与状态', async () => {
  if (process.platform === 'win32') return
  const dir = mkdtempSync(join(tmpdir(), 'dsh-remote-tunnel-'))
  mkdirSync(join(dir, 'state'), { recursive: true })
  mkdirSync(join(dir, 'logs'), { recursive: true })

  // 伪造 cloudflared：默认(QUIC)打印 198.18.0.67 QUIC 超时，收到 --protocol http2 后立即输出可用 URL
  const fakeBin = join(dir, 'fake-cloudflared.mjs')
  writeFileSync(fakeBin, [
    `#!${process.execPath}`,
    'const args = process.argv.slice(2)',
    'if (args.includes("--version")) { console.log("cloudflared version 2026.0.0"); process.exit(0) }',
    'const protoIdx = args.indexOf("--protocol")',
    'const proto = protoIdx >= 0 ? args[protoIdx + 1] : "auto"',
    'if (proto === "http2") {',
    '  console.log("INF Your quick Tunnel has been created! Visit it at: https://http2-fallback-test.trycloudflare.com")',
    '} else {',
    '  console.error("ERR Failed to dial a quic connection error=\\"timeout\\" connIndex=0 ip=198.18.0.67")',
    '  console.error("ERR Failed to dial a quic connection error=\\"timeout\\" connIndex=1 ip=198.18.0.68")',
    '}',
    'setInterval(() => {}, 60000)',
  ].join('\n'))
  chmodSync(fakeBin, 0o755)

  const config = loadConfig({
    env: { ...process.env, DSH_REMOTE_HOME: dir },
    cli: {
      home: dir,
      listen: { host: '127.0.0.1', port: 44699 },
      public: { mode: 'quick', protocol: 'auto', cloudflared: fakeBin },
      tunnel: { urlWaitMs: 12_000, restartBackoffMs: 200, maxBackoffMs: 1000, healthIntervalMs: 60_000 },
    },
  })

  let assignedUrl = null
  const states = []
  const tunnel = new Tunnel({
    config,
    logger: noopLogger,
    onUrl: (url) => { assignedUrl = url },
    onState: (state) => { states.push(state) },
  })

  try {
    await tunnel.start()
    const deadline = Date.now() + 10_000
    while (!assignedUrl && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 150))
    }
    assert.equal(assignedUrl, 'https://http2-fallback-test.trycloudflare.com')
    const st = tunnel.status()
    assert.equal(st.protocol, 'http2')
    assert.equal(st.state, 'running')
    assert.equal(st.lastError, null)
    assert.equal(states.includes('backoff'), true)
    assert.equal(existsSync(join(dir, 'state', 'tunnel.json')), true)

    const pid = st.pid
    assert.equal(Number.isInteger(pid) && pid > 0, true)

    await tunnel.stop({ keepProcess: false })
    assert.equal(existsSync(join(dir, 'state', 'tunnel.json')), false)
    let alive = false
    try {
      process.kill(pid, 0)
      alive = true
    } catch {}
    assert.equal(alive, false, 'cloudflared child must be terminated when keepProcess=false')
  } finally {
    await tunnel.stop({ keepProcess: false }).catch(() => {})
    rmSync(dir, { recursive: true, force: true })
  }
})

test('tunnel 健康检查：本地 /ready=200 时本机回环 ENOTFOUND/TLS 错误不误杀健康隧道，/ready=503 才触发重启', async () => {
  if (process.platform === 'win32') return
  assert.equal(
    parseMetricsOrigin('2026-12-01T17:17:53Z INF Starting metrics server on 127.0.0.1:20241/metrics\n'),
    '127.0.0.1:20241',
  )
  assert.equal(isLocalNetworkHealthError(new Error('request https://x.trycloudflare.com/__dsh/health failed: fetch failed (getaddrinfo ENOTFOUND x.trycloudflare.com)')), true)
  assert.equal(isLocalNetworkHealthError(new Error('HTTP 530')), false)

  let readyStatus = 200
  let readyConnections = 1
  const metricsServer = createServer((req, res) => {
    if (req.url === '/ready') {
      res.writeHead(readyStatus, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ status: readyStatus, readyConnections }))
      return
    }
    res.writeHead(404)
    res.end()
  })
  await new Promise((resolve) => metricsServer.listen(0, '127.0.0.1', resolve))
  const metricsPort = metricsServer.address().port
  const metricsOrigin = `127.0.0.1:${metricsPort}`

  const readyOk = await probeCloudflaredReady(metricsOrigin)
  assert.equal(readyOk.reachable, true)
  assert.equal(readyOk.ready, true)

  const dir = mkdtempSync(join(tmpdir(), 'dsh-remote-health-'))
  mkdirSync(join(dir, 'state'), { recursive: true })
  mkdirSync(join(dir, 'logs'), { recursive: true })

  const fakeBin = join(dir, 'fake-cloudflared-health.mjs')
  writeFileSync(fakeBin, [
    `#!${process.execPath}`,
    'const args = process.argv.slice(2)',
    'if (args.includes("--version")) { console.log("cloudflared version 2026.0.0"); process.exit(0) }',
    'console.log("INF Your quick Tunnel has been created! Visit it at: https://nonexistent-hairpin-unit-test-9999.trycloudflare.com")',
    `console.log("INF Starting metrics server on ${metricsOrigin}/metrics")`,
    'setInterval(() => {}, 60000)',
  ].join('\n'))
  chmodSync(fakeBin, 0o755)

  const config = loadConfig({
    env: { ...process.env, DSH_REMOTE_HOME: dir },
    cli: {
      home: dir,
      listen: { host: '127.0.0.1', port: 44698 },
      public: { mode: 'quick', protocol: 'http2', cloudflared: fakeBin },
      tunnel: {
        urlWaitMs: 8_000,
        healthIntervalMs: 120,
        healthTimeoutMs: 500,
        unhealthyThreshold: 2,
        startupGraceMs: 0,
        restartBackoffMs: 150,
        maxBackoffMs: 500,
      },
    },
  })

  const tunnel = new Tunnel({ config, logger: noopLogger })
  try {
    await tunnel.start()
    const firstPid = tunnel.status().pid
    assert.equal(tunnel.status().metricsOrigin, metricsOrigin)

    // 连续跑多轮健康检查：公网域名必然 ENOTFOUND，但本地 /ready=200，隧道必须保持存活零重启
    await new Promise((r) => setTimeout(r, 700))
    const mid = tunnel.status()
    assert.equal(mid.state, 'running')
    assert.equal(mid.restarts, 0)
    assert.equal(mid.failures, 0)
    assert.equal(mid.pid, firstPid)

    // 当本地 /ready 变为 503（边缘断连），超过 30s 启动缓冲后应触发重启
    tunnel.urlAssignedAt = Date.now() - 40_000
    readyStatus = 503
    readyConnections = 0
    const deadline = Date.now() + 5_000
    while (tunnel.status().restarts === 0 && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 100))
    }
    assert.equal(tunnel.status().restarts >= 1, true, 'tunnel must restart when local /ready reports 503')
  } finally {
    await tunnel.stop({ keepProcess: false }).catch(() => {})
    await new Promise((resolve) => metricsServer.close(resolve))
    rmSync(dir, { recursive: true, force: true })
  }
})

test('tunnel 日志解析：绝不把报错日志中的 https://api.trycloudflare.com/tunnel 误当成隧道域名', async () => {
  if (process.platform === 'win32') return
  const dir = mkdtempSync(join(tmpdir(), 'dsh-remote-api-url-'))
  mkdirSync(join(dir, 'state'), { recursive: true })
  mkdirSync(join(dir, 'logs'), { recursive: true })

  // 第一次启动打印 api.trycloudflare.com 报错并退出（code=1），第二次启动返回真实多词域名
  const marker = join(dir, 'attempt.txt')
  const fakeBin = join(dir, 'fake-cloudflared-api-err.mjs')
  writeFileSync(fakeBin, [
    `#!${process.execPath}`,
    'import { existsSync, writeFileSync } from "node:fs"',
    'const args = process.argv.slice(2)',
    'if (args.includes("--version")) { console.log("cloudflared version 2026.0.0"); process.exit(0) }',
    `if (!existsSync(${JSON.stringify(marker)})) {`,
    `  writeFileSync(${JSON.stringify(marker)}, "1")`,
    '  console.error("ERR failed to request quick Tunnel: Post \\"https://api.trycloudflare.com/tunnel\\": EOF")',
    '  process.exit(1)',
    '}',
    'console.log("INF Your quick Tunnel has been created! Visit it at: https://alpha-beta-gamma-delta.trycloudflare.com")',
    'setInterval(() => {}, 60000)',
  ].join('\n'))
  chmodSync(fakeBin, 0o755)

  const config = loadConfig({
    env: { ...process.env, DSH_REMOTE_HOME: dir },
    cli: {
      home: dir,
      listen: { host: '127.0.0.1', port: 44697 },
      public: { mode: 'quick', protocol: 'http2', cloudflared: fakeBin },
      tunnel: { urlWaitMs: 6_000, restartBackoffMs: 150, maxBackoffMs: 500, healthIntervalMs: 60_000 },
    },
  })

  const urls = []
  const tunnel = new Tunnel({ config, logger: noopLogger, onUrl: (u) => urls.push(u) })
  try {
    await tunnel.start()
    const deadline = Date.now() + 8_000
    while (urls.length === 0 && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 120))
    }
    assert.deepEqual(urls, ['https://alpha-beta-gamma-delta.trycloudflare.com'])
  } finally {
    await tunnel.stop({ keepProcess: false }).catch(() => {})
    rmSync(dir, { recursive: true, force: true })
  }
})

test('tunnel HTTP 429 限流：快速识别不空等 45s、禁止重复并发重启并进入指数退避', async () => {
  if (process.platform === 'win32') return
  const sample429 = '2026-12-02T04:01:00Z ERR failed to unmarshal quick Tunnel: invalid character \'T\' looking for beginning of value\n2026-12-02T04:01:00Z ERR failed to request quick Tunnel: quick tunnel provisioning failed with status 429\n'
  assert.equal(detectRateLimitError(sample429), true)
  const msg = summarizeTunnelLogError(sample429, { protocol: 'http2' })
  assert.match(msg, /429|限流/)

  const dir = mkdtempSync(join(tmpdir(), 'dsh-remote-429-'))
  mkdirSync(join(dir, 'state'), { recursive: true })
  mkdirSync(join(dir, 'logs'), { recursive: true })

  const fakeBin = join(dir, 'fake-cloudflared-429.mjs')
  writeFileSync(fakeBin, [
    `#!${process.execPath}`,
    'const args = process.argv.slice(2)',
    'if (args.includes("--version")) { console.log("cloudflared version 2026.0.0"); process.exit(0) }',
    'console.error("ERR failed to request quick Tunnel: quick tunnel provisioning failed with status 429")',
    'setTimeout(() => process.exit(1), 50)',
  ].join('\n'))
  chmodSync(fakeBin, 0o755)

  const config = loadConfig({
    env: { ...process.env, DSH_REMOTE_HOME: dir },
    cli: {
      home: dir,
      listen: { host: '127.0.0.1', port: 44696 },
      public: { mode: 'quick', protocol: 'auto', cloudflared: fakeBin },
      tunnel: { urlWaitMs: 25_000, restartBackoffMs: 200, maxBackoffMs: 1000, healthIntervalMs: 60_000 },
    },
  })

  const tunnel = new Tunnel({ config, logger: noopLogger })
  try {
    const t0 = Date.now()
    await tunnel.start()
    const elapsed = Date.now() - t0
    assert.equal(elapsed < 4_000, true, `429 should fast-fail instead of waiting urlWaitMs (elapsed=${elapsed}ms)`)
    const st = tunnel.status()
    assert.equal(st.state, 'backoff')
    assert.equal(st.rateLimited, true)
    assert.equal(st.restarts, 1, 'child exit must not double-schedule a second restart')
    const retryMs = typeof st.nextRetryAt === 'number' ? st.nextRetryAt : Date.parse(String(st.nextRetryAt || ''))
    assert.equal(Number.isFinite(retryMs) && retryMs > Date.now() + 10_000, true)
    assert.match(String(st.lastError || ''), /429|限流/)
  } finally {
    await tunnel.stop({ keepProcess: false }).catch(() => {})
    rmSync(dir, { recursive: true, force: true })
  }
})

test('Tunnel quick 模式：显式 --config 隔离全局 ~/.cloudflared/config.yml，named 模式不注入该配置', async () => {
  if (process.platform === 'win32') return
  const dir = mkdtempSync(join(tmpdir(), 'dsh-remote-quickcfg-'))
  mkdirSync(join(dir, 'state'), { recursive: true })
  mkdirSync(join(dir, 'logs'), { recursive: true })

  const argsFile = join(dir, 'spawn-args.json')
  const fakeBin = join(dir, 'fake-cloudflared.mjs')
  writeFileSync(fakeBin, [
    `#!${process.execPath}`,
    "import { writeFileSync } from 'node:fs'",
    'const args = process.argv.slice(2)',
    'if (args.includes("--version")) { console.log("cloudflared version 2026.0.0"); process.exit(0) }',
    `writeFileSync(${JSON.stringify(argsFile)}, JSON.stringify(args))`,
    'console.log("INF Your quick Tunnel has been created! Visit it at: https://quick-config-test.trycloudflare.com")',
    'setInterval(() => {}, 60000)',
  ].join('\n'))
  chmodSync(fakeBin, 0o755)

  const baseCli = {
    home: dir,
    listen: { host: '127.0.0.1', port: 44695 },
    public: { mode: 'quick', protocol: 'http2', cloudflared: fakeBin },
    tunnel: { urlWaitMs: 12_000, restartBackoffMs: 200, maxBackoffMs: 1000, healthIntervalMs: 60_000 },
  }
  const config = loadConfig({ env: { ...process.env, DSH_REMOTE_HOME: dir }, cli: baseCli })
  const tunnel = new Tunnel({ config, logger: noopLogger })
  try {
    await tunnel.start()
    const deadline = Date.now() + 8_000
    while (!existsSync(argsFile) && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 100))
    }
    assert.equal(existsSync(argsFile), true, 'cloudflared 必须被拉起')
    const args = JSON.parse(readFileSync(argsFile, 'utf8'))
    const idx = args.indexOf('--config')
    assert.equal(idx >= 0, true, 'quick 模式必须显式传 --config，否则会继承全局 ~/.cloudflared/config.yml 的 ingress')
    const quickConfigPath = args[idx + 1]
    assert.equal(quickConfigPath, join(dir, 'state', 'cloudflared-quick.yml'))
    assert.equal(existsSync(quickConfigPath), true)
    const body = readFileSync(quickConfigPath, 'utf8')
    assert.match(body, /no-autoupdate:\s*true/u)
    assert.equal(body.trim().length > 0, true, '隔离配置不能为空，cloudflared 遇到空文件会直接退出')
    await tunnel.stop({ keepProcess: false })
  } finally {
    await tunnel.stop({ keepProcess: false }).catch(() => {})
    rmSync(dir, { recursive: true, force: true })
  }

  // named 模式不得注入 quick 隔离配置（named 走 token / 用户自己的 --config）
  const namedDir = mkdtempSync(join(tmpdir(), 'dsh-remote-namedcfg-'))
  mkdirSync(join(namedDir, 'state'), { recursive: true })
  mkdirSync(join(namedDir, 'logs'), { recursive: true })
  const namedArgsFile = join(namedDir, 'spawn-args.json')
  const namedBin = join(namedDir, 'fake-cloudflared.mjs')
  writeFileSync(namedBin, [
    `#!${process.execPath}`,
    "import { writeFileSync } from 'node:fs'",
    'const args = process.argv.slice(2)',
    'if (args.includes("--version")) { console.log("cloudflared version 2026.0.0"); process.exit(0) }',
    `writeFileSync(${JSON.stringify(namedArgsFile)}, JSON.stringify(args))`,
    'setInterval(() => {}, 60000)',
  ].join('\n'))
  chmodSync(namedBin, 0o755)
  const namedCfg = loadConfig({
    env: { ...process.env, DSH_REMOTE_HOME: namedDir },
    cli: {
      home: namedDir,
      listen: { host: '127.0.0.1', port: 44694 },
      public: { mode: 'named', cloudflared: namedBin, tunnelToken: 'tok_abcdefghijklmnopqrstuvwx' },
      tunnel: { urlWaitMs: 2_000, restartBackoffMs: 200, maxBackoffMs: 1000, healthIntervalMs: 60_000 },
    },
  })
  const namedTunnel = new Tunnel({ config: namedCfg, logger: noopLogger })
  try {
    await namedTunnel.start().catch(() => {})
    const deadline = Date.now() + 6_000
    while (!existsSync(namedArgsFile) && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 100))
    }
    if (existsSync(namedArgsFile)) {
      const args = JSON.parse(readFileSync(namedArgsFile, 'utf8'))
      assert.equal(args.some((item) => String(item).includes('cloudflared-quick.yml')), false)
    }
  } finally {
    await namedTunnel.stop({ keepProcess: false }).catch(() => {})
    rmSync(namedDir, { recursive: true, force: true })
  }
})
