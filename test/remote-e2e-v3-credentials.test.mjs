import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { generateKeyPairSync, sign as cryptoSign } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { loadConfig } from '../modules/remote/src/config.mjs'
import { KeyRing, keyRingPath } from '../modules/remote/src/keys.mjs'
import { SessionStore } from '../modules/remote/src/sessions.mjs'
import { ConnectPassword } from '../modules/remote/src/password.mjs'
import { CredentialStore } from '../modules/remote/src/credentials.mjs'
import { createEdge } from '../modules/remote/src/proxy.mjs'
import {
  FRAME_CONTROL,
  FRAME_DATA,
  FrameDecoder,
  PROTO_VERSION_V3,
  bindProof,
  deriveKeys,
  derivePasswordKey,
  derivePasswordKeyFromKdf,
  encodeLengthPrefixed,
  frameAadExtra,
  openFrame,
  sealFrame,
  sharedSecret,
  v3AuthTranscript,
} from '../modules/remote/src/crypto.mjs'
import { b64u, unb64u } from '../modules/remote/src/util.mjs'

const silentLogger = { info() {}, warn() {}, error() {}, debug() {} }

async function startFakeDshUpstream() {
  const server = http.createServer((req, res) => {
    if (req.url === '/api/secret-data') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ ok: true, secret: 'dsh-top-secret-payload', cookieSeen: Boolean(req.headers.cookie) }))
      return
    }
    res.writeHead(200, { 'content-type': 'text/plain' })
    res.end('ok')
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const port = server.address().port
  return {
    port,
    upstream: {
      ready: true,
      info: { host: '127.0.0.1', port, cookie: 'dsh-auth-local=upstream-secret-cookie', token: 'local-launch-token' },
      async ensure() { return this.info },
      authHeaders() { return { cookie: 'dsh-auth-local=upstream-secret-cookie' } },
      describe() { return { ready: true, host: '127.0.0.1', port } },
    },
    close: () => new Promise((r) => server.close(r)),
  }
}

async function sendEncryptedHttp({ baseUrl, sid, cookie, tunnelId, c2s, s2c, seq = 0, method = 'GET', path = '/api/secret-data' }) {
  const inner = Buffer.from(JSON.stringify({ m: method, p: path, h: {} }), 'utf8')
  const frame = sealFrame({
    key: c2s,
    sid: unb64u(sid),
    seq,
    type: FRAME_DATA,
    plaintext: inner,
    aadExtra: frameAadExtra('c2s', tunnelId),
  })
  const res = await fetch(`${baseUrl}/__dsh/e2e`, {
    method: 'POST',
    headers: {
      'content-type': 'application/octet-stream',
      cookie,
      'x-dsh-e2e-sid': sid,
    },
    body: encodeLengthPrefixed(frame),
  })
  assert.equal(res.status, 200)
  const raw = Buffer.from(await res.arrayBuffer())
  const decoder = new FrameDecoder()
  const frames = decoder.push(raw)
  let status = 0
  const bodyChunks = []
  for (const f of frames) {
    const opened = openFrame({
      key: s2c,
      sid: unb64u(sid),
      frame: f,
      aadExtra: frameAadExtra('s2c', tunnelId),
    })
    if (opened.type === FRAME_CONTROL) {
      const meta = JSON.parse(opened.plaintext.toString('utf8'))
      if (meta.s) status = meta.s
    } else if (opened.type === FRAME_DATA) {
      bodyChunks.push(opened.plaintext)
    }
  }
  return { status, body: Buffer.concat(bodyChunks).toString('utf8') }
}

