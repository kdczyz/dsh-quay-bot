import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { BotStore } from '../modules/settings/store.js'
import { BotApi } from '../modules/api/index.js'
import { ConnectorManager } from '../modules/bot-core/connectors/manager.js'
import { CONNECTOR_CATALOG } from '../modules/bot-core/connectors/catalog.js'
import { chiefDraft, findChiefBot } from '../modules/bot-core/persona/chief.js'
import { auditBotPrompt, botPromptSpec } from '../modules/bot-core/persona/prompt-structure.js'

const root = await mkdtemp(join(tmpdir(), 'botmode-connectors-'))
const logger = { info() {}, warn() {}, error() {} }

try {
  assert.deepEqual(CONNECTOR_CATALOG.map(item => item.id), ['email', 'cloudflare', 'github', 'slack'])

  const store = new BotStore(root)
  await store.load()
  const dispatcher = {
    ensureSession: async (bot) => { bot.sessionId = bot.sessionId || `s_${bot.id}` },
    status: () => ({ busy: {}, last: {} }),
    inRoom: () => false,
    cancel() {},
  }
  const api = new BotApi({
    ctx: { get: () => undefined },
    store,
    dispatcher,
    rooms: { state: () => ({}) },
    logger,
  })

  const seeded = await api.ensureDefaultChiefBot()
  assert.equal(seeded.created, true)
  const chief = findChiefBot(store.state.bots)
  assert.ok(chief)
  assert.equal(chief.name, 'Quay')
  assert.equal(chief.permissionRole, 'admin')
  assert.equal(chief.pinned, true)
  const audit = auditBotPrompt(botPromptSpec(chief))
  assert.equal(audit.verdict, 'ready', JSON.stringify(audit.issues))
  assert.equal(audit.components.examples, true)
  const again = await api.ensureDefaultChiefBot()
  assert.equal(again.created, false)
  assert.equal(store.state.bots.filter(bot => bot.builtin === 'chief').length, 1)

  await store.mutate((state) => {
    const target = state.bots.find(bot => bot.id === chief.id)
    target.name = '总管'
    target.role = '团队总管'
    target.instructions = '你是这个 Bot 团队的默认总管，也是用户回来时首先对话的队友。需要队友时使用 message_agent。'
  })
  const migrated = await api.ensureDefaultChiefBot()
  assert.equal(migrated.bot.name, 'Quay')
  assert.equal(migrated.bot.instructions, chiefDraft().instructions)

  await api.deleteBot({ botId: chief.id })
  assert.equal(store.state.settings.builtinChiefDismissed, true)
  const skipped = await api.ensureDefaultChiefBot()
  assert.equal(skipped.skipped, true)

  const fetchImpl = async (url) => {
    if (String(url).includes('/user/tokens/verify')) {
      return { ok: true, status: 200, text: async () => JSON.stringify({ success: true, result: { status: 'active' } }) }
    }
    if (String(url).includes('/zones') && !String(url).includes('dns_records')) {
      return { ok: true, status: 200, text: async () => JSON.stringify({ success: true, result: [{ id: 'z1', name: 'example.com', status: 'active' }] }) }
    }
    throw new Error(`unexpected fetch ${url}`)
  }
  const connectors = new ConnectorManager({ store, logger, fetchImpl })
  const summary = await connectors.connect({
    connectorId: 'cloudflare',
    config: { apiToken: 'cf-secret-token' },
  })
  const cf = summary.connections.find(item => item.id === 'cloudflare')
  assert.equal(cf.connected, true)
  const dumped = JSON.stringify(summary)
  assert.equal(dumped.includes('cf-secret-token'), false)
  const secretFile = await readFile(join(root, 'connectors.secrets.json'), 'utf8')
  assert.equal(secretFile.includes('cf-secret-token'), true)
  const publicFile = await readFile(join(root, 'connectors.json'), 'utf8')
  assert.equal(publicFile.includes('cf-secret-token'), false)

  const zones = await connectors.call({ connector: 'cloudflare', action: 'zones' })
  assert.equal(zones.ok, true)
  assert.equal(zones.zones[0].name, 'example.com')

  const blocked = await connectors.call(
    { connector: 'cloudflare', action: 'purge', params: { zoneId: 'z1' } },
    { caller: { takeoverAllowed: false, bot: { approvalPolicy: 'ask' } } },
  )
  assert.equal(blocked.ok, false)
  assert.equal(blocked.code, 'confirmation_required_unattended')

  await connectors.disconnect('cloudflare')
  const after = await connectors.publicSummary()
  assert.equal(after.connections.find(item => item.id === 'cloudflare').connected, false)

  console.log('connector and default chief tests passed')
} finally {
  await rm(root, { recursive: true, force: true })
}
