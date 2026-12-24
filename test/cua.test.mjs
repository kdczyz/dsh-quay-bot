/**
 * Built-in trycua/cua computer-use wiring for every Bot.
 */
import assert from 'node:assert/strict'
import { chmod, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { BotStore } from '../modules/settings/store.js'
import { BotMcpRegistry } from '../modules/bot-core/mcp/mcp.js'
import {
  CUA_MCP_SERVER_NAME,
  ensureBuiltinCuaMcp,
  resolveCuaDriverBinary,
} from '../modules/bot-core/mcp/cua.js'
import { discoverBotSkills } from '../modules/bot-core/persona/isolation.js'
import { personaBlock, renderInitialMemory } from '../modules/bot-core/persona/persona.js'
import {
  isBrowserOrScreenToolCall,
  isCuaComputerUseToolCall,
  isSelfSolveAttemptToolCall,
} from '../modules/virtual-screen/host/intervention-policy.js'

const root = await mkdtemp(join(tmpdir(), 'botmode-cua-'))
const fakeBin = join(root, 'cua-driver')
await writeFile(fakeBin, '#!/bin/sh\nexit 0\n')
await chmod(fakeBin, 0o755)

const resolved = await resolveCuaDriverBinary({
  env: { ...process.env, CUA_DRIVER_PATH: fakeBin, PATH: '' },
})
assert.equal(resolved, fakeBin)

const store = new BotStore(join(root, 'botmode'))
await store.load()
const mcp = new BotMcpRegistry({ get: () => undefined }, store, console)
await mcp.load()

const seeded = await ensureBuiltinCuaMcp({
  mcp,
  store,
  logger: console,
  install: false,
  env: { ...process.env, CUA_DRIVER_PATH: fakeBin, BOTMODE_CUA_AUTO_INSTALL: '0' },
})
assert.equal(seeded.ok, true)
assert.match(String(mcp.config.servers[CUA_MCP_SERVER_NAME].command), /node/)
assert.equal(mcp.config.servers[CUA_MCP_SERVER_NAME].args[0].endsWith('mcp-proxy.mjs'), true)
assert.equal(mcp.config.servers[CUA_MCP_SERVER_NAME].env.CUA_DRIVER_PATH, fakeBin)

await mcp.toggleServer(CUA_MCP_SERVER_NAME, false)
const disabled = await ensureBuiltinCuaMcp({
  mcp,
  store,
  logger: console,
  install: false,
  env: { ...process.env, CUA_DRIVER_PATH: fakeBin, BOTMODE_CUA_AUTO_INSTALL: '0' },
})
assert.equal(disabled.reason, 'disabled')
assert.equal(mcp.config.servers[CUA_MCP_SERVER_NAME].enabled, false)

const bot = { id: 'bot_cua', name: 'CuaBot', dir: '', disabledSkills: [], tools: { allow: [], deny: [] } }
await store.ensureBotDir(bot)
const desktopSkills = await discoverBotSkills(store, bot, { includeNormalSkills: false, androidMobile: false })
assert.equal(desktopSkills.some(s => s.name === 'cua-driver'), true)
const mobileSkills = await discoverBotSkills(store, bot, { includeNormalSkills: false, androidMobile: true })
assert.equal(mobileSkills.some(s => s.name === 'cua-driver'), false)

const memory = renderInitialMemory(bot, store, { androidMobile: false })
assert.match(memory, /cua-driver/)
assert.match(memory, /mcp__cua-driver__\*/)
const persona = await personaBlock(store, bot, store.state, {
  androidMobile: false,
  mcpPromptBlock: mcp.systemPromptIndexBlock({ androidMobile: false }),
})
assert.match(persona, /cua-driver/)
assert.match(persona, /mcp__cua-driver__\*/)

assert.equal(isCuaComputerUseToolCall('mcp__cua-driver__computer'), true)
assert.equal(isBrowserOrScreenToolCall('mcp__cua-driver__apps', {}), true)
assert.equal(isSelfSolveAttemptToolCall('mcp__cua-driver__apps', {}), false)
assert.equal(isSelfSolveAttemptToolCall('mcp__cua-driver__computer', { view: 1, actions: [{ click: { x: 1, y: 2 } }] }), true)
assert.equal(isBrowserOrScreenToolCall('bash', { command: 'cua-driver call list_apps' }), true)

console.log('cua computer-use tests passed')
