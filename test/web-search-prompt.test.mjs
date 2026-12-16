/**
 * Web search prompt module + bundled online-access skills.
 *
 * Verifies that:
 *   1. the online protocol is injected into the Bot persona and reflects the
 *      session's real tools (no claims about tools that are not enabled);
 *   2. the bundled `web-access` and `agent-reach` skills are discoverable as
 *      built-in Bot skills with resources intact;
 *   3. the capability dispatch index and bootstrap seed mention both skills.
 */
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { BotStore } from '../modules/settings/store.js'
import { discoverBotSkills, BUILTIN_SKILLS_ROOT } from '../modules/bot-core/persona/isolation.js'
import { personaBlock } from '../modules/bot-core/persona/persona.js'
import { renderInitialMemory, seedInitialMemoryHub } from '../modules/bot-core/persona/persona.js'
import { renderWebSearchProtocol } from '../modules/bot-core/persona/web-search.js'

const root = await mkdtemp(join(tmpdir(), 'botmode-websearch-test-'))

try {
  // 1. Protocol rendering reflects actual tools
  const withSearch = renderWebSearchProtocol({ tools: ['web_search', 'web_fetch', 'bash'] })
  assert.ok(withSearch.includes('`web_search`'))
  assert.ok(withSearch.includes('web-access'))
  assert.ok(withSearch.includes('agent-reach'))
  assert.ok(withSearch.includes('L0 原生直取'))
  const noTools = renderWebSearchProtocol({ tools: [] })
  assert.ok(noTools.includes('没有原生联网工具'))
  assert.ok(!noTools.includes('本会话已启用的原生联网工具：'))
  const routine = renderWebSearchProtocol({ tools: [], kind: 'routine' })
  assert.ok(routine.includes('无人值守例程'))

  // 2. Bundled skills are discoverable with resources
  const store = new BotStore(join(root, 'botmode'))
  await store.load()
  const bot = { id: 'bot_web', name: 'WebBot', dir: '' }
  await store.ensureBotDir(bot)
  const skills = await discoverBotSkills(store, bot)
  for (const name of ['web-access', 'agent-reach']) {
    const found = skills.find(s => s.name === name)
    assert.ok(found, `built-in skill ${name} should be discovered`)
    assert.equal(found.tier, 'bot')
    assert.ok(existsSync(join(BUILTIN_SKILLS_ROOT, name, 'SKILL.md')))
  }
  assert.ok(existsSync(join(BUILTIN_SKILLS_ROOT, 'web-access', 'scripts', 'check-deps.mjs')))
  assert.ok(existsSync(join(BUILTIN_SKILLS_ROOT, 'agent-reach', 'scripts', 'agent-reach.py')))
  assert.ok(existsSync(join(BUILTIN_SKILLS_ROOT, 'agent-reach', 'vendor', 'agent_reach', 'cli.py')))

  // 3. Persona + memory wiring
  const memory = renderInitialMemory(bot, store)
  assert.ok(memory.includes('`web-access`'))
  assert.ok(memory.includes('`agent-reach`'))
  const persona = await personaBlock(store, bot, store.state, { toolNames: ['web_search', 'web_fetch'] })
  assert.ok(persona.includes('## Web Search & Online Access Protocol'))
  assert.ok(persona.includes('`web-access`'))
  assert.ok(persona.includes('`agent-reach`'))
  assert.ok(persona.includes('`web_search`'))

  const saved = []
  const fakeMem = {
    async readSceneForBot(_bot, { sceneId }) {
      const hit = saved.find(item => item.scene === sceneId)
      return hit ? { ok: true, text: hit.content } : { ok: true, text: '' }
    },
    async saveMemoryForBot(_bot, payload) {
      saved.push(payload)
      return { ok: true }
    },
  }
  await seedInitialMemoryHub(fakeMem, store, bot)
  assert.equal(saved.length, 1)
  assert.ok(saved[0].content.includes('web-access'))
  assert.ok(saved[0].content.includes('agent-reach'))

  console.log('✓ web-search-prompt.test.mjs all assertions passed')
} finally {
  await rm(root, { recursive: true, force: true })
}
