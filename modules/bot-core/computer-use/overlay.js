/**
 * Neon window overlay for window-scoped computer use.
 * Tracks one target window, draws a click-through glow, and keeps the agent
 * pointer clamped inside that window.
 */
import { spawn, execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const HERE = dirname(fileURLToPath(import.meta.url))

const cacheRoot = () => {
  const dshHome = process.env.DSH_HOME && process.env.DSH_HOME !== ''
    ? process.env.DSH_HOME
    : join(homedir(), '.dsh')
  return join(dshHome, 'botmode', 'cua', 'overlay')
}

export async function compileMacOverlay() {
  const src = join(HERE, 'overlay-macos.swift')
  if (!existsSync(src) || process.platform !== 'darwin') return ''
  const root = cacheRoot()
  mkdirSync(root, { recursive: true })
  const bin = join(root, 'quay-cua-overlay')
  const stamp = join(root, 'quay-cua-overlay.sha256')
  const hash = createHash('sha256').update(readFileSync(src)).digest('hex')
  if (existsSync(bin) && existsSync(stamp) && readFileSync(stamp, 'utf8').trim() === hash) return bin
  const swiftc = existsSync('/usr/bin/swiftc') ? '/usr/bin/swiftc' : 'swiftc'
  await execFileAsync(swiftc, ['-O', '-o', bin, src, '-framework', 'AppKit', '-framework', 'Foundation'], {
    timeout: 120_000,
  })
  writeFileSync(stamp, `${hash}\n`)
  return bin
}

export class ComputerUseOverlay {
  #child = null
  #ready = null

  async ensure() {
    if (this.#child && !this.#child.killed) return true
    if (this.#ready) return this.#ready
    this.#ready = this.#spawn().finally(() => { this.#ready = null })
    return this.#ready
  }

  async #spawn() {
    try {
      if (process.platform === 'darwin') {
        const bin = await compileMacOverlay()
        if (bin) {
          this.#child = spawn(bin, [], { stdio: ['pipe', 'ignore', 'ignore'] })
          this.#child.on('exit', () => { this.#child = null })
          return true
        }
      }
      const py = process.env.BOTMODE_CUA_PYTHON || 'python3'
      const script = join(HERE, 'overlay-fallback.py')
      if (!existsSync(script)) return false
      this.#child = spawn(py, [script], { stdio: ['pipe', 'ignore', 'ignore'] })
      this.#child.on('exit', () => { this.#child = null })
      return true
    } catch {
      this.#child = null
      return false
    }
  }

  send(message) {
    if (!this.#child?.stdin?.writable) return
    try {
      this.#child.stdin.write(`${JSON.stringify(message)}\n`)
    } catch { /* overlay is best-effort */ }
  }

  async track(target) {
    if (!target?.window_id && process.platform === 'darwin') return
    await this.ensure()
    this.send({
      op: 'track',
      window_id: target.window_id,
      pid: target.pid,
      label: target.label || target.app_name || 'Computer Use',
      bounds: target.bounds,
    })
  }

  pointer(point) {
    if (!point) return
    this.send({ op: 'pointer', x: point.x, y: point.y, click: point.click === true })
  }

  hide() {
    this.send({ op: 'hide' })
  }

  dispose() {
    this.hide()
    try { this.#child?.stdin?.end() } catch { /* ignore */ }
    try { this.#child?.kill() } catch { /* ignore */ }
    this.#child = null
  }
}

export function clampPointerToWindow(point, bounds) {
  if (!point || !bounds) return point
  const width = Number(bounds.width) || 0
  const height = Number(bounds.height) || 0
  return {
    x: Math.min(Math.max(Number(point.x) || 0, 0), Math.max(0, width)),
    y: Math.min(Math.max(Number(point.y) || 0, 0), Math.max(0, height)),
    click: point.click === true,
  }
}

export function pickTargetWindow(windows, pid, preferredWindowId = 0) {
  const list = Array.isArray(windows) ? windows.filter(item => item && (!pid || Number(item.pid) === Number(pid))) : []
  const usable = list.filter((item) => {
    const width = Number(item?.bounds?.width || 0)
    const height = Number(item?.bounds?.height || 0)
    return width >= 80 && height >= 80 && item.kind !== 'window_sharing_indicator'
  })
  const pool = usable.length > 0 ? usable : list
  if (preferredWindowId) {
    const kept = pool.find(item => Number(item.window_id) === Number(preferredWindowId))
    if (kept) return kept
  }
  const ranked = [...pool].sort((a, b) => {
    const score = (item) => {
      let value = 0
      if (item.is_on_screen !== false) value += 8
      if (item.on_current_space !== false) value += 4
      if (Number(item.layer || 0) === 0) value += 2
      return value
    }
    const delta = score(b) - score(a)
    if (delta !== 0) return delta
    const areaA = Number(a?.bounds?.width || 0) * Number(a?.bounds?.height || 0)
    const areaB = Number(b?.bounds?.width || 0) * Number(b?.bounds?.height || 0)
    return areaB - areaA
  })
  return ranked[0] || null
}

export function mapViewPointToWindow(point, bounds, viewSize) {
  if (!Array.isArray(point) || point.length < 2 || !bounds) return null
  const viewW = Number(viewSize?.width) || Number(bounds.width) || 1
  const viewH = Number(viewSize?.height) || Number(bounds.height) || 1
  return clampPointerToWindow({
    x: (Number(point[0]) / viewW) * (Number(bounds.width) || viewW),
    y: (Number(point[1]) / viewH) * (Number(bounds.height) || viewH),
    click: true,
  }, bounds)
}

export function clampViewPoint(point, viewSize) {
  if (!Array.isArray(point) || point.length < 2) return point
  const maxX = Math.max(0, (Number(viewSize?.width) || 0) - 1)
  const maxY = Math.max(0, (Number(viewSize?.height) || 0) - 1)
  const x = Math.round(Number(point[0]) || 0)
  const y = Math.round(Number(point[1]) || 0)
  if (!viewSize?.width || !viewSize?.height) return [Math.max(0, x), Math.max(0, y)]
  return [
    Math.min(Math.max(0, x), maxX),
    Math.min(Math.max(0, y), maxY),
  ]
}

export function clampComputerArgs(args, size) {
  if (!args || typeof args !== 'object') return args
  const next = { ...args }
  if (!Array.isArray(next.actions)) return next
  next.actions = next.actions.map((action) => {
    if (!action || typeof action !== 'object') return action
    const copy = { ...action }
    for (const key of ['click', 'double_click', 'right_click', 'type']) {
      if (copy[key]?.point) copy[key] = { ...copy[key], point: clampViewPoint(copy[key].point, size) }
    }
    if (copy.scroll && Number.isFinite(Number(copy.scroll.x)) && Number.isFinite(Number(copy.scroll.y))) {
      const [x, y] = clampViewPoint([copy.scroll.x, copy.scroll.y], size)
      copy.scroll = { ...copy.scroll, x, y }
    }
    if (Array.isArray(copy.drag) && copy.drag.length === 4) {
      const [x1, y1] = clampViewPoint([copy.drag[0], copy.drag[1]], size)
      const [x2, y2] = clampViewPoint([copy.drag[2], copy.drag[3]], size)
      copy.drag = [x1, y1, x2, y2]
    }
    return copy
  })
  return next
}
