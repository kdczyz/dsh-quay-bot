/**
 * The Bot page follows its Session through the Host relay: a snapshot of the
 * log, then durable events and the model's streamed chunks. These cases pin the
 * projection (what reaches the wire) and the relay filters (what escapes it).
 */
import assert from 'node:assert/strict'
import test from 'node:test'

import { attachLive, projectEntries, projectEvent } from '../modules/bot-core/runtime/live.js'

const userEvent = (seq, text) => ({
  type: 'user/message',
  seq,
  time: seq,
  data: { source: { kind: 'user' }, content: [{ type: 'text', text }], role: 'user' },
})

test('projectEvent: keeps transcript events and drops the rest', () => {
  assert.equal(projectEvent({ type: 'request/header', seq: 1, data: {} }), null)
  assert.equal(projectEvent({ type: 'usage', seq: 2, data: {} }), null)
  assert.equal(projectEvent(null), null)
  const projected = projectEvent(userEvent(9, '你好'))
  assert.deepEqual(projected, {
    type: 'user/message',
    seq: 9,
    time: 9,
    data: { source: { kind: 'user' }, content: [{ type: 'text', text: '你好' }] },
  })
})

test('projectEvent: assistant and tool events lose everything the renderer does not read', () => {
  const assistant = projectEvent({
    type: 'assistant/message',
    seq: 4,
    time: 4,
    data: {
      turn: 1,
      step: 2,
      usage: { total: 900 },
      request: { headers: { authorization: 'secret' } },
      message: { role: 'assistant', content: [{ type: 'text', text: 'ok' }] },
    },
  })
  assert.deepEqual(assistant.data, { turn: 1, step: 2, message: { role: 'assistant', content: [{ type: 'text', text: 'ok' }] } })

  const result = projectEvent({
    type: 'tool/result',
    seq: 5,
    time: 5,
    data: { turn: 1, step: 2, message: { toolCallId: 'c1', isError: false, content: [{ type: 'text', text: 'out' }] } },
  })
  assert.equal(result.data.message.toolCallId, 'c1')
  assert.equal(result.data.message.content[0].text, 'out')
})

test('projectEntries: newest events win and the cap holds', () => {
  const events = []
  for (let index = 0; index < 12; index += 1) events.push(userEvent(index + 1, `第 ${index} 条`))
  events.push({ type: 'usage', seq: 99, data: {} })
  const entries = projectEntries(events, 5)
  assert.equal(entries.length, 5)
  assert.equal(entries[entries.length - 1].event.seq, 12)
  assert.ok(entries.every(entry => entry.event.type === 'user/message'))
})

test('attachLive: relays only its Session, both durable events and chunks', () => {
  const handlers = {}
  const ctx = {
    on(name, handler) {
      handlers[name] = handler
      return () => { delete handlers[name] }
    },
    get() { return undefined },
  }
  const seen = []
  const detach = attachLive(ctx, 'session-a', {
    onEvent: entry => seen.push({ kind: 'event', entry }),
    onFrame: entry => seen.push({ kind: 'frame', entry }),
  })

  handlers['session/event']({ id: 'session-b' }, userEvent(1, '别的会话'))
  handlers['session/event']({ id: 'session-a' }, userEvent(2, '我的'))
  handlers['agent/assistant-stream']({
    agent: { session: { id: 'session-a' } },
    frame: { type: 'chunk', attemptId: 'a1', index: 0, time: 7, chunk: { type: 'text-delta', index: 0, text: 'he' } },
  })
  handlers['agent/assistant-stream']({ agent: { session: { id: 'session-a' } }, frame: { type: 'start', attemptId: 'a1' } })

  assert.equal(seen.length, 2)
  assert.equal(seen[0].kind, 'event')
  assert.equal(seen[0].entry.event.seq, 2)
  assert.equal(seen[1].kind, 'frame')
  assert.equal(seen[1].entry.type, 'transient')
  assert.equal(seen[1].entry.event.data.chunk.text, 'he')

  detach()
  assert.deepEqual(Object.keys(handlers), [])
})