/**
 * Bot workspace terminal — Host half.
 *
 * Each terminal WINDOW owns one independent PTY session (identified by a
 * random sessionId the Host mints on `terminal.start`). Closing the window
 * disconnects its WebSocket and kills that session's whole process tree, so a
 * newly opened window always starts from a fresh shell ("latest page").
 *
 * Design points:
 *  - Resolves DSH's bundled `node-pty` / `ws` from the running installation
 *    (no extra dependency setup). Falls back to a plain shell if node-pty is
 *    unavailable.
 *  - Launches native login/interactive shell with UTF-8 locale and truecolor
 *    TERM so macOS/Linux/Windows shells match PC native terminal behavior.
 *  - DSH webServer upgrade route `/botmode/api/terminal/ws` carries
 *    `botId` + `sessionId` (+ optional initial `cols`/`rows`).
 *  - Low-latency interactive echo (0ms for small chunks) + 4ms burst coalescing
 *    + WS bufferedAmount backpressure pause/resume so heavy output never
 *    freezes the renderer.
 *  - WS close with no remaining watchers auto-destroys the session (kills the
 *    shell and its process group). `terminal.stop(sessionId)` does the same
 *    explicitly from the UI.
 *  - Agent shell operations are broadcast to every LIVE session of that Bot.
 */
import { existsSync, mkdirSync, readFileSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { basename, dirname, join, resolve as resolvePath, isAbsolute as isAbsolutePath } from 'node:path'
import { spawn as spawnChild } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const XTERM_BUNDLE_PATH = join(__dirname, 'dist', 'xterm-bundle.js')

const ansi = (code, text) => `\x1b[${code}m${text}\x1b[0m`
const MAX_BUFFER = 256 * 1024
const IMMEDIATE_CHUNK_MAX = 512
const BURST_FLUSH_MS = 4
const BURST_MAX_BYTES = 32 * 1024
const PAUSE_HIGH_WATER = 512 * 1024
const PAUSE_LOW_WATER = 128 * 1024
const WS_PING_INTERVAL_MS = 25_000

let _xtermBundleCache = null

/** Prebuilt browser `@xterm/xterm` + addons IIFE bundle (zero runtime deps). */
export function xtermBundleScript() {
  if (_xtermBundleCache !== null) return _xtermBundleCache
  _xtermBundleCache = readFileSync(XTERM_BUNDLE_PATH, 'utf8')
  return _xtermBundleCache
}

function clampCols(value, fallback = 100) {
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0) return fallback
  return Math.max(20, Math.min(400, Math.floor(n)))
}

function clampRows(value, fallback = 30) {
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0) return fallback
  return Math.max(5, Math.min(200, Math.floor(n)))
}

/** Build a `require` that can see DSH's bundled node_modules. */
function dshRequire() {
  const bases = []
  const install = process.env.DSH_INSTALL_DIR
  if (install) {
    let d = install
    for (let i = 0; i < 6; i++) { bases.push(d); d = dirname(d) }
  }
  if (process.resourcesPath) {
    bases.push(resolvePath(process.resourcesPath, 'app.asar', 'dsh'))
    bases.push(resolvePath(process.resourcesPath, 'app.asar', 'dsh', 'node_modules'))
  }
  for (const base of bases) {
    try {
      const req = createRequire(resolvePath(base, '__terminal_resolve__.cjs'))
      req.resolve('node-pty')
      return req
    } catch (_e) { /* try next */ }
  }
  return createRequire(import.meta.url)
}

/**
 * Collect candidate `require` functions for resolving the optional `ws` module.
 * Order: DSH install tree (bundled ws v8) -> DSH_INSTALL_DIR -> the plugin's own
 * dependency graph (declared `ws` dependency, or profile hoisting).
 */
function collectWsLoaders(req) {
  const loaders = []
  try {
    const bin = process.argv[1]
    if (bin) loaders.push(createRequire(realpathSync(bin)))
  } catch (_e) { /* argv[1] may not be a JS file (e.g. Electron) */ }
  const install = process.env.DSH_INSTALL_DIR
  if (install) {
    let d = install
    for (let i = 0; i < 6; i++) {
      try { loaders.push(createRequire(resolvePath(d, '__ws_resolve__.cjs'))) } catch (_e) { /* try next */ }
      d = dirname(d)
    }
  }
  if (typeof req === 'function') loaders.push(req)
  return loaders
}

