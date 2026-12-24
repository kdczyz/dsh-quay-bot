/**
 * Window-scoped computer-use overlay helpers and MCP proxy wiring.
 */
import assert from 'node:assert/strict'
import {
  clampPointerToWindow,
  clampViewPoint,
  mapViewPointToWindow,
  pickTargetWindow,
} from '../modules/bot-core/computer-use/overlay.js'
import { clampComputerArgs } from '../modules/bot-core/computer-use/overlay.js'
import { builtinCuaServerEntry, CUA_PROXY_PATH } from '../modules/bot-core/mcp/cua.js'

const windows = [
  { pid: 11, window_id: 1, is_on_screen: false, bounds: { width: 900, height: 700, x: 0, y: 0 } },
  { pid: 11, window_id: 2, is_on_screen: true, on_current_space: true, layer: 0, bounds: { width: 400, height: 300, x: 20, y: 20 } },
  { pid: 11, window_id: 3, is_on_screen: true, bounds: { width: 20, height: 20, x: 0, y: 0 } },
  { pid: 22, window_id: 9, is_on_screen: true, bounds: { width: 800, height: 600, x: 0, y: 0 } },
]

assert.equal(pickTargetWindow(windows, 11).window_id, 2)
assert.equal(pickTargetWindow(windows, 11, 1).window_id, 1)
assert.deepEqual(clampPointerToWindow({ x: -4, y: 999, click: true }, { width: 100, height: 50 }), { x: 0, y: 50, click: true })
assert.deepEqual(clampViewPoint([900, -3], { width: 800, height: 600 }), [799, 0])
assert.deepEqual(
  mapViewPointToWindow([400, 300], { width: 200, height: 100 }, { width: 800, height: 600 }),
  { x: 100, y: 50, click: true },
)

const clamped = clampComputerArgs({
  view: 1,
  actions: [
    { click: { point: [900, 12] } },
    { scroll: { x: -2, y: 700, direction: 'down', amount: 2 } },
    { drag: [0, 0, 999, 999] },
  ],
}, { width: 800, height: 600 })
assert.deepEqual(clamped.actions[0].click.point, [799, 12])
assert.equal(clamped.actions[1].scroll.x, 0)
assert.equal(clamped.actions[1].scroll.y, 599)
assert.deepEqual(clamped.actions[2].drag, [0, 0, 799, 599])

const entry = builtinCuaServerEntry('/tmp/cua-driver')
assert.equal(entry.args[0], CUA_PROXY_PATH)
assert.equal(entry.env.CUA_DRIVER_PATH, '/tmp/cua-driver')

console.log('cua overlay tests passed')
