/**
 * Bot prompts prepend Host-recalled memory as `<relevant-memories>` and
 * `<scene-navigation>` blocks. Those blocks belong to the prompt, not to the
 * conversation, so the transcript reads them out before rendering.
 */
import assert from 'node:assert/strict'
import test from 'node:test'

import { foldTranscript, stripInjectedContext } from '../modules/bot-core/runtime/transcript.js'

test('stripInjectedContext: drops memory and scene blocks, keeps what the user typed', () => {
  const text = [
    '<relevant-memories>',
    '以下是当前对话召回的相关记忆（仅作参考）：',
    '- [fact] 一条内部记忆',
    '</relevant-memories>',
    '',
    '<scene-navigation>',
    'Available scenes:',
    '- Scene: automation/routines',
    '</scene-navigation>',
    '',
    '看一下我的阿里云的 ak/sk 删了没',
  ].join('\n')
  assert.equal(stripInjectedContext(text), '看一下我的阿里云的 ak/sk 删了没')
})

test('stripInjectedContext: an unclosed block (still streaming) never reaches the pane', () => {
  assert.equal(stripInjectedContext('<relevant-memories>\n- [fact] 半截'), '')
  assert.equal(stripInjectedContext('先说结论\n<scene-navigation>\n- Scene: a'), '先说结论')
})

test('stripInjectedContext: normal prose and fenced code stay untouched', () => {
  assert.equal(stripInjectedContext('普通回答，没有注入。'), '普通回答，没有注入。')
  const code = '```html\n<relevant-memories>示例</relevant-memories>\n```'
  assert.equal(stripInjectedContext(code), code)
})

test('foldTranscript: an injected-only user event is not a visible turn', () => {
  const events = [
    { type: 'user/message', seq: 1, data: { source: { kind: 'user' }, content: [{ type: 'text', text: '<relevant-memories>\n- [fact] x\n</relevant-memories>' }] } },
    { type: 'user/message', seq: 2, data: { source: { kind: 'user' }, content: [{ type: 'text', text: '<scene-navigation>\n- Scene: a\n</scene-navigation>\n\n真正的问题' }] } },
  ]
  const turns = foldTranscript(events, { limit: 10 })
  assert.equal(turns.length, 1)
  assert.equal(turns[0].text, '真正的问题')
})
