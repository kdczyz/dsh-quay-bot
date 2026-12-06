#!/usr/bin/env node
/**
 * Vault service — the single place where a stored password is ever decrypted.
 *
 * Runs as its own process (systemd --user `vault.service`) listening on a
 * 0700 unix socket. Nothing else on the machine gets the master key: the Bot
 * gateway talks to it over the socket, and the only operations it exposes are
 * "store a secret" and "paste a secret into a window" — there is deliberately
 * no endpoint that hands a secret back to a caller.
 *
 * Transport for the secret in: RSA-3072 OAEP(SHA-256) wraps a random AES-256
 * key, AES-256-GCM carries the payload. RSA is chosen over X25519 because the
 * Android client targets minSdk 26, where only RSA-OAEP is available natively.
 * Each card mints a fresh key pair, so a captured card public key buys nothing
 * once the card expires.
 *
 * At rest: AES-256-GCM under a 32-byte master key at ~/.vault/master.key (0600).
 * Origin HMAC is the lookup key; the display origin is separately AES-GCM
 * encrypted so settings can show site/account metadata without a password.
 */
import { createServer } from 'node:http'
import {
  createCipheriv, createDecipheriv, createHmac, createHash, generateKeyPairSync,
  privateDecrypt, publicEncrypt, randomBytes, constants as cryptoConstants, timingSafeEqual,
} from 'node:crypto'
import { chmod, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const HOME = process.env.HOME || process.env.USERPROFILE || homedir()
const DIR = join(HOME, '.vault')
const IS_WIN_PIPE = process.platform === 'win32'
const SOCK = process.env.VAULT_SOCKET || (
  IS_WIN_PIPE
    ? `\\\\.\\pipe\\dsh-botmode-vault-${createHash('sha256').update(HOME.toLowerCase()).digest('hex').slice(0, 12)}`
    : join(DIR, 'vault.sock')
)
const STATE_PATH = join(DIR, 'state.json')
const MASTER_PATH = join(DIR, 'master.key')
const BOTSCREEN = (process.env.BOTSCREEN_URL || 'http://127.0.0.1:6200').replace(/\/+$/, '')
const BOTSCREEN_ADMIN_TOKEN = String(process.env.BOTSCREEN_ADMIN_TOKEN || '').trim()
const CARD_TTL_MS = 10 * 60 * 1000
const MAX_BODY = 64 * 1024
const MAX_AUDIT = 2000

/** Sensitive values never reach stdout; only opaque ids are logged. */
const log = (...parts) => console.error('[vault]', ...parts)

// ---------------------------------------------------------------- master key

let master = null

async function loadMaster() {
  await mkdir(DIR, { recursive: true, mode: 0o700 })
  try {
    master = await readFile(MASTER_PATH)
  } catch (_error) {
    master = randomBytes(32)
    await writeFile(MASTER_PATH, master, { mode: 0o600 })
    log('master key created')
  }
  const info = existsSync(MASTER_PATH)
  if (!info) throw new Error('master key missing')
  try { await chmod(MASTER_PATH, 0o600) } catch (_error) { /* best effort */ }
  if (master.length !== 32) throw new Error(`master key must be 32 bytes, got ${master.length}`)
}

// ------------------------------------------------------------------- state

let state = { v: 1, entries: [], audit: [] }
const cards = new Map() // cardId -> { origin, originKind, title, usernamePrefill, privateKey, expiresAt }

async function loadState() {
  try {
    const raw = await readFile(STATE_PATH, 'utf8')
    const parsed = JSON.parse(raw)
    if (parsed && parsed.v === 1 && Array.isArray(parsed.entries)) state = parsed
  } catch (_error) {
    state = { v: 1, entries: [], audit: [] }
  }
  try { await chmod(STATE_PATH, 0o600) } catch (_error) { /* not created yet */ }
}

let writeChain = Promise.resolve()

function saveState() {
  writeChain = writeChain.then(async () => {
    const temp = `${STATE_PATH}.${process.pid}.tmp`
    await writeFile(temp, JSON.stringify(state), { mode: 0o600 })
    await rename(temp, STATE_PATH)
  }).catch(error => log('state write failed:', String(error && error.message)))
  return writeChain
}

function pruneCards() {
  const now = Date.now()
  for (const [id, card] of cards) if (card.expiresAt <= now) cards.delete(id)
}

// --------------------------------------------------------------- primitives

const b64 = buf => Buffer.from(buf).toString('base64url')
const unb64 = text => Buffer.from(String(text || ''), 'base64url')

/** Origin digest — index key that does not disclose the site when the store leaks. */
function originHash(origin) {
  return createHmac('sha256', master).update(String(origin)).digest('hex').slice(0, 32)
}

function fingerprint(origin, username) {
  return createHash('sha256').update(`${origin}\u0000${username}`).digest('hex').slice(0, 8)
}

function seal(entryId, hash, plaintext) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', master, iv)
  cipher.setAAD(Buffer.from(`${entryId}|${hash}|v1`))
  const ct = Buffer.concat([cipher.update(plaintext), cipher.final()])
  return { iv: b64(iv), ct: b64(ct), tag: b64(cipher.getAuthTag()) }
}

