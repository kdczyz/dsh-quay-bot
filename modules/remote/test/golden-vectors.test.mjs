import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  bindProof,
  deriveKeys,
  derivePasswordKey,
  frameAadExtra,
  openFrame,
  passwordKdfSalt,
  sealFrame,
  v3AuthTranscript,
} from '../src/crypto.mjs'
import {
  issueTurnCredentials,
  validateSignalEnvelope,
  verifyTurnCredential,
} from '../src/webrtc-signaling.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const VECTOR_PATH = join(HERE, '..', '..', '..', 'fixtures', 'crypto', 'v3-golden-vectors.json')

test('golden vectors：E2EE v2/v3 派生、Transcript 与 AES-GCM 帧封解逐字节匹配', () => {
  const vec = JSON.parse(readFileSync(VECTOR_PATH, 'utf8'))
  const { inputs, expected } = vec
  const secret = Buffer.from(inputs.secretHex, 'hex')
  const salt = Buffer.from(inputs.saltHex, 'hex')
  const sid = Buffer.from(inputs.sidHex, 'hex')
  const nonce = Buffer.from(inputs.nonceHex, 'hex')
  const psk = Buffer.from(inputs.pskHex, 'hex')
  const plaintext = Buffer.from(inputs.plaintextUtf8, 'utf8')

  assert.equal(passwordKdfSalt(inputs.tunnelId), expected.passwordKdfSalt)
  assert.equal(
    derivePasswordKey(inputs.password, inputs.tunnelId, inputs.iterations).toString('hex'),
    expected.derivedPasswordKeyHex,
  )
  assert.equal(
    v3AuthTranscript({ nonce, tunnelId: inputs.tunnelId, ts: inputs.ts, cpk: inputs.cpk, spk: inputs.spk }).toString('hex'),
    expected.v3AuthTranscriptHex,
  )

  const keys = deriveKeys({
    secret,
    salt,
    kid: inputs.kid,
    spk: inputs.spk,
    cpk: inputs.cpk,
    sessionId: sid,
    tunnelId: inputs.tunnelId,
  })
  assert.equal(keys.c2s.toString('hex'), expected.c2sKeyHex)
  assert.equal(keys.s2c.toString('hex'), expected.s2cKeyHex)

  assert.equal(
    Buffer.from(bindProof(psk, {
      kid: inputs.kid,
      spk: inputs.spk,
      cpk: inputs.cpk,
      nonce: nonce.toString('base64url'),
      tunnelId: inputs.tunnelId,
      auth: 'psk',
    })).toString('hex'),
    Buffer.from(expected.bindProofV2B64u.data).toString('hex'),
  )

  const aadExtra = frameAadExtra('c2s', inputs.tunnelId)
  assert.equal(aadExtra.toString('hex'), expected.aadExtraC2sHex)
  const sealed = sealFrame({ key: keys.c2s, sid, seq: inputs.seq, type: inputs.frameType, plaintext, aadExtra })
  assert.equal(sealed.toString('hex'), expected.sealedFrameHex)

  const opened = openFrame({ key: keys.c2s, sid, frame: sealed, aadExtra })
  assert.equal(opened.seq, inputs.seq)
  assert.equal(opened.type, inputs.frameType)
  assert.equal(opened.plaintext.toString('utf8'), inputs.plaintextUtf8)
})

test('WebRTC 信令校验与 TURN REST API 短期凭证签发/校验', () => {
  const issued = issueTurnCredentials({
    secret: 'test-turn-secret',
    deviceId: 'h0123456789abcdef',
    stunUrls: ['stun:161.33.207.91:3478'],
    turnUrls: ['turn:161.33.207.91:3478?transport=udp'],
    ttlSeconds: 300,
    nowUnixSec: 1_700_000_000,
  })
  assert.equal(issued.ok, true)
  assert.equal(issued.username, '1700000300:h0123456789abcdef')
  assert.equal(verifyTurnCredential('test-turn-secret', issued.username, issued.credential), true)
  assert.equal(verifyTurnCredential('wrong-secret', issued.username, issued.credential), false)
  assert.equal(issued.iceServers.length, 2)

  assert.equal(validateSignalEnvelope({ type: 'offer', connectionId: 'c1', targetDeviceId: 'h1', sdp: 'v=0' }).ok, true)
  assert.equal(validateSignalEnvelope({ type: 'evil', connectionId: 'c1', targetDeviceId: 'h1' }).ok, false)
  assert.equal(validateSignalEnvelope({ type: 'ice', connectionId: '', targetDeviceId: 'h1' }).ok, false)
})
