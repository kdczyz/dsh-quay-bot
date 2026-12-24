#!/usr/bin/env node
/**
 * Window-scoped computer-use MCP proxy.
 *
 * Sits in front of `cua-driver mcp` so every Bot:
 *   1. locks onto one target window,
 *   2. sees a neon frame around that window,
 *   3. keeps the agent pointer inside the window,
 *   4. acts on the window itself, even when another window is in front.
 */
import { spawn } from 'node:child_process'
import {
  ComputerUseOverlay,
  clampComputerArgs,
  mapViewPointToWindow,
  pickTargetWindow,
} from './overlay.js'

const driver = process.env.CUA_DRIVER_PATH || 'cua-driver'
const overlay = new ComputerUseOverlay()
const pending = new Map()
let selectedPid = 0
let selectedWindow = null
let viewSize = { width: 0, height: 0 }
let clientChain = Promise.resolve()
let driverChain = Promise.resolve()

const child = spawn(driver, ['mcp'], {
  stdio: ['pipe', 'pipe', 'pipe'],
  env: { ...process.env, CUA_DRIVER_PERMISSION_MODE: process.env.CUA_DRIVER_PERMISSION_MODE || 'standard' },
})

child.stderr.on('data', chunk => process.stderr.write(chunk))
child.on('exit', (code, signal) => {
  overlay.dispose()
  if (signal) process.kill(process.pid, signal)
  process.exit(code ?? 0)
})
child.on('error', (error) => {
  process.stderr.write(`cua-driver proxy: ${error instanceof Error ? error.message : String(error)}\n`)
  overlay.dispose()
  process.exit(1)
})