/**
 * Resolve a WebSocketServer constructor across ws v8 (exports WebSocketServer)
 * and legacy ws v7 (only exports Server; noServer/handleUpgrade are compatible
 * with how this module uses it). Returns null when no usable ws build is found.
 */
export function resolveWebSocketServer(loaders = []) {
  let legacy = null
  for (const load of loaders) {
    try {
      const mod = load('ws')
      if (typeof mod?.WebSocketServer === 'function') return mod.WebSocketServer
      if (!legacy && typeof mod?.Server === 'function') legacy = mod.Server
    } catch (_e) { /* try next */ }
  }
  return legacy
}

function hasUtf8Locale(env) {
  for (const key of ['LC_ALL', 'LC_CTYPE', 'LANG']) {
    const val = String(env[key] || '')
    if (/utf-?8/i.test(val)) return true
  }
  return false
}

function pickShell() {
  if (process.platform === 'win32') {
    return { file: process.env.COMSPEC || 'powershell.exe', args: [] }
  }
  const envShell = String(process.env.SHELL || '').trim()
  let file = envShell
  if (!file || !existsSync(file)) {
    if (process.platform === 'darwin' && existsSync('/bin/zsh')) file = '/bin/zsh'
    else if (existsSync('/bin/bash')) file = '/bin/bash'
    else file = '/bin/sh'
  }
  const name = basename(file).toLowerCase()
  // On macOS GUI apps (Electron), login shell (-l) loads ~/.zprofile / Homebrew PATH,
  // matching Terminal.app / iTerm2 / VS Code integrated terminal.
  const args = process.platform === 'darwin' && (name === 'zsh' || name === 'bash' || name === 'fish')
    ? ['-l']
    : []
  return { file, args }
}

export class BotTerminalManager {
  /**
   * @param {object} opts
   * @param {object} opts.store  BotStore (state.bots / bot(id))
   * @param {object} opts.logger
   */
  constructor({ store, logger }) {
    this.store = store
    this.logger = logger || console
    this.req = dshRequire()
    /** @type {Array<(name: string) => any>|null} test seam for ws resolution */
    this.wsLoaders = null
    /** @type {Map<string, session>} sessionId -> session */
    this.sessions = new Map()
    /** @type {any} */
    this.wss = null
    this.offUpgrade = null
    /** @type {any} DSH webServer (for the absolute ws origin) */
    this.webServer = null
  }