function open(entry, plaintextLength) {
  const decipher = createDecipheriv('aes-256-gcm', master, unb64(entry.iv))
  decipher.setAAD(Buffer.from(`${entry.id}|${entry.originHash}|v1`))
  decipher.setAuthTag(unb64(entry.tag))
  const out = Buffer.concat([decipher.update(unb64(entry.ct)), decipher.final()])
  // Pad the stored payload to a fixed block so ciphertext length does not leak
  // the password length; the terminator tells us where the real JSON stops.
  const end = out.indexOf(0x00)
  const body = end >= 0 ? out.subarray(0, end) : out
  if (plaintextLength && out.length !== plaintextLength) { /* ignore */ }
  return JSON.parse(body.toString('utf8'))
}

// Display metadata is encrypted too: only this process can decrypt the origin
// for the settings list. Entries intentionally have no botId/roomId ownership;
// every bot shares the same vault, and botId is only the injection target.
function sealOrigin(entryId, hash, origin) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', master, iv)
  cipher.setAAD(Buffer.from(`${entryId}|${hash}|origin-v1`))
  const ct = Buffer.concat([cipher.update(pad(Buffer.from(String(origin), 'utf8'))), cipher.final()])
  return { originIv: b64(iv), originCt: b64(ct), originTag: b64(cipher.getAuthTag()) }
}

function openOrigin(entry) {
  if (!entry.originIv || !entry.originCt || !entry.originTag) return ''
  try {
    const decipher = createDecipheriv('aes-256-gcm', master, unb64(entry.originIv))
    decipher.setAAD(Buffer.from(`${entry.id}|${entry.originHash}|origin-v1`))
    decipher.setAuthTag(unb64(entry.originTag))
    const out = Buffer.concat([decipher.update(unb64(entry.originCt)), decipher.final()])
    const end = out.indexOf(0x00)
    return out.subarray(0, end >= 0 ? end : out.length).toString('utf8')
  } catch (_error) {
    return ''
  }
}

function pad(buf) {
  const block = 64
  const size = Math.max(block, Math.ceil((buf.length + 1) / block) * block)
  const out = Buffer.alloc(size, 0)
  buf.copy(out, 0)
  return out
}

// ------------------------------------------------------------------ audit

function audit(action, extra = {}) {
  state.audit.push({ ts: new Date().toISOString(), action, ...extra })
  if (state.audit.length > MAX_AUDIT) state.audit = state.audit.slice(-MAX_AUDIT)
}

// ------------------------------------------------------------------ inject

async function injectSecret(botId, secret, pressEnter = false, actor = 'bot') {
  const target = `${BOTSCREEN}/api/screens/${encodeURIComponent(botId)}/human_input`
  const headers = { 'content-type': 'application/json' }
  if (BOTSCREEN_ADMIN_TOKEN) headers['x-admin-token'] = BOTSCREEN_ADMIN_TOKEN
  let response
  try {
    response = await fetch(target, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        kind: 'secret_type',
        text: secret,
        press_enter: Boolean(pressEnter),
        actor: String(actor || 'bot'),
      }),
      signal: AbortSignal.timeout(30000),
    })
  } catch (error) {
    return { ok: false, error: 'botscreen_unreachable', detail: String(error && error.message) }
  }
  if (!response.ok) {
    const text = await response.text().catch(() => '')
    return { ok: false, error: 'inject_rejected', status: response.status, detail: text.slice(0, 200) }
  }
  return { ok: true }
}