test('E2EE v3 非对称凭证：WebCrypto 不可导出 ECDSA P-256 私钥、一次性配对码、随机 Nonce 防重放、防 MITM 篡改 ECDH 与全链路 AES-256-GCM', async () => {
  const home = mkdtempSync(join(tmpdir(), 'dsh-v3-cred-test-'))
  const up = await startFakeDshUpstream()
  const config = loadConfig({ env: { ...process.env, DSH_REMOTE_HOME: home } })
  config.listen.port = 0
  config.e2e.enabled = true
  config.e2e.strict = true // 严格零知识模式：所有明文业务路径均被禁止，仅允许 E2EE 密文通道

  const keys = new KeyRing({ statePath: keyRingPath(config.stateDir), logger: silentLogger })
  const sessions = new SessionStore({ ttlMs: 3600_000, challengeTtlMs: 120_000, logger: silentLogger })
  const connectPassword = new ConnectPassword({ stateDir: config.stateDir, logger: silentLogger })
  connectPassword.set('MySecurePass2026')
  const credentials = new CredentialStore({ stateDir: config.stateDir, logger: silentLogger })
  const edge = createEdge({ config, keys, sessions, upstream: up.upstream, logger: silentLogger, connectPassword, credentials })
  const addr = await edge.listen()
  const baseUrl = `http://127.0.0.1:${addr.port}`

  try {
    // 0) 严格模式下明文业务路径与明文 /__dsh/connect 全部返回 403
    const plainBlocked = await fetch(`${baseUrl}/api/secret-data`)
    assert.equal(plainBlocked.status, 403)
    const connectBlocked = await fetch(`${baseUrl}/__dsh/connect?password=MySecurePass2026`)
    assert.equal(connectBlocked.status, 403)

    // 1) 模拟浏览器 WebCrypto 生成 extractable: false 的 ECDSA P-256 密钥对
    const deviceKeyPair = await globalThis.crypto.subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' },
      false, // 物理不可导出
      ['sign', 'verify'],
    )
    assert.equal(deviceKeyPair.privateKey.extractable, false)
    await assert.rejects(() => globalThis.crypto.subtle.exportKey('pkcs8', deviceKeyPair.privateKey))
    const pubSpki = b64u(Buffer.from(await globalThis.crypto.subtle.exportKey('spki', deviceKeyPair.publicKey)))

    // 2) 服务端签发一次性配对码，完成公钥注册（服务端不存私钥，配对码用完即焚）
    const pairIssued = credentials.issuePairingCode({ tunnelId: keys.tunnelId, label: 'Test Browser' })
    const pairRes = await fetch(`${baseUrl}/__dsh/v3/pair`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ pubSpki, pairCode: pairIssued.code, label: 'Chrome macOS' }),
    })
    assert.equal(pairRes.status, 200)
    const paired = await pairRes.json()
    assert.equal(paired.ok, true)
    assert.equal(paired.v, PROTO_VERSION_V3)
    assert.ok(paired.credId.startsWith('c_'))

    // 验证配对码用完即焚（重放配对码必须被拒绝）
    const replayPair = await fetch(`${baseUrl}/__dsh/v3/pair`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ pubSpki, pairCode: pairIssued.code }),
    })
    assert.equal(replayPair.status, 401)

    // 审计磁盘上的 credentials.json：确认只包含公钥，绝不包含任何私钥或密码字段
    const diskText = readFileSync(join(config.stateDir, 'credentials.json'), 'utf8')
    assert.ok(diskText.includes(pubSpki))
    assert.equal(diskText.includes('private'), false)
    assert.equal(diskText.includes('MySecurePass2026'), false)
    assert.equal(diskText.includes('dsh-auth-local'), false)

    // 3) 请求一次性随机挑战：GET /__dsh/v3/challenge?credId=...
    const chRes = await fetch(`${baseUrl}/__dsh/v3/challenge?credId=${encodeURIComponent(paired.credId)}`)
    assert.equal(chRes.status, 200)
    const ch = await chRes.json()
    assert.equal(ch.v, PROTO_VERSION_V3)
    assert.equal(unb64u(ch.nonce).length, 16)
    assert.equal(ch.tunnelId, keys.tunnelId)

    // 4) 客户端生成临时 ECDH 公钥，并用不可导出 ECDSA 私钥对 (nonce || tunnelId || ts || cpk || spk) 签名
    const ecdhPair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
    const cpk = b64u(ecdhPair.publicKey.export({ format: 'der', type: 'spki' }))
    const ts = Date.now()
    const transcript = v3AuthTranscript({
      nonce: ch.nonce,
      tunnelId: ch.tunnelId,
      ts,
      cpk,
      spk: ch.spk,
    })
    // WebCrypto 输出 IEEE P1363 64 字节签名
    const sigRaw = Buffer.from(
      await globalThis.crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, deviceKeyPair.privateKey, transcript),
    )
    assert.equal(sigRaw.length, 64)

    const bindBody = {
      v: PROTO_VERSION_V3,
      credId: paired.credId,
      kid: ch.kid,
      nonce: ch.nonce,
      ts,
      cpk,
      sig: b64u(sigRaw),
      tunnelId: ch.tunnelId,
    }
    const bindRes = await fetch(`${baseUrl}/__dsh/v3/bind`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(bindBody),
    })
    assert.equal(bindRes.status, 200)
    const bound = await bindRes.json()
    assert.equal(bound.ok, true)
    assert.equal(bound.v, PROTO_VERSION_V3)
    assert.equal(bound.auth, 'credential')
    const setCookie = (bindRes.headers.getSetCookie?.() || []).find((c) => c.startsWith('dshr_sid='))
    assert.ok(setCookie)
    const sidCookie = setCookie.split(';')[0]

    // 5) 抓包重放同一条 bind 请求必须被立即拒绝（nonce 用完即焚）
    const replayBind = await fetch(`${baseUrl}/__dsh/v3/bind`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(bindBody),
    })
    assert.equal(replayBind.status, 401)
    assert.equal((await replayBind.json()).error, 'challenge_expired')

    // 6) 中间人篡改临时 ECDH 公钥 cpk 或用伪造私钥签名均被 401 拒绝
    const ch2 = await (await fetch(`${baseUrl}/__dsh/v3/challenge?credId=${encodeURIComponent(paired.credId)}`)).json()
    const attackerEcdh = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
    const attackerCpk = b64u(attackerEcdh.publicKey.export({ format: 'der', type: 'spki' }))
    const ts2 = Date.now()
    const realSig2 = Buffer.from(await globalThis.crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      deviceKeyPair.privateKey,
      v3AuthTranscript({ nonce: ch2.nonce, tunnelId: ch2.tunnelId, ts: ts2, cpk, spk: ch2.spk }),
    ))
    const mitmRes = await fetch(`${baseUrl}/__dsh/v3/bind`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        v: PROTO_VERSION_V3,
        credId: paired.credId,
        kid: ch2.kid,
        nonce: ch2.nonce,
        ts: ts2,
        cpk: attackerCpk, // MITM 替换了客户端临时 ECDH 公钥
        sig: b64u(realSig2),
        tunnelId: ch2.tunnelId,
      }),
    })
    assert.equal(mitmRes.status, 401)
    assert.equal((await mitmRes.json()).error, 'bad_signature')

    // 7) 派生 AES-256-GCM 会话密钥并发送加密业务请求（验证全链路端到端加密）
    const shared = sharedSecret(ecdhPair.privateKey.export({ format: 'jwk' }), ch.spk)
    const derived = deriveKeys({
      secret: shared,
      salt: unb64u(ch.nonce),
      kid: ch.kid,
      spk: ch.spk,
      cpk,
      sessionId: unb64u(bound.sid),
      tunnelId: ch.tunnelId,
    })
    const resp = await sendEncryptedHttp({
      baseUrl,
      sid: bound.sid,
      cookie: sidCookie,
      tunnelId: ch.tunnelId,
      c2s: derived.c2s,
      s2c: derived.s2c,
    })
    assert.equal(resp.status, 200)
    const bodyJson = JSON.parse(resp.body)
    assert.equal(bodyJson.secret, 'dsh-top-secret-payload')
    assert.equal(bodyJson.cookieSeen, true)

    // 8) 吊销该设备公钥：活跃会话与新挑战立即全部失效
    const rev = edge.revokeCredential(paired.credId)
    assert.equal(rev.removed, true)
    assert.equal(rev.revokedSessions, 1)
    const afterRevokeCh = await fetch(`${baseUrl}/__dsh/v3/challenge?credId=${encodeURIComponent(paired.credId)}`)
    assert.equal(afterRevokeCh.status, 404)
  } finally {
    await edge.close()
    await up.close()
    rmSync(home, { recursive: true, force: true })
  }
})

