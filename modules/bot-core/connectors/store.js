import { chmod } from 'node:fs/promises'
import { join } from 'node:path'
import { readTextFile, writeTextFile } from '../../settings/store.js'
import { CONNECTOR_CATALOG, connectorById } from './catalog.js'

const emptyPublic = () => ({ version: 1, connections: {} })
const emptySecrets = () => ({ version: 1, secrets: {} })

const maskHint = (connectorId, config) => {
  if (!config || typeof config !== 'object') return ''
  if (connectorId === 'email') return String(config.username || config.from || '')
  if (connectorId === 'github') return 'token saved'
  if (connectorId === 'cloudflare') return config.accountId ? `account ${config.accountId}` : 'token saved'
  if (connectorId === 'slack') return 'bot token saved'
  return 'connected'
}

export class ConnectorStore {
  constructor(root) {
    this.root = root
    this.publicPath = join(root, 'connectors.json')
    this.secretPath = join(root, 'connectors.secrets.json')
  }

  async #readJson(path, fallback) {
    const raw = await readTextFile(path, '')
    if (!raw) return fallback
    try {
      const parsed = JSON.parse(raw)
      return parsed && typeof parsed === 'object' ? parsed : fallback
    } catch {
      return fallback
    }
  }

  async load() {
    const pub = await this.#readJson(this.publicPath, emptyPublic())
    const sec = await this.#readJson(this.secretPath, emptySecrets())
    return {
      connections: pub.connections && typeof pub.connections === 'object' ? pub.connections : {},
      secrets: sec.secrets && typeof sec.secrets === 'object' ? sec.secrets : {},
    }
  }

  async #write(state) {
    await writeTextFile(this.publicPath, `${JSON.stringify({ version: 1, connections: state.connections }, null, 2)}\n`)
    await writeTextFile(this.secretPath, `${JSON.stringify({ version: 1, secrets: state.secrets }, null, 2)}\n`)
    try { await chmod(this.secretPath, 0o600) } catch { /* best effort on platforms without chmod */ }
  }

  publicSummary(state) {
    const connections = []
    for (const spec of CONNECTOR_CATALOG) {
      const row = state.connections[spec.id]
      connections.push({
        id: spec.id,
        name: spec.name,
        nameZh: spec.nameZh,
        summary: spec.summary,
        summaryZh: spec.summaryZh,
        fields: spec.fields.map(field => ({
          key: field.key,
          label: field.label,
          labelZh: field.labelZh,
          placeholder: field.placeholder || '',
          secret: field.secret === true,
          optional: field.optional === true,
        })),
        actions: spec.actions,
        connected: Boolean(row && row.connected === true),
        accountHint: row?.accountHint || '',
        lastError: row?.lastError || '',
        updatedAt: row?.updatedAt || '',
      })
    }
    return { catalog: CONNECTOR_CATALOG.map(item => item.id), connections }
  }

  async saveConnection(connectorId, config, meta = {}) {
    const spec = connectorById(connectorId)
    if (!spec) throw new Error(`Unknown connector "${connectorId}".`)
    const state = await this.load()
    const cleaned = {}
    for (const field of spec.fields) {
      const value = typeof config?.[field.key] === 'string' ? config[field.key].trim() : ''
      if (!value && field.optional !== true && field.secret !== true) {
        throw new Error(`${field.label} is required.`)
      }
      if (!value && field.secret === true && !state.secrets[connectorId]?.[field.key]) {
        throw new Error(`${field.label} is required.`)
      }
      if (value) cleaned[field.key] = value
      else if (state.secrets[connectorId]?.[field.key]) cleaned[field.key] = state.secrets[connectorId][field.key]
    }
    if (connectorId === 'email') {
      if (!cleaned.imapPort) cleaned.imapPort = '993'
      if (!cleaned.smtpPort) cleaned.smtpPort = '465'
      if (!cleaned.from) cleaned.from = cleaned.username
    }
    state.secrets[connectorId] = cleaned
    state.connections[connectorId] = {
      connected: true,
      accountHint: meta.accountHint || maskHint(connectorId, cleaned),
      lastError: '',
      updatedAt: new Date().toISOString(),
    }
    await this.#write(state)
    return this.publicSummary(state)
  }

  async markError(connectorId, error) {
    const state = await this.load()
    const prev = state.connections[connectorId] || {}
    state.connections[connectorId] = {
      ...prev,
      connected: prev.connected === true,
      lastError: String(error || ''),
      updatedAt: new Date().toISOString(),
    }
    await this.#write(state)
  }

  async disconnect(connectorId) {
    const state = await this.load()
    delete state.secrets[connectorId]
    delete state.connections[connectorId]
    await this.#write(state)
    return this.publicSummary(state)
  }

  async secretOf(connectorId) {
    const state = await this.load()
    return state.secrets[connectorId] || null
  }
}