// ------------------------------------------------------------------- http

function send(res, status, payload) {
  const body = Buffer.from(JSON.stringify(payload))
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': body.length,
    'cache-control': 'no-store',
  })
  res.end(body)
}

async function readBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BODY) throw new Error('body too large')
    chunks.push(chunk)
  }
  if (size === 0) return {}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

/** Create a card: fresh one-shot RSA key pair, plaintext metadata for the card UI. */
async function handleCard(body) {
  pruneCards()
  const origin = String(body.origin || '').trim()
  if (origin === '') return [400, { ok: false, error: 'origin_required' }]
  const { publicKey, privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 3072,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  })
  const cardId = `vc_${randomBytes(9).toString('hex')}`
  const expiresAt = Date.now() + CARD_TTL_MS
  cards.set(cardId, {
    origin,
    originKind: String(body.originKind || 'web'),
    title: String(body.title || origin).slice(0, 120),
    usernamePrefill: String(body.usernamePrefill || '').slice(0, 200),
    publicKey,
    privateKey,
    expiresAt,
    // Who asked for this card — used to auto-resume that Bot the moment the user submits it.
    botId: String(body.botId || '').slice(0, 80),
    roomId: String(body.roomId || '').slice(0, 80),
    // App-minted "edit this entry" card: the store lands on exactly this entry.
    targetEntryId: String(body.targetEntryId || '').slice(0, 80),
  })
  audit('card_create', { originHash: originHash(origin), cardId })
  await saveState()
  return [200, {
    ok: true,
    cardId,
    origin,
    originKind: String(body.originKind || 'web'),
    title: String(body.title || origin).slice(0, 120),
    usernamePrefill: String(body.usernamePrefill || '').slice(0, 200),
    publicKey: publicKey,
    expiresAt,
  }]
}

/** Card metadata for the App (public key only — never the private half). */
async function handleCardInfo(query) {
  pruneCards()
  const cardId = String(query.get('cardId') || '')
  const card = cards.get(cardId)
  if (!card) return [404, { ok: false, error: 'card_expired' }]
  return [200, {
    ok: true,
    cardId,
    origin: card.origin,
    originKind: card.originKind,
    title: card.title,
    usernamePrefill: card.usernamePrefill,
    publicKey: card.publicKey,
    expiresAt: card.expiresAt,
    targetEntryId: card.targetEntryId || '',
  }]
}

/** Store a secret delivered by the App. */
async function handleEntry(body) {
  pruneCards()
  const cardId = String(body.cardId || '')
  const card = cards.get(cardId)
  if (!card) return [404, { ok: false, error: 'card_expired' }]
  let key
  try {
    key = privateDecrypt({
      key: card.privateKey,
      padding: cryptoConstants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: 'sha256',
    }, unb64(body.wrappedKey))
  } catch (_error) {
    return [400, { ok: false, error: 'key_unwrap_failed' }]
  }
  let payload
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, unb64(body.iv))
    decipher.setAAD(Buffer.from(cardId))
    decipher.setAuthTag(unb64(body.tag))
    payload = JSON.parse(Buffer.concat([decipher.update(unb64(body.ct)), decipher.final()]).toString('utf8'))
  } catch (_error) {
    return [400, { ok: false, error: 'decrypt_failed' }]
  }
  const username = String(payload.username || '').slice(0, 200)
  const secret = String(payload.password || '')
  if (secret === '') return [400, { ok: false, error: 'password_required' }]

  cards.delete(cardId) // single use
  const hash = originHash(card.origin)
  // Default keeps the historical "one entry per origin" merge so existing Bot
  // flows are untouched. An App-minted card pinned to targetEntryId updates that
  // exact entry; body.mode === 'new' adds a second account under the same origin.
  const wantNew = String(body.mode || '') === 'new'
  const existing = wantNew
    ? null
    : (card.targetEntryId
        ? state.entries.find(item => item.id === card.targetEntryId)
        : state.entries.find(item => item.originHash === hash))
  if (existing) {
    // AAD contains the entry id: resealing an update under a fresh id would
    // make the existing record undecryptable. Keep the stable id instead.
    const sealed = seal(existing.id, hash, pad(Buffer.from(JSON.stringify({ username, password: secret }), 'utf8')))
    Object.assign(existing, sealOrigin(existing.id, hash, card.origin))
    existing.username = username
    existing.iv = sealed.iv
    existing.ct = sealed.ct
    existing.tag = sealed.tag
    existing.originKind = card.originKind
    existing.updatedAt = new Date().toISOString()
    delete existing.originHint
    audit('entry_update', { originHash: hash, entryId: existing.id })
    await saveState()
    return [200, { ok: true, entryId: existing.id, fingerprint: fingerprint(card.origin, username), username, card: { origin: card.origin, originKind: card.originKind, botId: card.botId || '', roomId: card.roomId || '' } }]
  }
  const entryId = `ve_${randomBytes(9).toString('hex')}`
  const sealed = seal(entryId, hash, pad(Buffer.from(JSON.stringify({ username, password: secret }), 'utf8')))
  state.entries.push({
    id: entryId,
    originKind: card.originKind,
    originHash: hash,
    ...sealOrigin(entryId, hash, card.origin),
    username,
    iv: sealed.iv,
    ct: sealed.ct,
    tag: sealed.tag,
    createdAt: new Date().toISOString(),
    lastUsedAt: '',
    useCount: 0,
  })
  audit('entry_create', { originHash: hash, entryId })
  await saveState()
  return [200, { ok: true, entryId, fingerprint: fingerprint(card.origin, username), username, card: { origin: card.origin, originKind: card.originKind, botId: card.botId || '', roomId: card.roomId || '' } }]
}

