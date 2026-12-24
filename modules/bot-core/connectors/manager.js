import { connectorById, isMutatingAction } from './catalog.js'
import { ConnectorStore } from './store.js'
import { runConnectorAction, verifyConnector } from './providers.js'

export class ConnectorManager {
  constructor({ store, logger, fetchImpl } = {}) {
    this.files = new ConnectorStore(store.root)
    this.logger = logger
    this.fetchImpl = fetchImpl || fetch
  }

  async publicSummary() {
    const state = await this.files.load()
    return this.files.publicSummary(state)
  }

  async connect(payload) {
    const connectorId = String(payload?.connectorId || payload?.id || '').trim()
    const spec = connectorById(connectorId)
    if (!spec) throw new Error(`Unknown connector "${connectorId}".`)
    const config = payload?.config && typeof payload.config === 'object' ? payload.config : payload
    const merged = { ...(await this.files.secretOf(connectorId) || {}) }
    for (const [key, value] of Object.entries(config || {})) {
      if (typeof value === 'string' && value.trim() !== '') merged[key] = value.trim()
    }
    try {
      const verified = await verifyConnector(connectorId, merged, this.fetchImpl)
      const accountHint = verified.login || verified.user || verified.account || verified.team || verified.status || ''
      return await this.files.saveConnection(connectorId, merged, { accountHint: String(accountHint || '') })
    } catch (error) {
      await this.files.markError(connectorId, error instanceof Error ? error.message : String(error))
      throw error
    }
  }

  async test(connectorId) {
    const id = String(connectorId || '').trim()
    const secret = await this.files.secretOf(id)
    if (!secret) throw new Error('This connector is not connected.')
    return verifyConnector(id, secret, this.fetchImpl)
  }

  async disconnect(connectorId) {
    return this.files.disconnect(String(connectorId || '').trim())
  }

  async listForBot() {
    const summary = await this.publicSummary()
    return {
      ok: true,
      connectors: summary.connections.map(item => ({
        id: item.id,
        name: item.nameZh || item.name,
        connected: item.connected,
        accountHint: item.accountHint,
        actions: item.actions,
      })),
    }
  }

  async call(payload, { caller, approvals } = {}) {
    const connectorId = String(payload?.connector || payload?.connectorId || '').trim()
    const action = String(payload?.action || '').trim()
    const spec = connectorById(connectorId)
    if (!spec) return { ok: false, error: `Unknown connector "${connectorId}".` }
    if (!spec.actions.includes(action)) return { ok: false, error: `Unknown action "${action}" for ${connectorId}.` }
    const secret = await this.files.secretOf(connectorId)
    if (!secret) return { ok: false, error: `${spec.name} is not connected. Ask the user to connect it in Settings → Connectors.` }

    if (isMutatingAction(connectorId, action)) {
      if (caller?.takeoverAllowed === false) {
        return {
          ok: false,
          code: 'confirmation_required_unattended',
          error: 'This mutating connector action cannot run unattended. Report that the user needs to confirm it.',
        }
      }
      if (caller?.bot?.approvalPolicy !== 'always' && approvals && caller?.bot) {
        const decision = await approvals.ask(caller.bot, {
          toolName: 'connector_call',
          reason: `${connectorId}.${action} will change an external account.`,
        }, { roomId: caller.roomId || '', sessionId: caller.sessionId })
        if (decision !== 'allowed-once' && decision !== 'allowed-session' && decision !== 'allowed') {
          return { ok: false, error: 'The user did not approve this connector action.', decision }
        }
      }
    }

    try {
      const result = await runConnectorAction(connectorId, action, payload?.params ?? payload, secret, this.fetchImpl)
      return result && typeof result === 'object' ? result : { ok: true, result }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  }
}
