/**
 * Chat-content lifecycle: archiving/deleting a chat transcript must never touch
 * the Bot's memory files, and archive records must be enumerable/removable.
 */
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import {
  archiveChatContent,
  deleteChatContent,
  findSessionLogFiles,
  listChatArchives,
  deleteChatArchive,
} from '../modules/bot-core/runtime/chat-sessions.js'

const withHome = async (run) => {
  const previous = process.env.DSH_HOME
  const home = mkdtempSync(join(tmpdir(), 'botmode-chats-'))
  process.env.DSH_HOME = home
  try {
    return await run(home)
  } finally {
    if (previous === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previous
    rmSync(home, { recursive: true, force: true })
  }
}

const writeSession = (home, sessionId, text) => {
  const dir = join(home, 'sessions', '--home-project--', sessionId)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'session.v4.jsonl'), `${JSON.stringify({ type: 'session', version: 4, id: sessionId })}\n${text}\n`)
  return dir
}

test('findSessionLogFiles: locates logs by session id, rejects escaping ids', async () => {
  await withHome(async (home) => {
    writeSession(home, 'session-chat-1', 'event')
    assert.equal(findSessionLogFiles('session-chat-1').length, 1)
    assert.equal(findSessionLogFiles('../escape').length, 0)
    assert.equal(findSessionLogFiles('').length, 0)
  })
})

test('archiveChatContent: copies the log into an archive, leaves source intact', async () => {
  await withHome(async (home) => {
    const logDir = writeSession(home, 'session-archive-1', '{"type":"user/message","seq":1}')
    const archiveRoot = join(home, 'botmode', 'archives')
    const res = await archiveChatContent({
      archiveRoot, botId: 'bot1', chatId: 'primary', sessionId: 'session-archive-1', title: 'Main',
    })
    assert.equal(res.ok, true)
    assert.equal(res.count, 1)
    assert.ok(existsSync(join(logDir, 'session.v4.jsonl')), 'source log untouched')
    assert.ok(existsSync(join(res.archivePath, 'session.v4.jsonl')), 'archived copy exists')
    assert.equal(res.manifest.kind, 'archive')
  })
})

test('deleteChatContent: removes the log but keeps an audit manifest', async () => {
  await withHome(async (home) => {
    const logDir = writeSession(home, 'session-delete-1', 'secret content')
    const archiveRoot = join(home, 'botmode', 'archives')
    const res = await deleteChatContent({
      archiveRoot, botId: 'bot1', chatId: 'chat-2', sessionId: 'session-delete-1', title: 'Child',
    })
    assert.equal(res.ok, true)
    assert.equal(res.count, 1)
    assert.equal(existsSync(logDir), false, 'log directory removed')
    assert.equal(res.manifest.kind, 'delete')
  })
})

test('archive/delete records are enumerable per bot and removable', async () => {
  await withHome(async (home) => {
    const archiveRoot = join(home, 'botmode', 'archives')
    writeSession(home, 'session-a', 'x')
    writeSession(home, 'session-b', 'y')
    await archiveChatContent({ archiveRoot, botId: 'bot1', chatId: 'primary', sessionId: 'session-a' })
    await archiveChatContent({ archiveRoot, botId: 'bot1', chatId: 'chat-2', sessionId: 'session-b' })
    await archiveChatContent({ archiveRoot, botId: 'bot2', chatId: 'primary', sessionId: 'session-a' })
    const rows = await listChatArchives({ archiveRoot, botId: 'bot1' })
    assert.equal(rows.length, 2)
    assert.ok(rows.every(row => row.stamp && row.chatId), 'rows carry stamp + chatId')
    const onlyChild = await listChatArchives({ archiveRoot, botId: 'bot1', chatId: 'chat-2' })
    assert.equal(onlyChild.length, 1)
    await deleteChatArchive({ archiveRoot, botId: 'bot1', chatId: 'chat-2', stamp: onlyChild[0].stamp })
    assert.equal((await listChatArchives({ archiveRoot, botId: 'bot1' })).length, 1)
  })
})