/** Type the stored secret into a window. The plaintext never leaves this process. */
async function handleFill(body) {
  const origin = String(body.origin || '').trim()
  if (origin === '') return [400, { ok: false, error: 'origin_required' }]
  const hash = originHash(origin)
  const wantedId = String(body.entryId || '')
  // A pinned entryId wins (the App fills a picked account); otherwise take the
  // most recently used entry under this origin — a site may hold several accounts.
  const entry = (wantedId ? state.entries.find(item => item.id === wantedId) : null)
    || state.entries
      .filter(item => item.originHash === hash)
      .sort((a, b) => String(b.lastUsedAt || b.createdAt || '').localeCompare(String(a.lastUsedAt || a.createdAt || '')))[0]
    || null
  if (!entry) return [404, { ok: false, error: 'no_entry' }]
  let payload
  try {
    payload = open(entry)
  } catch (_error) {
    audit('fill_decrypt_failed', { originHash: hash, entryId: entry.id })
    await saveState()
    return [500, { ok: false, error: 'decrypt_failed' }]
  }
  const actor = String(body.actor || 'bot')
  const result = await injectSecret(String(body.botId || ''), String(payload.password || ''), Boolean(body.pressEnter), actor)
  if (!result.ok) {
    audit('fill_failed', { originHash: hash, entryId: entry.id, botId: String(body.botId || ''), error: result.error })
    await saveState()
    return [502, result]
  }
  entry.lastUsedAt = new Date().toISOString()
  entry.useCount = (entry.useCount || 0) + 1
  audit('fill', { originHash: hash, entryId: entry.id, actor: String(body.actor || 'bot'), botId: String(body.botId || '') })
  await saveState()
  return [200, { ok: true, entryId: entry.id, fingerprint: fingerprint(origin, entry.username), scope: 'all_bots' }]
}

function handleStatus(query) {
  const origin = String(query.get('origin') || '').trim()
  if (origin === '') return [400, { ok: false, error: 'origin_required' }]
  const hash = originHash(origin)
  const entry = state.entries.find(item => item.originHash === hash)
  return [200, { ok: true, present: Boolean(entry), username: entry ? entry.username : '', scope: 'all_bots' }]
}

/**
 * Edit the display account (username) of an entry. Usernames are already
 * plaintext display metadata on /list, so this crosses the wire in the clear;
 * the stored password is untouched — no re-seal, no decrypt.
 */
async function handleUpdate(body) {
  const entryId = String(body.entryId || '').trim()
  const username = String(body.username || '').trim().slice(0, 200)
  if (entryId === '' || username === '') return [400, { ok: false, error: 'entry_id_and_username_required' }]
  const entry = state.entries.find(item => item.id === entryId)
  if (!entry) return [404, { ok: false, error: 'not_found' }]
  const origin = openOrigin(entry)
  entry.username = username
  entry.updatedAt = new Date().toISOString()
  audit('username_update', { originHash: entry.originHash, entryId: entry.id, actor: String(body.actor || 'app') })
  await saveState()
  return [200, {
    ok: true,
    entryId: entry.id,
    username,
    fingerprint: origin ? fingerprint(origin, username) : '',
    scope: 'all_bots',
  }]
}