  #log(level, ...args) {
    try { this.logger?.[level]?.(...args) } catch (_e) { /* ignore */ }
  }

  #bot(botId) {
    const id = String(botId || '')
    if (!id) return null
    try {
      if (typeof this.store.bot === 'function') {
        const b = this.store.bot(id)
        if (b) return b
      }
      const list = (this.store.state && this.store.state.bots) || []
      return list.find(b => b && b.id === id) || null
    } catch (_e) { return null }
  }

  #cwdFor(bot) {
    const candidate = bot && typeof bot.dir === 'string' ? bot.dir : ''
    let target = ''
    try {
      const root = resolvePath(this.store.root || '.')
      target = candidate ? (isAbsolutePath(candidate) ? candidate : resolvePath(root, candidate)) : root
    } catch (_e) { target = candidate || process.cwd() }
    try {
      if (target && !existsSync(target)) mkdirSync(target, { recursive: true })
      if (target && existsSync(target)) return target
    } catch (_e) { /* fallback below */ }
    try {
      const root = resolvePath(this.store.root || '.')
      if (existsSync(root)) return root
    } catch (_e) { /* fallback below */ }
    return process.cwd()
  }

  #newId() {
    try { return `t_${Date.now().toString(36)}_${randomBytes(6).toString('hex')}` }
    catch (_e) { return `t_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}` }
  }

  /** Absolute ws:// origin of DSH's webServer, or '' when unavailable. */
  #wsOrigin() {
    try {
      if (!this.webServer || typeof this.webServer.getOrigin !== 'function') return ''
      const origin = String(this.webServer.getOrigin() || '')
      if (!origin) return ''
      const u = new URL(origin)
      u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:'
      return u.origin
    } catch (_e) { return '' }
  }

  /** Full WebSocket URL a browser/desktop client should connect to. */
  wsUrl(botId, sessionId) {
    const origin = this.#wsOrigin()
    if (!origin) return ''
    let qs = `botId=${encodeURIComponent(String(botId || ''))}`
    if (sessionId) qs += `&sessionId=${encodeURIComponent(String(sessionId))}`
    return `${origin}/botmode/api/terminal/ws?${qs}`
  }

  #makeShell(cwd, cols, rows) {
    const env = {
      ...process.env,
      TERM: 'xterm-256color',
      COLORTERM: 'truecolor',
      TERM_PROGRAM: 'dsh-terminal',
    }
    if (process.platform !== 'win32' && !hasUtf8Locale(env)) {
      env.LANG = 'en_US.UTF-8'
    }
    const { file: shell, args } = pickShell()
    try {
      const pty = this.req('node-pty')
      return pty.spawn(shell, args, {
        name: 'xterm-256color',
        cwd,
        env,
        cols,
        rows,
        encoding: 'utf8',
      })
    } catch (error) {
      this.#log('warn', 'terminal: node-pty unavailable, using plain shell:', String(error))
      const child = spawnChild(shell, args, { cwd, env, stdio: ['pipe', 'pipe', 'pipe'] })
      return {
        _fallback: true,
        pid: child.pid,
        onData(fn) {
          child.stdout.on('data', d => fn(String(d)))
          child.stderr.on('data', d => fn(String(d)))
          return { dispose() {} }
        },
        onExit(fn) {
          child.on('exit', (code, signal) => fn({ exitCode: code, signal }))
          return { dispose() {} }
        },
        write(data) { try { child.stdin.write(data) } catch (_e) {} },
        resize() {},
        pause() { try { child.stdout.pause(); child.stderr.pause() } catch (_e) {} },
        resume() { try { child.stdout.resume(); child.stderr.resume() } catch (_e) {} },
        kill() { try { child.kill('SIGTERM') } catch (_e) {} },
      }
    }
  }

  #appendBuffer(session, text) {
    if (!text) return
    session.bufChunks.push(text)
    session.bufLen += text.length
    while (session.bufLen > MAX_BUFFER && session.bufChunks.length > 1) {
      const removed = session.bufChunks.shift()
      session.bufLen -= removed.length
    }
    if (session.bufLen > MAX_BUFFER && session.bufChunks.length === 1) {
      session.bufChunks[0] = session.bufChunks[0].slice(-MAX_BUFFER)
      session.bufLen = session.bufChunks[0].length
    }
  }

  #snapshotBuffer(session) {
    return session.bufChunks.length ? session.bufChunks.join('') : ''
  }

  #sendFrame(session, frameObj) {
    if (!session.clients.size) return
    const frame = JSON.stringify(frameObj)
    let highWater = false
    for (const client of session.clients) {
      try {
        if (client.readyState === 1) {
          client.send(frame)
          if (client.bufferedAmount > PAUSE_HIGH_WATER) highWater = true
        }
      } catch (_e) { /* ignore */ }
    }
    if (highWater && !session.paused && session.alive && typeof session.pty?.pause === 'function') {
      try {
        session.pty.pause()
        session.paused = true
        this.#scheduleResumeCheck(session)
      } catch (_e) { /* ignore */ }
    }
  }

  #scheduleResumeCheck(session) {
    if (session.resumeTimer) return
    session.resumeTimer = setTimeout(() => {
      session.resumeTimer = null
      if (!session.paused || !session.alive) return
      let stillHigh = false
      for (const client of session.clients) {
        if (client.readyState === 1 && client.bufferedAmount > PAUSE_LOW_WATER) {
          stillHigh = true
          break
        }
      }
      if (stillHigh) {
        this.#scheduleResumeCheck(session)
        return
      }
      session.paused = false
      try { session.pty && typeof session.pty.resume === 'function' && session.pty.resume() } catch (_e) { /* ignore */ }
    }, 30)
    session.resumeTimer.unref?.()
  }

  #flushPending(session) {
    if (session.flushTimer) {
      clearTimeout(session.flushTimer)
      session.flushTimer = null
    }
    if (!session.pendingChunks.length) return
    const merged = session.pendingChunks.join('')
    session.pendingChunks.length = 0
    session.pendingBytes = 0
    this.#sendFrame(session, { type: 'data', data: merged })
  }

  #emitData(session, chunk, { immediate = false } = {}) {
    const text = String(chunk == null ? '' : chunk)
    if (!text) return
    this.#appendBuffer(session, text)
    if (!session.clients.size) return
    if (immediate || (session.pendingChunks.length === 0 && !session.flushTimer && text.length <= IMMEDIATE_CHUNK_MAX)) {
      this.#sendFrame(session, { type: 'data', data: text })
      return
    }
    session.pendingChunks.push(text)
    session.pendingBytes += text.length
    if (session.pendingBytes >= BURST_MAX_BYTES) {
      this.#flushPending(session)
      return
    }
    if (!session.flushTimer) {
      session.flushTimer = setTimeout(() => this.#flushPending(session), BURST_FLUSH_MS)
      session.flushTimer.unref?.()
    }
  }

  #spawn(session) {
    const { id, cwd, cols, rows } = session
    const pty = this.#makeShell(cwd, cols, rows)
    session.pty = pty
    session.alive = true
    try {
      pty.onData((chunk) => {
        if (!session.alive) return
        this.#emitData(session, chunk)
      })
    } catch (_e) { /* ignore */ }
    try {
      pty.onExit((ev) => {
        const exitCode = ev && typeof ev === 'object' ? ev.exitCode : ev
        const signal = ev && typeof ev === 'object' ? ev.signal : undefined
        this.#flushPending(session)
        const suffix = typeof exitCode === 'number' ? ` (code ${exitCode})` : ''
        try { this.#emitData(session, `\r\n${ansi('31', `[terminal] shell exited${suffix}`)}\r\n`, { immediate: true }) } catch (_e) {}
        try { this.#sendFrame(session, { type: 'exit', exitCode: exitCode ?? null, signal: signal ?? null }) } catch (_e) {}
        session.alive = false
        this.#clearTimers(session)
        try { if (this.sessions.get(id) === session) this.sessions.delete(id) } catch (_e) {}
      })
    } catch (_e) { /* ignore */ }
    try { this.#emitData(session, `${ansi('36', '[bot terminal]')} ${ansi('90', cwd)}\r\n`, { immediate: true }) } catch (_e) {}
  }

  #clearTimers(session) {
    if (session.flushTimer) { clearTimeout(session.flushTimer); session.flushTimer = null }
    if (session.resumeTimer) { clearTimeout(session.resumeTimer); session.resumeTimer = null }
    if (session.pingTimer) { clearInterval(session.pingTimer); session.pingTimer = null }
  }

  #killPty(pty) {
    if (!pty) return
    const pid = Number(pty.pid)
    if (process.platform !== 'win32' && Number.isInteger(pid) && pid > 1) {
      try { process.kill(-pid, 'SIGHUP') } catch (_e) { /* may already be gone or not pg leader */ }
    }
    try { pty.kill() } catch (_e) { /* ignore */ }
  }

  /** Create a brand-new terminal session (fresh shell, empty buffer). */
  create(botId, sessionId, opts = {}) {
    const id = String(botId || '')
    if (!id) throw new Error('botId required')
    const bot = this.#bot(id)
    if (!bot) throw new Error(`Bot ${id} not found`)
    const sid = String(sessionId || '') || this.#newId()
    // If an old session with the same id exists, destroy it first.
    if (this.sessions.has(sid)) this.stop(sid)
    const session = {
      id: sid,
      botId: id,
      cwd: this.#cwdFor(bot),
      cols: clampCols(opts.cols, 100),
      rows: clampRows(opts.rows, 30),
      bufChunks: [],
      bufLen: 0,
      pendingChunks: [],
      pendingBytes: 0,
      flushTimer: null,
      resumeTimer: null,
      pingTimer: null,
      paused: false,
      clients: new Set(),
      alive: false,
      pty: null,
    }
    this.sessions.set(sid, session)
    this.#spawn(session)
    return session
  }

  /** Attach to an existing session, creating it if missing. */
  ensure(sessionId, botId, opts = {}) {
    const s = this.sessions.get(String(sessionId || ''))
    if (s && s.alive) return s
    return this.create(botId, sessionId, opts)
  }

  /** Status snapshot for the UI (aggregated over this Bot's live sessions). */
  status(botId) {
    const id = String(botId || '')
    let running = false, cwd = '', clients = 0
    for (const s of this.sessions.values()) {
      if (s.botId === id) {
        if (s.alive) running = true
        cwd = cwd || s.cwd
        clients += s.clients.size
      }
    }
    if (!cwd) { const bot = this.#bot(id); if (bot) cwd = this.#cwdFor(bot) }
    return { ok: true, running, cwd, clients, wsUrl: this.wsUrl(id) }
  }

  /** Start a brand-new terminal session for this Bot. */
  start(botId, sessionId, opts = {}) {
    const s = this.create(botId, sessionId, opts)
    return { ok: true, started: true, sessionId: s.id, cwd: s.cwd, cols: s.cols, rows: s.rows, wsUrl: this.wsUrl(botId, s.id) }
  }

  /** Stop one session and kill its whole process tree. */
  stop(sessionId) {
    const sid = String(sessionId || '')
    const s = this.sessions.get(sid)
    if (!s) return { ok: true, stopped: false }
    s.alive = false
    this.#clearTimers(s)
    s.pendingChunks.length = 0
    s.pendingBytes = 0
    for (const client of s.clients) {
      try { client.close(1000, 'terminal stopped') } catch (_e) { /* ignore */ }
    }
    s.clients.clear()
    this.#killPty(s.pty)
    s.pty = null
    if (this.sessions.get(sid) === s) this.sessions.delete(sid)
    return { ok: true, stopped: true }
  }

  /** Stop every session belonging to a Bot (used by explicit UI "stop"). */
  stopBot(botId) {
    const id = String(botId || '')
    let n = 0
    for (const [sid, s] of [...this.sessions.entries()]) {
      if (s.botId === id) { this.stop(sid); n++ }
    }
    return { ok: true, stopped: n > 0, count: n }
  }

  /** Attach a WebSocket client to a terminal session. */
  attach(sessionId, botId, ws, opts = {}) {
    const sid = String(sessionId || '')
    const s = this.ensure(sid, botId, opts)
    // Apply requested viewport dimensions if provided on upgrade URL.
    if (opts.cols || opts.rows) {
      const nextCols = clampCols(opts.cols, s.cols)
      const nextRows = clampRows(opts.rows, s.rows)
      if (nextCols !== s.cols || nextRows !== s.rows) {
        s.cols = nextCols
        s.rows = nextRows
        try { s.pty && s.pty.resize(nextCols, nextRows) } catch (_e) { /* ignore */ }
      }
    }
    s.clients.add(ws)
    if (!s.pingTimer) {
      s.pingTimer = setInterval(() => {
        if (!s.alive || !s.clients.size) return
        for (const client of s.clients) {
          try { if (client.readyState === 1 && typeof client.ping === 'function') client.ping() } catch (_e) { /* ignore */ }
        }
      }, WS_PING_INTERVAL_MS)
      s.pingTimer.unref?.()
    }
    try {
      const snap = this.#snapshotBuffer(s)
      if (snap) ws.send(JSON.stringify({ type: 'data', data: snap }))
    } catch (_e) { /* ignore */ }
    try {
      ws.send(JSON.stringify({
        type: 'ready',
        cwd: s.cwd,
        sessionId: s.id,
        cols: s.cols,
        rows: s.rows,
        fallback: Boolean(s.pty && s.pty._fallback),
      }))
    } catch (_e) { /* ignore */ }
    const onMessage = (raw) => {
      let msg
      try { msg = JSON.parse(String(raw)) } catch (_e) { return }
      if (!msg || typeof msg !== 'object' || !s.alive) return
      if (msg.type === 'input' && typeof msg.data === 'string') {
        try {
          s.pty && s.pty.write(msg.data)
        } catch (error) {
          this.#log('warn', 'terminal: pty write failed:', String(error))
        }
      } else if (msg.type === 'resize') {
        const cols = clampCols(msg.cols, s.cols)
        const rows = clampRows(msg.rows, s.rows)
        if (cols !== s.cols || rows !== s.rows) {
          s.cols = cols
          s.rows = rows
          try { s.pty && s.pty.resize(cols, rows) } catch (_e) { /* ignore */ }
        }
      } else if (msg.type === 'ping') {
        try { ws.send(JSON.stringify({ type: 'pong' })) } catch (_e) { /* ignore */ }
      }
    }
    const onClose = () => {
      try { s.clients.delete(ws) } catch (_e) { /* ignore */ }
      // 窗口关闭后没有任何观看者：销毁该会话及其全部进程。
      if (s.clients.size === 0 && this.sessions.get(s.id) === s) {
        try { this.stop(s.id) } catch (_e) { /* ignore */ }
      }
    }
    ws.on('message', onMessage)
    ws.on('close', onClose)
    ws.on('error', onClose)
    return s
  }

  /**
   * Broadcast an Agent terminal operation to every LIVE session of a Bot.
   * The command already ran in the Agent's own tool call; we only display it.
   */
  writeAgentResult(botId, command, meta = {}) {
    const text = String(command == null ? '' : command)
    if (!text.trim()) return false
    const id = String(botId || '')
    const targets = [...this.sessions.values()].filter(s => s.botId === id && s.alive && s.clients.size > 0)
    if (!targets.length) return false
    const label = meta && meta.tool ? String(meta.tool) : 'agent'
    const stamp = new Date().toISOString().slice(11, 19)
    const output = typeof meta.output === 'string' ? meta.output : ''
    for (const session of targets) {
      let block = `\r\n${ansi('90', `── agent · ${label} · ${stamp} ──`)}\r\n`
      block += `${ansi('32', '❯')} ${text}\r\n`
      if (output) {
        const normalized = output.replace(/\n(?!\r)/g, '\r\n')
        block += normalized.endsWith('\r\n') ? normalized : `${normalized}\r\n`
      }
      this.#emitData(session, block, { immediate: true })
    }
    return true
  }

  /** Register the authenticated HTTP upgrade route on DSH's webServer. */
  registerUpgrade(webServer) {
    if (typeof webServer?.registerUpgrade !== 'function') return () => {}
    const loaders = Array.isArray(this.wsLoaders) ? this.wsLoaders : collectWsLoaders(this.req)
    const WebSocketServer = resolveWebSocketServer(loaders)
    if (typeof WebSocketServer !== 'function') {
      this.#log('warn', 'terminal: no usable ws module found (need ws >= 7); terminal WS route skipped')
      return () => {}
    }
    this.webServer = webServer
    const wss = new WebSocketServer({ noServer: true })
    this.wss = wss
    const handler = (req, socket, head) => {
      let url
      try { url = new URL(req.url || '/', 'http://localhost') } catch (_e) { socket.destroy(); return }
      const botId = String(url.searchParams.get('botId') || '')
      const sessionId = String(url.searchParams.get('sessionId') || '')
      const cols = url.searchParams.get('cols')
      const rows = url.searchParams.get('rows')
      if (!botId) { socket.destroy(); return }
      wss.handleUpgrade(req, socket, head, (ws) => {
        try { this.attach(sessionId, botId, ws, { cols, rows }) } catch (error) {
          try { ws.close(1011, String((error && error.message) || error)) } catch (_e) {}
        }
      })
    }
    this.offUpgrade = webServer.registerUpgrade({ path: '/botmode/api/terminal/ws', handler })
    return this.offUpgrade
  }

  /** Dispose every session and the WS server. */
  dispose() {
    for (const id of [...this.sessions.keys()]) this.stop(id)
    try { this.wss && this.wss.close() } catch (_e) { /* ignore */ }
    try { this.offUpgrade && this.offUpgrade() } catch (_e) { /* ignore */ }
  }
}
