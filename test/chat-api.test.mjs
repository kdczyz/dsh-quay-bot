/**
 * Chat slots + API command verification: creating a child chat, archiving a
 * chat's transcript and rotating its session id, while the Bot's memory file
 * remains byte-for-byte intact.
 */
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { BotStore } from '../modules/settings/store.js'
import { BotApi } from '../modules/api/index.js'

const logger = { info() {}, warn() {}, error() {} }

const root = mkdtempSync(join(tmpdir(), 'botmode-chat-api-'))
process.env.DSH_HOME = join(root, 'dsh')
const store = new BotStore(join(root, 'dsh', 'botmode'))
await store.load()

// Minimal fake ctx/dispatcher: enough for the chat.* commands.
const fakeDispatcher = { cancelSession() {}, dispatch() { return { ok: true } }, status() { return { busy: {}, last: {} } } }
const api = new BotApi({
  ctx: { get() { return undefined }, on() { return () => {} } },
  store, dispatcher: fakeDispatcher, logger,
})

// Seed a bot with a primary session and a memory file.
const botDir = join(store.botsRoot, 'tester')
mkdirSync(botDir, { recursive: true })
const memoryPath = join(botDir, 'MEMORY.md')
writeFileSync(memoryPath, 'IMPORTANT FACT: keep me\n')
await store.mutate(state => {
  state.bots.push({
    id: 'bot1', name: 'Tester', dir: botDir, sessionId: 'session-main-1', chats: [],
  })
})

// Seed physical logs for both sessions.
const sessionsRoot = join(root, 'dsh', 'sessions', '--home-project--')
for (const sid of ['session-main-1']) {
  mkdirSync(join(sessionsRoot, sid), { recursive: true })
  writeFileSync(join(sessionsRoot, sid, 'session.v4.jsonl'),
    JSON.stringify({ type: 'session', version: 4, id: sid }) + '\n' +
    JSON.stringify({ type: 'user/message', seq: 1, data: {} }) + '\n')
}

// 1. store derives a primary chat slot even before a reload normalizes the record.
assert.equal(store.chat('bot1', 'primary').sessionId, 'session-main-1')
assert.equal(store.publicChats('bot1').length, 1)

// 2. createChat adds a child slot.
const created = await api.createChat({ botId: 'bot1', title: 'Research' })
assert.equal(created.ok, true)
assert.equal(store.chat('bot1', created.chatId).title, 'Research')
assert.equal(store.publicChats('bot1').length, 2)

// 3. archive primary chat rotates its session id, keeps memory intact.
const archived = await api.archiveChat({ botId: 'bot1', chatId: 'primary' })
assert.equal(archived.ok, true)
assert.equal(archived.clearedSessionId, 'session-main-1')
assert.equal(store.bot('bot1').sessionId, '', 'primary session rotated to empty')
assert.equal(readFileSync(memoryPath, 'utf8'), 'IMPORTANT FACT: keep me\n', 'memory untouched')
assert.ok(existsSync(join(store.archivesRoot, 'bot1', 'primary')), 'archive record stored')

// 4. public state exposes chat slots.
const chats = store.publicChats('bot1')
assert.equal(chats.length, 2)
assert.equal(chats[0].kind, 'primary')
assert.equal(chats[1].kind, 'child')

// 5. Prompt engineering commands: audit the draft, preview the exact persona, audit a routine.
const auditDraft = await api.command({
  type: 'prompt.audit',
  botId: 'bot1',
  draft: {
    role: 'Reads the support queue and hands the writer a brief',
    instructions: 'Read the queue. Never invent a ticket.',
    audience: 'the Product team',
    outputContract: 'three complaints with links and the next step',
    escalation: 'contacting a customer',
  },
})
assert.equal(auditDraft.botId, 'bot1')
assert.equal(auditDraft.audit.verdict, 'ready', JSON.stringify(auditDraft.audit.issues))
assert.equal(auditDraft.audit.components.role, true)

const storedAudit = await api.command({ type: 'prompt.audit', botId: 'bot1' })
assert.equal(storedAudit.audit.verdict, 'vague', 'a Bot with no role and no instructions is flagged')

const preview = await api.command({ type: 'prompt.preview', botId: 'bot1' })
assert.ok(preview.persona.includes('## Identity Sheet'))
assert.ok(preview.persona.includes('## Output Contract'))
assert.equal(preview.audit.verdict, 'vague')

const routineAudit = await api.command({
  type: 'routine.audit',
  draft: { prompt: 'Every morning check my inbox. Should I reply?' },
})
assert.ok(routineAudit.audit.issues.some(issue => issue.code === 'asks_a_question'))
assert.equal(routineAudit.audit.verdict, 'vague')

console.log('chat API tests: all passed')
rmSync(root, { recursive: true, force: true })