/**
 * Per-entry usage trail from the in-process audit log. Only event names,
 * timestamps and opaque ids — never content. card_create rows predate the
 * entry id, so they are matched through the origin digest.
 */
function handleAudit(query) {
  const entryId = String(query.get('entryId') || '').trim()
  const entry = state.entries.find(item => item.id === entryId)
  if (!entry) return [404, { ok: false, error: 'not_found' }]
  const records = state.audit
    .filter(row => row.entryId === entry.id || (!row.entryId && row.originHash === entry.originHash))
    .slice(-200)
    .reverse()
    .map(row => ({
      ts: row.ts || '',
      action: row.action || '',
      actor: row.actor || '',
      botId: row.botId || '',
      error: row.error || '',
    }))
  return [200, { ok: true, entryId: entry.id, records }]
}

async function handleDelete(body) {
  const entryId = String(body.entryId || '')
  const before = state.entries.length
  state.entries = state.entries.filter(item => item.id !== entryId)
  if (state.entries.length === before) return [404, { ok: false, error: 'not_found' }]
  audit('entry_delete', { entryId })
  await saveState()
  return [200, { ok: true }]
}

function handleList() {
  return [200, {
    ok: true,
    scope: 'all_bots',
    entries: state.entries.map(item => ({
      entryId: item.id,
      origin: openOrigin(item),
      originAvailable: Boolean(item.originIv),
      username: item.username,
      originKind: item.originKind,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt || '',
      lastUsedAt: item.lastUsedAt,
      useCount: item.useCount || 0,
      // Deliberately no password, ciphertext, fingerprint or decrypt operation.
    })),
  }]
}

async function route(req, res) {
  const url = new URL(req.url || '/', 'http://vault')
  const path = url.pathname
  try {
    if (req.method === 'POST' && path === '/card') return send(res, ...(await handleCard(await readBody(req))))
    if (req.method === 'GET' && path === '/card') return send(res, ...(await handleCardInfo(url.searchParams)))
    if (req.method === 'POST' && path === '/entry') return send(res, ...(await handleEntry(await readBody(req))))
    if (req.method === 'POST' && path === '/fill') return send(res, ...(await handleFill(await readBody(req))))
    if (req.method === 'GET' && path === '/status') return send(res, ...handleStatus(url.searchParams))
    if (req.method === 'POST' && path === '/update') return send(res, ...(await handleUpdate(await readBody(req))))
    if (req.method === 'GET' && path === '/audit') return send(res, ...handleAudit(url.searchParams))
    if (req.method === 'POST' && path === '/delete') return send(res, ...(await handleDelete(await readBody(req))))
    if (req.method === 'GET' && path === '/list') return send(res, ...handleList())
    if (req.method === 'GET' && path === '/health') return send(res, 200, { ok: true, entries: state.entries.length, cards: cards.size })
    return send(res, 404, { ok: false, error: 'not_found' })
  } catch (error) {
    log('request failed:', path, String(error && error.message))
    return send(res, 500, { ok: false, error: 'internal' })
  }
}

async function main() {
  await loadMaster()
  await loadState()
  const isPipe = SOCK.startsWith('\\\\.\\pipe\\')
  if (!isPipe && existsSync(SOCK)) {
    try { await unlink(SOCK) } catch (_error) { /* ignore */ }
  }
  const server = createServer((req, res) => { void route(req, res) })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(SOCK, () => resolve())
  })
  if (!isPipe) {
    try { await chmod(SOCK, 0o600) } catch (error) { log('socket chmod failed:', String(error && error.message)) }
  }
  log(`listening on ${SOCK} entries=${state.entries.length}`)
  const shutdown = () => {
    server.close(async () => {
      if (!isPipe) {
        try { await unlink(SOCK) } catch (_error) { /* ignore */ }
      }
      process.exit(0)
    })
  }
  process.on('SIGTERM', shutdown)
  process.on('SIGINT', shutdown)
}

void main().catch(error => {
  log('fatal:', String(error && error.stack ? error.stack : error))
  process.exit(1)
})