function writeClient(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`)
}

function writeDriver(message) {
  child.stdin.write(`${JSON.stringify(message)}\n`)
}

function parseLines(stream, onMessage) {
  let buf = ''
  stream.setEncoding('utf8')
  stream.on('data', (chunk) => {
    buf += chunk
    while (true) {
      const idx = buf.indexOf('\n')
      if (idx < 0) break
      const line = buf.slice(0, idx).trim()
      buf = buf.slice(idx + 1)
      if (!line) continue
      try { onMessage(JSON.parse(line)) } catch { /* ignore non-JSON banners */ }
    }
  })
}

async function driverCall(tool, args = {}) {
  return new Promise((resolve) => {
    const proc = spawn(driver, ['call', tool, JSON.stringify(args)], {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: process.env,
    })
    let out = ''
    proc.stdout.on('data', chunk => { out += chunk })
    proc.on('close', () => {
      try { resolve(JSON.parse(out)) } catch { resolve(null) }
    })
    proc.on('error', () => resolve(null))
  })
}

function extractText(result) {
  const content = result?.content
  if (!Array.isArray(content)) return ''
  return content.map(item => (item && item.type === 'text' ? String(item.text || '') : '')).join('\n')
}

function pngSizeFromBase64(data) {
  try {
    const buf = Buffer.from(String(data || ''), 'base64')
    if (buf.length >= 24 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
      return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) }
    }
  } catch { /* ignore */ }
  return null
}

function readViewSize(result) {
  const content = Array.isArray(result?.content) ? result.content : []
  for (const item of content) {
    if (item?.type === 'image' && item.data) {
      const size = pngSizeFromBase64(item.data)
      if (size) {
        viewSize = size
        return
      }
    }
  }
  const text = extractText(result)
  const width = /(?:screenshot_width|image_width|width)["\s:=]+(\d{2,5})/i.exec(text)
  const height = /(?:screenshot_height|image_height|height)["\s:=]+(\d{2,5})/i.exec(text)
  if (width && height) viewSize = { width: Number(width[1]), height: Number(height[1]) }
}

function parseJsonBlob(text) {
  const start = text.indexOf('[')
  const obj = text.indexOf('{')
  const idx = start >= 0 && (obj < 0 || start < obj) ? start : obj
  if (idx < 0) return null
  try { return JSON.parse(text.slice(idx)) } catch { return null }
}

function extractPid(args, result) {
  const direct = Number(args?.select || args?.pid || 0)
  if (direct) return direct
  if (!args?.launch) return 0
  const text = extractText(result)
  const selected = /Selected:\s*\{[^}]*"pid"\s*:\s*(\d+)/i.exec(text) || /"pid"\s*:\s*(\d+)/.exec(text)
  if (selected) return Number(selected[1])
  const blob = parseJsonBlob(text)
  if (blob && typeof blob === 'object' && !Array.isArray(blob) && blob.pid) return Number(blob.pid)
  return 0
}

function extractWindowId(args, result) {
  const direct = Number(args?.window || args?.window_id || 0)
  if (direct) return direct
  const text = extractText(result)
  const match = /"window_id"\s*:\s*(\d+)/.exec(text)
  return match ? Number(match[1]) : Number(selectedWindow?.window_id || 0)
}

function pointerFromActions(args, bounds) {
  const actions = Array.isArray(args?.actions) ? args.actions : []
  for (let i = actions.length - 1; i >= 0; i -= 1) {
    const action = actions[i] || {}
    const click = action.click || action.double_click || action.right_click || action.type
    if (Array.isArray(click?.point) && click.point.length === 2) {
      return mapViewPointToWindow(click.point, bounds, viewSize)
    }
    if (action.scroll && Number.isFinite(Number(action.scroll.x))) {
      return mapViewPointToWindow([action.scroll.x, action.scroll.y], bounds, viewSize)
    }
    if (Array.isArray(action.drag) && action.drag.length === 4) {
      return mapViewPointToWindow([action.drag[2], action.drag[3]], bounds, viewSize)
    }
  }
  return null
}

async function listWindows() {
  const listed = await driverCall('list_windows', {})
  return listed?.windows || listed?.result?.windows || []
}

async function refreshTarget(pid = selectedPid, windowId = selectedWindow?.window_id || 0) {
  if (!pid && !windowId) return null
  const windows = await listWindows()
  let picked = null
  if (windowId) picked = windows.find(item => Number(item.window_id) === Number(windowId)) || null
  if (!picked && pid) picked = pickTargetWindow(windows, pid, windowId)
  if (!picked) return selectedWindow
  selectedPid = Number(picked.pid) || pid
  selectedWindow = {
    pid: selectedPid,
    window_id: picked.window_id,
    app_name: picked.app_name,
    label: picked.app_name || picked.title || `pid ${selectedPid}`,
    bounds: picked.bounds,
  }
  await overlay.track(selectedWindow)
  return selectedWindow
}

async function afterTool(name, args, result) {
  if (name === 'computer' && args?.stop === true) {
    overlay.hide()
    selectedPid = 0
    selectedWindow = null
    viewSize = { width: 0, height: 0 }
    return
  }
  if (name === 'apps') {
    if (!args?.select && !args?.launch) return
    const pid = extractPid(args, result)
    if (pid) await refreshTarget(pid, 0)
    return
  }
  if (name === 'computer' || name === 'browser') {
    readViewSize(result)
    const windowId = extractWindowId(args, result)
    if (selectedPid || windowId) await refreshTarget(selectedPid, windowId)
    const pointer = pointerFromActions(args, selectedWindow?.bounds)
    if (pointer) overlay.pointer(pointer)
  }
}

async function handleClient(message) {
  if (message?.id != null && message?.method === 'tools/call') {
    const name = message.params?.name
    let args = message.params?.arguments || {}
    if (name === 'computer') args = clampComputerArgs(args, viewSize)
    pending.set(message.id, { name, args })
    writeDriver({
      ...message,
      params: { ...message.params, arguments: args },
    })
    return
  }
  writeDriver(message)
}

async function handleDriver(message) {
  const wait = message?.id != null ? pending.get(message.id) : null
  if (wait) {
    pending.delete(message.id)
    try { await afterTool(wait.name, wait.args, message.result) } catch { /* overlay is best-effort */ }
  }
  writeClient(message)
}

parseLines(process.stdin, (message) => {
  clientChain = clientChain.then(() => handleClient(message)).catch(() => undefined)
})

parseLines(child.stdout, (message) => {
  driverChain = driverChain.then(() => handleDriver(message)).catch(() => undefined)
})

process.stdin.on('end', () => {
  overlay.dispose()
  try { child.stdin.end() } catch { /* ignore */ }
})

process.on('SIGTERM', () => {
  overlay.dispose()
  child.kill('SIGTERM')
})
process.on('SIGINT', () => {
  overlay.dispose()
  child.kill('SIGINT')
})
