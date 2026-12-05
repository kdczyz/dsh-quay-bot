/**
 * 自托管连接密码（public-bot / 手机端专用）。
 *
 * 目标：手机端只保存「隧道地址 + 用户设置的连接密码」，永不接触上游 launch token。
 * 网关重启后 launch token 变化由 relay 内部的 Upstream 自动续期，手机端无感。
 *
 * 存储：明文写入 0600 文件（CLI 设置时），另存 sha256 供校验；明文仅本机可读，
 * 用于生成「隧道地址 + 密码」扫码深链。对外交付的链接带密码，因此密码按一次性凭证对待。
 * 密码可通过配置文件 / 环境变量 / CLI `dsh-remote password set` 设置。
 */
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { readJson, safeEqual, writeJsonAtomic } from './util.mjs'

const PASSWORD_FILE = 'connect-password.json'
const DOMAIN = 'dsh-remote.connect-password.v1'

function digest(password) {
  return createHash('sha256').update(`${DOMAIN}\u0000${String(password)}`).digest('base64url')
}

export class ConnectPassword {
  constructor({ stateDir, configPassword = null, logger = null }) {
    this.stateDir = stateDir
    this.path = join(stateDir, PASSWORD_FILE)
    this.logger = logger
    this.configPassword = typeof configPassword === 'string' && configPassword ? configPassword : null
  }

  #load() {
    if (!existsSync(this.path)) return null
    const raw = readJson(this.path, null)
    return raw && typeof raw.hash === 'string' ? raw : null
  }

  /** 当前明文密码：配置/环境变量优先，其次 CLI 设置落到 0600 文件的值。 */
  plaintext() {
    if (this.configPassword) return this.configPassword
    const raw = this.#load()
    return raw && typeof raw.value === 'string' && raw.value ? raw.value : null
  }

  /** 当前有效密码的哈希：优先配置文件/环境变量，其次落盘文件（CLI 设置）。 */
  currentHash() {
    if (this.configPassword) return digest(this.configPassword)
    return this.#load()?.hash ?? null
  }

  enabled() {
    return Boolean(this.currentHash())
  }

  /** 校验手机提交的密码（恒定时间比较）。 */
  verify(password) {
    const expected = this.currentHash()
    if (!expected || typeof password !== 'string' || password.length === 0) return false
    return safeEqual(digest(password), expected)
  }

  /** CLI 设置密码：明文 + 哈希写入 0600 文件；返回是否设置成功。空密码表示清除。 */
  set(password) {
    if (typeof password !== 'string' || password.trim() === '') {
      try {
        writeJsonAtomic(this.path, {}, { mode: 0o600 })
        return true
      } catch {
        return false
      }
    }
    try {
      writeJsonAtomic(
        this.path,
        { value: password, hash: digest(password), updatedAt: new Date().toISOString() },
        { mode: 0o600 },
      )
      return true
    } catch {
      return false
    }
  }

  describe() {
    return {
      enabled: this.enabled(),
      source: this.configPassword ? 'config' : this.#load() ? 'file' : null,
      path: this.path,
    }
  }
}