test('E2EE v3 兼容 Android Keystore ASN.1 DER 签名、零知识密码自动配对升级与严格模式密文穿透', async () => {
  const home = mkdtempSync(join(tmpdir(), 'dsh-v3-der-test-'))
  const up = await startFakeDshUpstream()
  const config = loadConfig({ env: { ...process.env, DSH_REMOTE_HOME: home } })
  config.listen.port = 0
  config.e2e.enabled = true
  config.e2e.strict = true

  const keys = new KeyRing({ statePath: keyRingPath(config.stateDir), logger: silentLogger })
  const sessions = new SessionStore({ ttlMs: 3600_000, challengeTtlMs: 120_000, logger: silentLogger })
  const connectPassword = new ConnectPassword({ stateDir: config.stateDir, logger: silentLogger })
  connectPassword.set('RelayPass999')
  const credentials = new CredentialStore({ stateDir: config.stateDir, logger: silentLogger })
  const edge = createEdge({ config, keys, sessions, upstream: up.upstream, logger: silentLogger, connectPassword, credentials })
  const edgeAddr = await edge.listen()
  const viaEdge = `http://127.0.0.1:${edgeAddr.port}`

  try {
    // 1) 模拟 Android Keystore 生成 ECDSA P-256 密钥对（ASN.1 DER 签名）并通过首次零知识密码证明自动注册公钥
    const androidKey = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
    const androidSpki = b64u(androidKey.publicKey.export({ format: 'der', type: 'spki' }))

    const hs = await (await fetch(`${viaEdge}/__dsh/handshake`)).json()
    assert.equal(hs.protoMax, PROTO_VERSION_V3)
    const pwKey = derivePasswordKeyFromKdf('RelayPass999', hs.pwKdf, hs.tunnelId)
    const proof = bindProof(pwKey, {
      kid: hs.kid,
      spk: hs.spk,
      cpk: androidSpki,
      nonce: hs.nonce,
      tunnelId: hs.tunnelId,
      auth: 'password',
    })
    const pairRes = await fetch(`${viaEdge}/__dsh/v3/pair`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        auth: 'password',
        pubSpki: androidSpki,
        kid: hs.kid,
        nonce: hs.nonce,
        tunnelId: hs.tunnelId,
        proof: b64u(proof),
        label: 'Android Keystore',
      }),
    })
    assert.equal(pairRes.status, 200)
    const paired = await pairRes.json()

    // 2) 使用 ASN.1 DER 签名（与 Android Keystore SHA256withECDSA 格式一致）完成挑战认证
    const ch = await (await fetch(`${viaEdge}/__dsh/v3/challenge?credId=${encodeURIComponent(paired.credId)}`)).json()
    const ecdhPair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
    const cpk = b64u(ecdhPair.publicKey.export({ format: 'der', type: 'spki' }))
    const ts = Date.now()
    const derSig = cryptoSign(
      'sha256',
      v3AuthTranscript({ nonce: ch.nonce, tunnelId: ch.tunnelId, ts, cpk, spk: ch.spk }),
      { key: androidKey.privateKey, dsaEncoding: 'der' },
    )
    assert.equal(derSig[0], 0x30, 'ASN.1 DER 签名应以 0x30 开头')

    const bindRes = await fetch(`${viaEdge}/__dsh/v3/bind`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        v: PROTO_VERSION_V3,
        credId: paired.credId,
        kid: ch.kid,
        nonce: ch.nonce,
        ts,
        cpk,
        sig: b64u(derSig),
        tunnelId: ch.tunnelId,
      }),
    })
    assert.equal(bindRes.status, 200)
    const bound = await bindRes.json()
    const sidCookie = (bindRes.headers.getSetCookie?.() || []).find((c) => c.startsWith('dshr_sid=')).split(';')[0]

    // 3) 严格模式拦截明文 /api/*，但经 /__dsh/e2e 的 AES-256-GCM 密文请求正常穿透
    const blockedPlain = await fetch(`${viaEdge}/api/secret-data`, { headers: { cookie: sidCookie } })
    assert.equal(blockedPlain.status, 403)

    const shared = sharedSecret(ecdhPair.privateKey.export({ format: 'jwk' }), ch.spk)
    const derived = deriveKeys({
      secret: shared,
      salt: unb64u(ch.nonce),
      kid: ch.kid,
      spk: ch.spk,
      cpk,
      sessionId: unb64u(bound.sid),
      tunnelId: ch.tunnelId,
    })
    const resp = await sendEncryptedHttp({
      baseUrl: viaEdge,
      sid: bound.sid,
      cookie: sidCookie,
      tunnelId: ch.tunnelId,
      c2s: derived.c2s,
      s2c: derived.s2c,
    })
    assert.equal(resp.status, 200)
    const bodyJson = JSON.parse(resp.body)
    assert.equal(bodyJson.secret, 'dsh-top-secret-payload')
  } finally {
    await edge.close()
    await up.close()
    rmSync(home, { recursive: true, force: true })
  }
})
