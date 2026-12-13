/**
 * 自托管中继 · 账号与设备存储（零依赖）
 *
 * 单个 JSON 文件持久化：账号（email + scrypt 口令）、设备（hostId + 反向 Agent 密钥）、
 * 访问令牌（登录页换取，Bearer 使用，避免跨站 iframe 的第三方 Cookie 限制）。
 *
 * 文件权限 0600，写入走临时文件 + rename 原子替换。
 */
import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const SCRYPT_KEYLEN = 32
const TOKEN_TTL_MS = 30 * 24 * 3600 * 1000

export const HOST_ID_RE = /^[a-zA-Z0-9_-]{2,64}$/u

function nowIso() {
  return new Date().toISOString()
}

function hashPassword(password, salt = randomBytes(16).toString('hex')) {
  const derived = scryptSync(String(password), salt, SCRYPT_KEYLEN).toString('hex')
  return { salt, hash: derived }
}

function verifyPassword(password, record) {
  if (!record?.salt || !record?.hash) return false
  const derived = scryptSync(String(password), record.salt, SCRYPT_KEYLEN)
  const stored = Buffer.from(record.hash, 'hex')
  if (stored.length !== derived.length) return false
  return timingSafeEqual(derived, stored)
}

export function newHostId() {
  return `h${randomBytes(8).toString('hex')}`
}

export function newAgentSecret() {
  return randomBytes(24).toString('base64url')
}

export function normalizeEmail(raw) {
  return String(raw ?? '').trim().toLowerCase()
}

export class AccountStore {
  constructor({ dataDir, allowRegister = true, logger = console } = {}) {
    this.dataDir = dataDir
    this.file = join(dataDir, 'relay-accounts.json')
    this.allowRegister = allowRegister
    this.logger = logger
    this.data = { version: 1, accounts: {}, sessions: {} }
    this.#load()
  }

