import assert from 'node:assert/strict'
import test from 'node:test'
import {
  classifyMediaPayload,
  decodeBinFrame,
  dropStaleMediaFrames,
  encodeBinFrame,
  shedCongestedDshvVideo,
} from '../modules/remote/src/gateway-agent.mjs'
import { buildCtrlJsonPacket, buildDshvPacket, MSG_TYPE } from '../modules/host-screen/host/protocol.js'
import { buildVideoFramePacket } from '../modules/host-screen/host/fallback-daemon.js'

const WS_BIN = 0x21

function dsh1({ full }) {
  const header = Buffer.from(JSON.stringify({ type: 'frame', full, tiles: [] }))
  const out = Buffer.alloc(8 + header.length)
  out.write('DSH1')
  out.writeUInt32LE(header.length, 4)
  header.copy(out, 8)
  return out
}

function mediaItem(bridgeId, payload) {
  return {
    bin: true,
    data: encodeBinFrame(WS_BIN, { id: bridgeId }, payload),
    bridgeId,
    keyframe: classifyMediaPayload(payload).keyframe,
  }
}

test('classifyMediaPayload distinguishes DSH1 full/delta and DSHV key/delta/ctrl', () => {
  assert.deepEqual(classifyMediaPayload(dsh1({ full: true })), { kind: 'dsh1', keyframe: true })
  assert.deepEqual(classifyMediaPayload(dsh1({ full: false })), { kind: 'dsh1', keyframe: false })
  const key = buildVideoFramePacket({ seq: 1, keyframe: true, hasConfig: true, data: Buffer.from([0, 0, 0, 1, 0x65]) })
  const delta = buildVideoFramePacket({ seq: 2, keyframe: false, data: Buffer.from([0, 0, 0, 1, 0x41]) })
  assert.deepEqual(classifyMediaPayload(key), { kind: 'dshv', keyframe: true })
  assert.deepEqual(classifyMediaPayload(delta), { kind: 'dshv', keyframe: false })
  const ctrl = buildCtrlJsonPacket(3, { type: 'pong', t: 1, ts: 2 })
  assert.deepEqual(classifyMediaPayload(ctrl), { kind: 'dshv-ctrl', keyframe: true })
  assert.equal(classifyMediaPayload(Buffer.from('DSHK\0\0\0\0')).kind, 'keepalive')
})

test('dropStaleMediaFrames keeps DSH1 dirty tiles and GOP P-frames', () => {
  const queue = [
    mediaItem('b1', dsh1({ full: true })),
    mediaItem('b1', dsh1({ full: false })),
    mediaItem('b1', buildVideoFramePacket({ seq: 1, keyframe: true, data: Buffer.from([1]) })),
    mediaItem('b1', buildVideoFramePacket({ seq: 2, keyframe: false, data: Buffer.from([2]) })),
    mediaItem('b2', dsh1({ full: true })),
  ]

  const dsh1DeltaDrop = dropStaleMediaFrames(queue, 'b1', classifyMediaPayload(dsh1({ full: false })))
  assert.equal(dsh1DeltaDrop.dropped, 0)
  assert.equal(queue.length, 5)

  const dsh1FullDrop = dropStaleMediaFrames(queue, 'b1', classifyMediaPayload(dsh1({ full: true })))
  assert.equal(dsh1FullDrop.dropped, 1)
  assert.equal(classifyMediaPayload(decodeBinFrame(queue[0].data).payload).kind, 'dsh1')
  assert.equal(classifyMediaPayload(decodeBinFrame(queue[0].data).payload).keyframe, false)

  const pDrop = dropStaleMediaFrames(queue, 'b1', classifyMediaPayload(buildVideoFramePacket({
    seq: 3,
    keyframe: false,
    data: Buffer.from([3]),
  })))
  assert.equal(pDrop.dropped, 0)

  const ctrlDrop = dropStaleMediaFrames(queue, 'b1', classifyMediaPayload(buildCtrlJsonPacket(9, { type: 'cursor' })))
  assert.equal(ctrlDrop.dropped, 0)

  const keyDrop = dropStaleMediaFrames(queue, 'b1', classifyMediaPayload(buildVideoFramePacket({
    seq: 4,
    keyframe: true,
    data: Buffer.from([4]),
  })))
  assert.equal(keyDrop.dropped, 2)
  assert.equal(queue.some((item) => item.bridgeId === 'b2'), true)
  assert.equal(queue.filter((item) => item.bridgeId === 'b1').length, 1)
})

test('shedCongestedDshvVideo keeps latest keyframe and control packets', () => {
  const queue = [
    mediaItem('b1', buildVideoFramePacket({ seq: 1, keyframe: false, data: Buffer.from([1]) })),
    mediaItem('b1', buildCtrlJsonPacket(2, { type: 'pong', t: 1 })),
    mediaItem('b1', buildVideoFramePacket({ seq: 3, keyframe: true, data: Buffer.from([3]) })),
    mediaItem('b1', buildVideoFramePacket({ seq: 4, keyframe: false, data: Buffer.from([4]) })),
    mediaItem('other', buildDshvPacket(MSG_TYPE.VIDEO_FRAME, 0, 1, Buffer.alloc(8))),
  ]
  const shed = shedCongestedDshvVideo(queue, 'b1')
  assert.equal(shed.keptKeyframe, true)
  assert.equal(shed.dropped, 2)
  const kinds = queue
    .filter((item) => item.bridgeId === 'b1')
    .map((item) => classifyMediaPayload(decodeBinFrame(item.data).payload))
  assert.deepEqual(kinds, [
    { kind: 'dshv-ctrl', keyframe: true },
    { kind: 'dshv', keyframe: true },
  ])
})
