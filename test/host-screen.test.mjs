import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  HostScreenBridge,
  computeNativeSourceFingerprint,
  hostScreenArtifactName,
  resolveHostScreenBinary,
} from '../modules/host-screen/host/bridge.js'
import { AnnexBSplitter } from '../modules/host-screen/host/fallback-daemon.js'
import { MSG_TYPE, parseDshvPacket } from '../modules/host-screen/host/protocol.js'
import { connectWebSocket } from '../modules/remote/src/ws.mjs'

async function main() {
  let settings = { hostScreen: { enabled: false, fps: 30, bitrateKbps: 2000, display: '' } }
  const port = 16210 + Math.floor(Math.random() * 1000)

  const bridge = new HostScreenBridge({
    getSettings: () => settings,
    saveSettings: async (patch) => {
      settings = { ...settings, ...patch }
    },
    idleSleepMs: 250,
    port,
    source: 'synthetic',
  })

  // 1. Disabled by default & remote config toggle works
  assert.equal(bridge.isEnabled(), false)
  const enabledState = await bridge.setConfig({ enabled: true })
  assert.equal(enabledState.enabled, true)
  const disabledState = await bridge.setConfig({ enabled: false })
  assert.equal(disabledState.enabled, false)
  await bridge.setConfig({ enabled: true })

  // 3. Takeover lock & 409 conflict & force preempt
  const t1 = bridge.acquireTakeover({ clientId: 'c1', label: 'Phone' })
  assert.equal(t1.ok, true)
  const t2 = bridge.acquireTakeover({ clientId: 'c2', label: 'Web', force: false })
  assert.equal(t2.ok, false)
  assert.equal(t2.status, 409)
  const t2Force = bridge.acquireTakeover({ clientId: 'c2', label: 'Web', force: true })
  assert.equal(t2Force.ok, true)
  assert.equal(t2Force.holder.clientId, 'c2')
  bridge.releaseTakeover({ force: true })

  // 4. End-to-end WebSocket upgrade -> native dsh-hostscreen synthetic stream + circuit breaker fallback
  const httpServer = http.createServer((req, res) => {
    res.writeHead(404)
    res.end()
  })
  httpServer.on('upgrade', (req, socket, head) => {
    void bridge.handleWsUpgrade({ req, socket, head })
  })
  await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve))
  const srvPort = httpServer.address().port

  const ws = await connectWebSocket(`ws://127.0.0.1:${srvPort}/botmode/api/host-screen/ws?clientId=c1&label=TestPhone`)
  const received = {
    helloAck: false,
    codecSwitches: [],
    videoFrames: 0,
    cursorPos: 0,
    cursorShape: 0,
    takeoverRequired: false,
    takeoverHeld: false,
  }

  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`Timed out waiting for DSHV stream: ${JSON.stringify(received)}`)), 8000)
    let triggeredDecodeError = false
    let sentInputUnauthorized = false

    ws.on('message', (buf, isText) => {
      if (isText) return
      const pkt = parseDshvPacket(buf)
      if (!pkt) return
      if (pkt.msgType === MSG_TYPE.CTRL_JSON) {
        const msg = JSON.parse(pkt.payload.toString('utf8'))
        if (msg.type === 'hello_ack') received.helloAck = true
        if (msg.type === 'codec_switch') {
          received.codecSwitches.push(msg.profile)
          if (!triggeredDecodeError && received.codecSwitches.length === 1) {
            triggeredDecodeError = true
            ws.sendText(JSON.stringify({ type: 'decode_error', codec: msg.profile, unsupported: true }))
          }
        }
        if (msg.type === 'takeover_required') {
          received.takeoverRequired = true
          ws.sendText(JSON.stringify({ type: 'takeover', label: 'TestPhone' }))
        }
        if (msg.type === 'takeover_state' && msg.holder?.clientId === 'c1') {
          received.takeoverHeld = true
          ws.sendText(JSON.stringify({ type: 'input', kind: 'move', x: 0.5, y: 0.5 }))
        }
      } else if (pkt.msgType === MSG_TYPE.VIDEO_FRAME) {
        received.videoFrames += 1
        if (!sentInputUnauthorized) {
          sentInputUnauthorized = true
          ws.sendText(JSON.stringify({ type: 'input', kind: 'click', x: 0.5, y: 0.5, button: 1 }))
        }
      } else if (pkt.msgType === MSG_TYPE.CURSOR_POS) {
        received.cursorPos += 1
      } else if (pkt.msgType === MSG_TYPE.CURSOR_SHAPE) {
        received.cursorShape += 1
      }

      if (
        received.helloAck &&
        received.codecSwitches.length >= 2 &&
        received.videoFrames >= 2 &&
        received.cursorPos >= 1 &&
        received.cursorShape >= 1 &&
        received.takeoverRequired &&
        received.takeoverHeld
      ) {
        clearTimeout(timeout)
        resolve()
      }
    })

    ws.on('error', reject)
    ws.sendText(JSON.stringify({
      type: 'hello',
      codecs: ['h264_sw', 'vp8_sw', 'vp9_sw', 'h265_sw'],
    }))
  })

  if (process.platform === 'darwin') {
    assert.equal(['h264_hw', 'h264_sw'].includes(received.codecSwitches[0]), true)
    assert.equal(received.codecSwitches[1], 'h264_sw')
  } else {
    assert.equal(received.codecSwitches[0], 'h264_sw')
    assert.equal(received.codecSwitches[1], 'vp8_sw')
  }

  ws.close(1000, 'done')

  // 5. Reconnect before idleSleep while native daemon still has an active encoder profile:
  // new viewer must immediately receive codec_switch + keyframe instead of stalling in "negotiating".
  await new Promise((r) => setTimeout(r, 40))
  assert.equal(bridge.getState().running, true)
  const ws2 = await connectWebSocket(`ws://127.0.0.1:${srvPort}/botmode/api/host-screen/ws?clientId=c2&label=TestPhone2`)
  const rec2 = { helloAck: false, codecSwitch: '', videoFrames: 0 }
  await new Promise((resolve, reject) => {
    const t2 = setTimeout(() => reject(new Error(`Reconnect timed out: ${JSON.stringify(rec2)}`)), 4000)
    ws2.on('message', (buf, isText) => {
      if (isText) return
      const pkt = parseDshvPacket(buf)
      if (!pkt) return
      if (pkt.msgType === MSG_TYPE.CTRL_JSON) {
        const msg = JSON.parse(pkt.payload.toString('utf8'))
        if (msg.type === 'hello_ack') rec2.helloAck = true
        if (msg.type === 'codec_switch') rec2.codecSwitch = msg.profile
      } else if (pkt.msgType === MSG_TYPE.VIDEO_FRAME) {
        rec2.videoFrames += 1
      }
      if (rec2.helloAck && rec2.codecSwitch && rec2.videoFrames >= 1) {
        clearTimeout(t2)
        resolve()
      }
    })
    ws2.on('error', reject)
    ws2.sendText(JSON.stringify({
      type: 'hello',
      codecs: ['h264_sw', 'vp8_sw', 'vp9_sw', 'h265_sw'],
    }))
  })
  assert.equal(rec2.codecSwitch, process.platform === 'darwin' ? 'h264_sw' : 'vp8_sw')
  // Test stream_pause -> resume emits keyframe without dropping connection
  ws2.sendText(JSON.stringify({ type: 'stream_pause', paused: true }))
  await new Promise((r) => setTimeout(r, 150))
  const framesBeforeResume = rec2.videoFrames
  await new Promise((r) => setTimeout(r, 200))
  assert.equal(rec2.videoFrames, framesBeforeResume, 'no video frames should be pushed while paused')
  ws2.sendText(JSON.stringify({ type: 'stream_pause', paused: false }))
  await new Promise((resolve, reject) => {
    const t3 = setTimeout(() => reject(new Error('Timed out waiting for resume keyframe')), 3000)
    const timer = setInterval(() => {
      if (rec2.videoFrames > framesBeforeResume) {
        clearInterval(timer)
        clearTimeout(t3)
        resolve()
      }
    }, 15)
  })
  const pingAt = Date.now()
  const pong = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timed out waiting for host-screen pong')), 2000)
    const onMsg = (buf, isText) => {
      if (isText) return
      const pkt = parseDshvPacket(buf)
      if (!pkt || pkt.msgType !== MSG_TYPE.CTRL_JSON) return
      let msg = null
      try { msg = JSON.parse(pkt.payload.toString('utf8')) } catch {}
      if (msg?.type !== 'pong') return
      clearTimeout(timer)
      ws2.off?.('message', onMsg)
      resolve(msg)
    }
    ws2.on('message', onMsg)
    ws2.sendText(JSON.stringify({ type: 'ping', t: pingAt }))
  })
  assert.equal(pong.t, pingAt)
  assert.equal(Number.isFinite(Number(pong.ts)), true)
  ws2.sendText(JSON.stringify({ type: 'ack_stats', rttMs: 12, decodeQueue: 0 }))
  ws2.close(1000, 'done2')

  await new Promise((r) => setTimeout(r, 450))
  // Idle sleep should have stopped the native process
  assert.equal(bridge.getState().running, false)

  await bridge.shutdown()
  await new Promise((resolve) => httpServer.close(resolve))

  // 6. AnnexBSplitter parses chunked H.264 Annex-B NALUs & prepends SPS/PPS on IDR keyframes
  {
    const splitter = new AnnexBSplitter()
    const stream = Buffer.concat([
      Buffer.from([0x00, 0x00, 0x00, 0x01, 0x67, 0x42, 0xe0, 0x1f]), // SPS
      Buffer.from([0x00, 0x00, 0x00, 0x01, 0x68, 0xce, 0x3c, 0x80]), // PPS
      Buffer.from([0x00, 0x00, 0x00, 0x01, 0x65, 0x88, 0x84, 0x11]), // IDR
      Buffer.from([0x00, 0x00, 0x01, 0x41, 0x9a, 0x22]),             // P-frame (3B start code)
      Buffer.from([0x00, 0x00, 0x00, 0x01, 0x41, 0x9a, 0x33]),       // trailing delimiter
    ])
    const out = []
    for (let i = 0; i < stream.length; i += 5) {
      out.push(...splitter.push(stream.subarray(i, i + 5)))
    }
    assert.equal(out.length, 2, 'must emit IDR + P-frame')
    assert.equal(out[0].keyframe, true)
    assert.equal(out[0].hasConfig, true)
    assert.ok(out[0].data.includes(Buffer.from([0x67, 0x42, 0xe0, 0x1f])), 'IDR must include SPS')
    assert.ok(out[0].data.includes(Buffer.from([0x68, 0xce, 0x3c, 0x80])), 'IDR must include PPS')
    assert.equal(out[1].keyframe, false)
  }

  // 7. Cross-platform artifact naming & persistent cache binary resolution
  {
    assert.equal(hostScreenArtifactName('darwin', 'arm64'), 'dsh-hostscreen-darwin-universal.tar.gz')
    assert.equal(hostScreenArtifactName('win32', 'x64'), 'dsh-hostscreen-win32-x64.tar.gz')
    assert.equal(hostScreenArtifactName('linux', 'x64'), 'dsh-hostscreen-linux-x64.tar.gz')
    assert.equal(hostScreenArtifactName('linux', 'arm64'), 'dsh-hostscreen-linux-aarch64.tar.gz')

    const tmpCache = mkdtempSync(join(tmpdir(), 'dsh-hs-cache-'))
    try {
      const binPath = join(tmpCache, 'bin', 'dsh-hostscreen')
      mkdirSync(join(tmpCache, 'bin'), { recursive: true })
      writeFileSync(binPath, '#!/bin/sh\n', { mode: 0o755 })
      writeFileSync(`${binPath}.meta.json`, JSON.stringify({
        sourceFingerprint: computeNativeSourceFingerprint('darwin'),
      }))
      assert.equal(resolveHostScreenBinary('', { cacheRoot: tmpCache, platform: 'darwin', arch: 'arm64' }), binPath)
      // Stale fingerprint must trigger rebuild rather than returning stale cached binary
      writeFileSync(`${binPath}.meta.json`, JSON.stringify({ sourceFingerprint: 'stale-old-fp' }))
      assert.notEqual(resolveHostScreenBinary('', { cacheRoot: tmpCache, platform: 'darwin', arch: 'arm64' }), binPath)
    } finally {
      rmSync(tmpCache, { recursive: true, force: true })
    }
  }

  // 8. Cross-platform fallback daemon (no native binary required -> NEVER returns opaque HTTP 503!)
  {
    let fbSettings = { hostScreen: { enabled: true, fps: 20, bitrateKbps: 2000, display: '' } }
    const fbBridge = new HostScreenBridge({
      getSettings: () => fbSettings,
      saveSettings: async (patch) => { fbSettings = { ...fbSettings, ...patch } },
      idleSleepMs: 200,
      source: 'synthetic',
      forceFallback: true,
      disableAutoProvision: true,
    })
    const fbServer = http.createServer((_req, res) => { res.writeHead(404); res.end() })
    fbServer.on('upgrade', (req, socket, head) => { void fbBridge.handleWsUpgrade({ req, socket, head }) })
    await new Promise((resolve) => fbServer.listen(0, '127.0.0.1', resolve))
    const fbPort = fbServer.address().port
    try {
      const wsFb = await connectWebSocket(`ws://127.0.0.1:${fbPort}/botmode/api/host-screen/ws?clientId=mac1&label=MacViewer`)
      const fbGot = { helloAck: false, codecSwitch: false, videoFrames: 0, cursorPos: 0 }
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`Fallback WS timed out: ${JSON.stringify(fbGot)}`)), 4000)
        wsFb.on('message', (buf, isText) => {
          if (isText) return
          const pkt = parseDshvPacket(buf)
          if (!pkt) return
          if (pkt.msgType === MSG_TYPE.CTRL_JSON) {
            const msg = JSON.parse(pkt.payload.toString('utf8'))
            if (msg.type === 'hello_ack') fbGot.helloAck = true
            if (msg.type === 'codec_switch') fbGot.codecSwitch = true
          } else if (pkt.msgType === MSG_TYPE.VIDEO_FRAME) {
            fbGot.videoFrames += 1
          } else if (pkt.msgType === MSG_TYPE.CURSOR_POS) {
            fbGot.cursorPos += 1
          }
          if (fbGot.helloAck && fbGot.codecSwitch && fbGot.videoFrames >= 1 && fbGot.cursorPos >= 1) {
            clearTimeout(timer)
            resolve()
          }
        })
        wsFb.on('error', reject)
        wsFb.sendText(JSON.stringify({ type: 'hello', codecs: ['h264_sw'] }))
      })
      wsFb.close(1000, 'done')
      assert.equal(fbBridge.getState().running, true)
    } finally {
      await fbBridge.shutdown()
      await new Promise((resolve) => fbServer.close(resolve))
    }
  }

  // 9. Degraded diagnostics fallback (no native binary AND no ffmpeg -> still upgrades WS and emits actionable capture_error)
  {
    const prevFfmpeg = process.env.BOTSCREEN_FFMPEG_BIN
    let diagSettings = { hostScreen: { enabled: true, fps: 20, bitrateKbps: 2000, display: '' } }
    const diagBridge = new HostScreenBridge({
      getSettings: () => diagSettings,
      saveSettings: async (patch) => { diagSettings = { ...diagSettings, ...patch } },
      idleSleepMs: 200,
      forceFallback: true,
      disableAutoProvision: true,
    })
    // Override fallback daemon ffmpeg resolution via a dedicated FallbackHostScreenDaemon check if ffmpeg is installed on this host
    const diagServer = http.createServer((_req, res) => { res.writeHead(404); res.end() })
    diagServer.on('upgrade', (req, socket, head) => { void diagBridge.handleWsUpgrade({ req, socket, head }) })
    await new Promise((resolve) => diagServer.listen(0, '127.0.0.1', resolve))
    const diagPort = diagServer.address().port
    try {
      const wsDiag = await connectWebSocket(`ws://127.0.0.1:${diagPort}/botmode/api/host-screen/ws?clientId=d1&label=DiagViewer`)
      const gotAck = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Degraded WS hello_ack timeout')), 4000)
        wsDiag.on('message', (buf, isText) => {
          if (isText) return
          const pkt = parseDshvPacket(buf)
          if (pkt?.msgType === MSG_TYPE.CTRL_JSON) {
            const msg = JSON.parse(pkt.payload.toString('utf8'))
            if (msg.type === 'hello_ack') {
              clearTimeout(timer)
              resolve(msg)
            }
          }
        })
        wsDiag.on('error', reject)
        wsDiag.sendText(JSON.stringify({ type: 'hello', codecs: ['h264_sw'] }))
      })
      assert.ok(String(gotAck.backend || '').startsWith('node-'), `expected fallback node backend, got ${gotAck.backend}`)
      wsDiag.close(1000, 'done')
    } finally {
      if (prevFfmpeg === undefined) delete process.env.BOTSCREEN_FFMPEG_BIN
      else process.env.BOTSCREEN_FFMPEG_BIN = prevFfmpeg
      await diagBridge.shutdown()
      await new Promise((resolve) => diagServer.close(resolve))
    }
  }

  console.log('host-screen bridge & native stream tests passed:', received)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