  #load() {
    try {
      if (!existsSync(this.file)) {
        mkdirSync(dirname(this.file), { recursive: true, mode: 0o700 })
        this.#flush()
        return
      }
      const raw = JSON.parse(readFileSync(this.file, 'utf8'))
      if (raw && typeof raw === 'object') {
        this.data = {
          version: 1,
          accounts: raw.accounts && typeof raw.accounts === 'object' ? raw.accounts : {},
          sessions: raw.sessions && typeof raw.sessions === 'object' ? raw.sessions : {},
        }
      }
      this.#pruneSessions()
    } catch (error) {
      this.logger.error?.(`[store] 读取账号文件失败：${String(error?.message ?? error)}`)
    }
  }

  #flush() {
    mkdirSync(dirname(this.file), { recursive: true, mode: 0o700 })
    const tmp = `${this.file}.${process.pid}.${Date.now()}.tmp`
    writeFileSync(tmp, `${JSON.stringify(this.data, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
    try { chmodSync(tmp, 0o600) } catch {}
    renameSync(tmp, this.file)
  }

  #pruneSessions() {
    const now = Date.now()
    let changed = false
    for (const [sid, session] of Object.entries(this.data.sessions)) {
      if (!session || Number(session.expiresAt || 0) <= now) {
        delete this.data.sessions[sid]
        changed = true
      }
    }
    if (changed) this.#flush()
  }

  #account(email) {
    return this.data.accounts[normalizeEmail(email)] || null
  }

  #publicAccount(account) {
    return {
      email: account.email,
      createdAt: account.createdAt,
      disabled: Boolean(account.disabled),
      devices: Object.values(account.devices || {}).map((device) => ({
        hostId: device.hostId,
        slug: device.slug,
        label: device.label || null,
        createdAt: device.createdAt,
        lastSeenAt: device.lastSeenAt || null,
        online: Boolean(device.online),
      })),
    }
  }

  #issueToken(account) {
    const token = randomBytes(32).toString('base64url')
    this.data.sessions[token] = {
      email: account.email,
      createdAt: Date.now(),
      expiresAt: Date.now() + TOKEN_TTL_MS,
    }
    return token
  }

  /** 注册账号并自动签发一台默认设备。返回 { token, account, device }。 */
  register({ email, password, label = null } = {}) {
    const cleanEmail = normalizeEmail(email)
    if (!cleanEmail || !cleanEmail.includes('@') || cleanEmail.length > 190) {
      throw Object.assign(new Error('邮箱格式不正确'), { status: 400 })
    }
    if (String(password ?? '').length < 8) {
      throw Object.assign(new Error('密码至少 8 位'), { status: 400 })
    }
    if (!this.allowRegister) {
      throw Object.assign(new Error('当前中继已关闭自助注册，请使用管理员签发的账号'), { status: 403 })
    }
    if (this.#account(cleanEmail)) {
      throw Object.assign(new Error('该邮箱已注册，请直接登录'), { status: 409 })
    }
    const pw = hashPassword(password)
    const account = {
      email: cleanEmail,
      salt: pw.salt,
      hash: pw.hash,
      createdAt: nowIso(),
      disabled: false,
      devices: {},
    }
    this.data.accounts[cleanEmail] = account
    const device = this.#createDevice(account, label)
    const token = this.#issueToken(account)
    this.#flush()
    return { token, account: this.#publicAccount(account), device }
  }

  login({ email, password } = {}) {
    const account = this.#account(email)
    if (!account || !verifyPassword(password, account)) {
      throw Object.assign(new Error('邮箱或密码不正确'), { status: 401 })
    }
    if (account.disabled) {
      throw Object.assign(new Error('该账号已被停用'), { status: 403 })
    }
    const token = this.#issueToken(account)
    const devices = Object.values(account.devices || {})
    if (devices.length === 0) this.#createDevice(account, null)
    this.#flush()
    return {
      token,
      account: this.#publicAccount(account),
      device: this.#publicDevice(account, Object.keys(account.devices)[0]),
    }
  }

  #publicDevice(account, hostId) {
    const device = account?.devices?.[hostId]
    if (!device) return null
    return {
      hostId: device.hostId,
      slug: device.slug,
      label: device.label || null,
      createdAt: device.createdAt,
      lastSeenAt: device.lastSeenAt || null,
      online: Boolean(device.online),
    }
  }

  #createDevice(account, label) {
    let hostId = newHostId()
    while (account.devices[hostId]) hostId = newHostId()
    const device = {
      hostId,
      slug: hostId,
      secret: newAgentSecret(),
      label: label ? String(label).slice(0, 64) : null,
      createdAt: nowIso(),
      lastSeenAt: null,
      disabled: false,
    }
    account.devices[hostId] = device
    return this.#publicDevice(account, hostId)
  }

  sessionFromToken(token) {
    const raw = String(token ?? '').trim()
    if (!raw) return null
    const session = this.data.sessions[raw]
    if (!session) return null
    if (Number(session.expiresAt || 0) <= Date.now()) {
      delete this.data.sessions[raw]
      this.#flush()
      return null
    }
    const account = this.#account(session.email)
    if (!account || account.disabled) return null
    return account
  }

  logout(token) {
    const raw = String(token ?? '').trim()
    if (raw && this.data.sessions[raw]) {
      delete this.data.sessions[raw]
      this.#flush()
    }
  }

  publicAccount(account) {
    return this.#publicAccount(account)
  }

  /** 新建设备（登录后可给多台机器各签一个 hostId）。 */
  createDevice(account, label = null) {
    const device = this.#createDevice(account, label)
    this.#flush()
    return device
  }

  /** 轮换设备密钥：旧 Agent 会被服务端立即踢下线。 */
  rotateDevice(account, hostId) {
    const device = account.devices?.[hostId]
    if (!device) throw Object.assign(new Error('设备不存在'), { status: 404 })
    device.secret = newAgentSecret()
    this.#flush()
    return { ...this.#publicDevice(account, hostId) }
  }

  removeDevice(account, hostId) {
    if (!account.devices?.[hostId]) throw Object.assign(new Error('设备不存在'), { status: 404 })
    delete account.devices[hostId]
    this.#flush()
    return { ok: true }
  }

  /** 设备完整凭据（含 secret）：只在登录/自助注册的响应里给出一次。 */
  deviceCredential(account, hostId) {
    const device = account.devices?.[hostId]
    if (!device) return null
    return {
      hostId: device.hostId,
      slug: device.slug,
      secret: device.secret,
      label: device.label || null,
    }
  }

  /** 反向 Agent 鉴权：hostId + secret → 账号与设备。 */
  authenticateAgent(hostId, secret) {
    const cleanId = String(hostId ?? '').trim()
    const cleanSecret = String(secret ?? '').trim()
    if (!HOST_ID_RE.test(cleanId) || cleanSecret.length < 16) return null
    for (const account of Object.values(this.data.accounts)) {
      const device = account.devices?.[cleanId]
      if (!device) continue
      if (account.disabled || device.disabled) return { error: 'account_disabled' }
      const a = Buffer.from(String(device.secret))
      const b = Buffer.from(cleanSecret)
      if (a.length !== b.length || !timingSafeEqual(a, b)) return { error: 'bad_secret' }
      device.lastSeenAt = nowIso()
      this.#flush()
      return { account, device }
    }
    return null
  }

  markOnline(hostId, online) {
    for (const account of Object.values(this.data.accounts)) {
      const device = account.devices?.[hostId]
      if (!device) continue
      device.online = Boolean(online)
      if (online) device.lastSeenAt = nowIso()
      return
    }
  }

  /** 公网入口解析：/<hostId>/... → 设备归属。 */
  lookupPublicHost(hostId) {
    const cleanId = String(hostId ?? '').trim()
    if (!HOST_ID_RE.test(cleanId)) return null
    for (const account of Object.values(this.data.accounts)) {
      const device = account.devices?.[cleanId]
      if (!device) continue
      if (account.disabled || device.disabled) return null
      return { account, device }
    }
    return null
  }

  accountCount() {
    return Object.keys(this.data.accounts).length
  }

  newSessionId() {
    return randomUUID()
  }
}
