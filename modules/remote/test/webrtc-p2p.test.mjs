import assert from 'node:assert/strict'
import test from 'node:test'
import { createWebRtcSession } from '../src/webrtc-peer.mjs'

test('WebRTC P2P DataChannel (werift)：真实双端 Offer/Answer + ICE 协商并双向传输二进制密文帧', async () => {
  let hostReceived = null
  let clientReceived = null
  let clientOpenedResolve
  let hostOpenedResolve
  const clientOpened = new Promise((r) => { clientOpenedResolve = r })
  const hostOpened = new Promise((r) => { hostOpenedResolve = r })

  const host = createWebRtcSession({
    role: 'host',
    onIceCandidate: (c) => { void client.addIceCandidate(c).catch(() => {}) },
    onOpen: () => hostOpenedResolve(),
    onMessage: (buf) => {
      hostReceived = buf
      host.send(Buffer.from(`ack:${buf.toString('utf8')}`, 'utf8'))
    },
  })

  const client = createWebRtcSession({
    role: 'client',
    onIceCandidate: (c) => { void host.addIceCandidate(c).catch(() => {}) },
    onOpen: () => clientOpenedResolve(),
    onMessage: (buf) => { clientReceived = buf },
  })

  try {
    const offer = await client.createOfferSdp()
    assert.ok(offer && offer.includes('v=0'))
    const answer = await host.acceptOfferAndCreateAnswer(offer)
    assert.ok(answer && answer.includes('v=0'))
    await client.acceptAnswerSdp(answer)

    await Promise.race([
      Promise.all([clientOpened, hostOpened]),
      new Promise((_, reject) => setTimeout(() => reject(new Error('DataChannel open timeout')), 10_000)),
    ])

    assert.equal(client.isOpen(), true)
    assert.equal(host.isOpen(), true)

    const payload = Buffer.from('e2ee-opaque-frame-over-webrtc', 'utf8')
    assert.equal(client.send(payload), true)

    await new Promise((resolve, reject) => {
      const start = Date.now()
      const timer = setInterval(() => {
        if (clientReceived) {
          clearInterval(timer)
          resolve()
        } else if (Date.now() - start > 5_000) {
          clearInterval(timer)
          reject(new Error('DataChannel echo timeout'))
        }
      }, 20)
    })

    assert.equal(hostReceived.toString('utf8'), 'e2ee-opaque-frame-over-webrtc')
    assert.equal(clientReceived.toString('utf8'), 'ack:e2ee-opaque-frame-over-webrtc')
  } finally {
    await client.close()
    await host.close()
  }
})
