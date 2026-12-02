/**
 * Reading a stored Session log directly is the fallback that keeps a Bot page's
 * history alive when the shared query cannot resolve the Session (a cold Bot
 * Session after a Host restart). These cases pin the directory layout, the
 * header/torn-tail handling, and the stat-guarded cache.
 */
import assert from 'node:assert/strict'
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { findSessionLog, readSessionLogFromDisk } from '../modules/bot-core/runtime/session-log.js'

const SESSION_ID = 'session-test-0001'

const withHome = (run) => {
  const previous = process.env.DSH_HOME
  const home = mkdtempSync(join(tmpdir(), 'botmode-sessions-'))
  process.env.DSH_HOME = home
  try {
    return run(home)
  } finally {
    if (previous === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previous
    rmSync(home, { recursive: true, force: true })
  }
}

const writeLog = (home, lines, name = 'session.v4.jsonl') => {
  const dir = join(home, 'sessions', '--home-ubuntu-project--', SESSION_ID)
  mkdirSync(dir, { recursive: true })
  const path = join(dir, name)
  writeFileSync(path, lines.map(line => JSON.stringify(line)).join('\n') + '\n')
  return path
}

const header = { type: 'session', version: 4, id: SESSION_ID, createdAt: 1, cwd: '/workspace/project' }
const userEvent = (seq, text) => ({ type: 'user/message', seq, time: seq, data: { source: { kind: 'user' }, content: [{ type: 'text', text }] } })

test('findSessionLog: resolves the per-project directory of one Session', () => {
  withHome((home) => {
    writeLog(home, [header, userEvent(1, '你好')])
    const found = findSessionLog(SESSION_ID)
    assert.ok(found)
    assert.equal(found.zstd, false)
    assert.ok(found.path.endsWith(`/${SESSION_ID}/session.v4.jsonl`))
  })
})

test('findSessionLog: rejects ids that could escape the store', () => {
  withHome((home) => {
    writeLog(home, [header])
    assert.equal(findSessionLog('../session-test-0001'), null)
    assert.equal(findSessionLog(''), null)
    assert.equal(findSessionLog(undefined), null)
  })
})

test('readSessionLogFromDisk: keeps events, drops the header and a torn tail', () => {
  withHome((home) => {
    const path = writeLog(home, [header, userEvent(1, '第一句'), userEvent(2, '第二句')])
    appendFileSync(path, '{"type":"assistant/message","seq":3,"data":')
    const events = readSessionLogFromDisk(SESSION_ID)
    assert.deepEqual(events.map(event => event.seq), [1, 2])
  })
})

test('readSessionLogFromDisk: prefers the newest stored generation', () => {
  withHome((home) => {
    writeLog(home, [header, userEvent(1, '旧版')], 'session.v3.jsonl')
    writeLog(home, [header, userEvent(1, '新版')], 'session.v4.jsonl')
    const events = readSessionLogFromDisk(SESSION_ID)
    assert.equal(events.length, 1)
    assert.equal(events[0].data.content[0].text, '新版')
  })
})

test('readSessionLogFromDisk: re-reads after the log grows, otherwise reuses the parse', () => {
  withHome((home) => {
    const path = writeLog(home, [header, userEvent(1, '一')])
    const first = readSessionLogFromDisk(SESSION_ID)
    assert.equal(first.length, 1)
    assert.equal(readSessionLogFromDisk(SESSION_ID), first)
    appendFileSync(path, JSON.stringify(userEvent(2, '二')) + '\n')
    const second = readSessionLogFromDisk(SESSION_ID)
    assert.equal(second.length, 2)
    assert.notEqual(second, first)
  })
})

test('readSessionLogFromDisk: missing Session reads as empty history', () => {
  withHome(() => {
    assert.deepEqual(readSessionLogFromDisk('session-missing'), [])
  })
})
