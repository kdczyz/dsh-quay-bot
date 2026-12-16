import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import vm from 'node:vm'
import { BotTerminalManager, xtermBundleScript } from '../modules/terminal/host.js'

class FakeWs extends EventEmitter {
  constructor() {
    super()
    this.readyState = 1
    this.bufferedAmount = 0
    this.sent = []
    this.pings = 0
    this.closed = false
  }
  send(frame) { this.sent.push(frame) }
  ping() { this.pings += 1 }
  close() {
    if (this.closed) return
    this.closed = true
    this.readyState = 3
    this.emit('close')
  }
}

test('xtermBundleScript exposes xterm.js v6 and official addons', () => {
  const script = xtermBundleScript()
  assert.ok(typeof script === 'string' && script.length > 100_000, 'xterm bundle should be populated')
  assert.ok(script.includes('__DSH_XTERM__'), 'bundle should assign window.__DSH_XTERM__')

  const sandbox = {
    window: {},
    self: {},
    navigator: { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', language: 'en-US' },
    document: { createElement: () => ({ style: {} }) },
    performance: { now: () => Date.now() },
    queueMicrotask,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    console,
  }
  sandbox.globalThis = sandbox
  sandbox.window = sandbox
  sandbox.self = sandbox
  vm.runInNewContext(script, sandbox)

  const xt = sandbox.__DSH_XTERM__
  assert.ok(xt, 'window.__DSH_XTERM__ must be defined')
  assert.equal(typeof xt.Terminal, 'function')
  assert.equal(typeof xt.FitAddon, 'function')
  assert.equal(typeof xt.WebglAddon, 'function')
  assert.equal(typeof xt.WebLinksAddon, 'function')
  assert.equal(typeof xt.Unicode11Addon, 'function')
  assert.equal(typeof xt.SearchAddon, 'function')
  assert.ok(typeof xt.css === 'string' && xt.css.includes('.xterm-helper-textarea'), 'bundled xterm CSS should include helper textarea rules')
})

test('BotTerminalManager manages session geometry, input, resize, ping, exit, and cleanup', async () => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-term-test-'))
  try {
    const botDir = join(root, 'bots', 'bot-1')
    const store = {
      root,
      state: { bots: [{ id: 'bot-1', name: 'Bot 1', dir: botDir }] },
    }
    const mgr = new BotTerminalManager({ store, logger: { warn() {}, info() {}, error() {} } })
    mgr.webServer = { getOrigin: () => 'http://127.0.0.1:43210' }

    const started = mgr.start('bot-1', '', { cols: 132, rows: 42 })
    assert.equal(started.ok, true)
    assert.equal(started.cols, 132)
    assert.equal(started.rows, 42)
    assert.ok(started.sessionId)
    assert.ok(started.wsUrl.startsWith('ws://127.0.0.1:43210/botmode/api/terminal/ws?'))

    const ws = new FakeWs()
    const session = mgr.attach(started.sessionId, 'bot-1', ws, { cols: 140, rows: 44 })
    assert.equal(session.cols, 140)
    assert.equal(session.rows, 44)

    const frames = () => ws.sent.map(s => JSON.parse(s))
    assert.ok(frames().some(f => f.type === 'ready' && f.sessionId === started.sessionId && f.cols === 140 && f.rows === 44))
    assert.ok(frames().some(f => f.type === 'data' && f.data.includes('[bot terminal]')))

    // Ping -> pong
    ws.emit('message', JSON.stringify({ type: 'ping' }))
    assert.ok(frames().some(f => f.type === 'pong'))

    // Resize clamps properly
    ws.emit('message', JSON.stringify({ type: 'resize', cols: 160, rows: 50 }))
    assert.equal(session.cols, 160)
    assert.equal(session.rows, 50)

    // Agent mirror output
    const mirrored = mgr.writeAgentResult('bot-1', 'echo hi', { tool: 'bash', output: 'hi\n' })
    assert.equal(mirrored, true)
    assert.ok(frames().some(f => f.type === 'data' && f.data.includes('echo hi') && f.data.includes('hi\r\n')))

    // Input writes to shell and receives output
    ws.emit('message', JSON.stringify({ type: 'input', data: 'echo TERM_TEST_42\n' }))
    await new Promise(resolve => setTimeout(resolve, 400))
    const combined = frames().filter(f => f.type === 'data').map(f => f.data).join('')
    assert.ok(combined.includes('TERM_TEST_42'), `expected shell output to contain TERM_TEST_42, got: ${JSON.stringify(combined)}`)

    // Closing last client auto-destroys session
    ws.close()
    assert.equal(mgr.sessions.has(started.sessionId), false)
    mgr.dispose()
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
