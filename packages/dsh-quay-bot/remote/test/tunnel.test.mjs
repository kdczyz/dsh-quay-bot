import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chmodSync, existsSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadConfig } from '../src/config.mjs'
import {
  Tunnel,
  countQuicFailures,
  detectFakeIpInterception,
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
