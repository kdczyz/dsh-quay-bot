/**
 * The Host API the Bot page talks to.
 *
 * One authenticated, same-origin JSON surface behind `/botmode/api/`:
 *   GET  state          — roster, Sections, Rooms, Routines, Memory Hub and live status
 *   GET  models         — live DSH provider/model catalog
 *   GET  memory         — full Memory Hub status, installed plugins, catalog & health
 *   GET  system         — host system info (disk, memory, CPU, uptime) via BotScreen gateway
 *   GET  system/config  — read gateway & system info interface configuration
 *   PUT/POST system/config — update & sync gateway / system info interface configuration
 *   POST system/push    — push a system info snapshot through gateway to configured endpoint
 *   GET  system/stream  — SSE live system metrics stream via gateway
 *   GET  avatar         — read one Bot's avatar (`?botId=...`) or all Bot avatars map
 *   PUT/POST avatar     — update one Bot's avatar config (synced to BotScreen gateway)
 *   GET  avatar/catalog — built-in 19-avatar catalog & 12 clay palettes (Image-bot)
 *   GET  avatar/bundle.js — zero-dependency browser `<grok-bot>` engine bundle
 *   GET  artifacts      — list Agent reply artifacts & deliverables (with gateway download URLs)
 *   POST artifacts      — publish/upload an Agent reply artifact through BotScreen gateway
 *   GET  artifacts/download — download an Agent reply artifact via BotScreen gateway (`?id=...`)
 *   GET  artifacts/:id/download — REST alias for downloading an Agent reply artifact via gateway
 *   POST artifacts/bundle — download multiple Agent reply artifacts as a ZIP archive via gateway
 *   DELETE artifacts    — delete an Agent reply artifact (`?id=...` or `DELETE artifacts/:id`)
 *   GET  files          — serve one local file inside the shared Bot workspace (`?path=...&inline=0`)
 *   GET  home-files/list — browse a folder under the local user's home directory (`?path=...`)
 *   GET  home-files/download — download a file or a whole folder (ZIP) from the home directory through the gateway
 *   POST image          — upload one image attachment
 *   GET  transcript     — fold one Bot Session log into readable chat turns (`?botId=`/`?roomId=`)
 *   GET  live           — SSE: Bot Session snapshot plus durable events and streamed chunks
 *   POST command        — one typed mutation or action
 */
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { completeImageRef, isCompleteImageRef } from '../bot-core/runtime/image-ref.js'
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import {
  collectHomeFiles,
  isInlineSafe,
  listHomeDirectory,
  mimeForFilename,
  resolveHomeFile,
  resolveHomeRoot,
} from '../bot-core/runtime/home-files.js'
import { streamZip } from '../bot-core/runtime/zip-stream.js'
import {
  clampInt,
  defaultSettingsState,
  newId,
  normalizeDiskPaths,
  normalizeHomeFilesSettings,
  normalizeSystemSettings,
  readTextFile,
  writeTextFile,
} from '../settings/store.js'
import { personaPreview, seedInitialMemoryHub, syncBotFiles, syncTeamFiles } from '../bot-core/persona/persona.js'
import { CHIEF_BUILTIN, chiefDraft, chiefRefreshDraft, findChiefBot, findChiefByName } from '../bot-core/persona/chief.js'
import { auditBotPrompt, auditRoutinePrompt, botPromptSpec } from '../bot-core/persona/prompt-structure.js'
import { nextCronTime } from '../scheduler/cron.js'
import { normalizeRoutineSettings } from '../scheduler/model.js'
import { botModelCatalog, resolveBotSelection } from '../bot-core/persona/models.js'
import {
  avatarBundleScript,
  avatarCatalog,
  deterministicAvatar,
  hasExplicitAvatar,
  normalizeAvatar,
  normalizeHex,
  randomAvatar,
} from '../avatar/host.js'
import { xtermBundleScript } from '../terminal/host.js'
import {
  MAX_ARTIFACT_BYTES,
  buildContentDisposition,
  extractXmlArtifacts,
  inferArtifactMimeType,
  isInlineSafeMime,
  isValidArtifactId,
  makeDeliverableArtifactId,
  resolveSafeWorkspaceFile,
  sanitizeArtifactFilename,
  sniffLocalFileMime,
} from '../bot-core/runtime/artifacts.js'
import { collectLocalHostSystem } from '../virtual-screen/host/screen.js'
import {
  deleteBotSkillFile,
  discoverBotSkills,
  isNormalModeOnlyTool,
  readBotSkillRaw,
  saveBotSkillFile,
} from '../bot-core/persona/isolation.js'
import { normalizeNotificationsSettings } from '../settings/channels.js'
import { RemoteGateway } from '../remote/host.js'
import { readBotTranscript } from '../bot-core/runtime/transcript.js'
import {
  archiveChatContent,
  deleteChatArchive,
  deleteChatContent,
  listChatArchives,
} from '../bot-core/runtime/chat-sessions.js'
import { vault } from '../bot-core/security/vault-client.js'
import { attachLive, projectEntries, readSessionEvents } from '../bot-core/runtime/live.js'

const BOT_SCOPED_TOOL_NAMES = [
  'message_agent',
  'bot_team',
  'bot_manage',
  'room_manage',
  'scheduled_tasks',
  'claim_subtask',
  'room_task_progress',
  'room_finish_task',
  'memory_search',
  'memory_conversation_search',
  'memory_read_scene',
  'memory_save',
  'memory_tencentdb_memory_search',
  'memory_tencentdb_conversation_search',
  'memory_tencentdb_read_scene',
  'screen_screenshot',
  'screen_click',
  'screen_type',
  'screen_key',
  'screen_scroll',
  'screen_drag',
  'screen_open_app',
  'screen_windows',
  'screen_request_help',
  'request_action_confirmation',
  'system_info',
  'publish_artifact',
  'home_file_download',
  'connector_list',
  'connector_call',
  'skill',
]

const MAX_BODY_BYTES = 256 * 1024
const MAX_ARTIFACT_JSON_BYTES = 32 * 1024 * 1024
const MAX_IMAGE_BYTES = 12 * 1024 * 1024
const MAX_FILE_BYTES = 32 * 1024 * 1024
const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
const APPROVAL_POLICIES = ['ask', 'always', 'never']
const PERMISSION_PRESETS = ['read-only', 'workspace-write', 'danger-full-access']
const APPROVAL_FOR_PRESET = {
  'read-only': 'never',
  'workspace-write': 'ask',
  'danger-full-access': 'always',
}
const SANDBOX_FOR_APPROVAL = {
  never: 'read-only',
  ask: 'workspace-write',
  always: 'danger-full-access',
}
const PREFIX = '/botmode/api/'
const SYSTEM_INFO_ROUTES = new Set([
  'system',
  'system/info',
  'host',
  'host/info',
  'host/system',
  'sysinfo',
  'node/info',
])
const SYSTEM_STREAM_ROUTES = new Set(['system/stream', 'host/stream'])

const sendJson = (res, status, payload) => {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(payload))
}

const readRawBody = async (req, maxBytes) => {
  const declaredLength = Number(req.headers?.['content-length'] ?? 0)
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    req.destroy?.()
    return undefined
  }
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.byteLength
    if (size > maxBytes) {
      req.destroy?.()
      return undefined
    }
    chunks.push(chunk)
  }
  return Buffer.concat(chunks, size)
}

const readBody = async (req) => {
  const body = await readRawBody(req, MAX_BODY_BYTES)
  return body === undefined ? undefined : body.toString('utf8')
}

/** JSON 请求体；解析失败或非对象一律返回 null（调用方回 400 invalid body）。 */
const readJsonBody = async (req) => {
  const raw = await readBody(req)
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

const stringOr = (value, fallback = '') => (typeof value === 'string' ? value : fallback)

export class BotApi {
  #screenSnapshot = {
    available: false,
    gatewayUrl: 'http://127.0.0.1:6200',
    autoStartable: false,
    starting: false,
    error: '',
    backend: '',
    platformStatus: '',
    fixHint: '',
    canOneClickSetup: false,
    vmProvisioning: null,
    mirrors: [],
    byBot: {},
    host: null,
  }

  #systemSnapshot = null
  #skillsByBot = new Map()
  #connectorSnapshot = { catalog: [], connections: [] }

  constructor({ ctx, store, dispatcher, rooms, routines, approvals, memory, mcp, connectors, screen, hostScreen, terminals, notifications, webhooks, remote, logger }) {
    this.ctx = ctx
    this.store = store
    this.dispatcher = dispatcher
    this.rooms = rooms
    this.routines = routines
    this.approvals = approvals ?? { list: () => [], decide: async () => ({}) }
    this.memory = memory ?? null
    this.mcp = mcp ?? null
    this.connectors = connectors ?? null
    this.screen = screen ?? null
    this.hostScreen = hostScreen ?? null
    this.terminals = terminals ?? null
    this.notifications = notifications ?? null
    this.webhooks = webhooks ?? null
    const defaultBotRoot = resolve(join(homedir(), '.dsh', 'botmode'))
    const storeRoot = store?.root ? resolve(store.root) : defaultBotRoot
    const isCustomIsolatedHome = Boolean(store?.root && storeRoot !== defaultBotRoot)
    const remoteHome = process.env.DSH_REMOTE_HOME
      ? process.env.DSH_REMOTE_HOME
      : (isCustomIsolatedHome ? join(dirname(storeRoot), 'remote') : undefined)
    const backupPrefsPath = store?.root ? join(storeRoot, 'remote-preferences.json') : undefined
    this.remote = remote ?? new RemoteGateway({
      ...(remoteHome ? { home: remoteHome } : {}),
      ...(backupPrefsPath ? { backupPrefsPath } : {}),
      logger: logger ?? console,
      hostManaged: true,
    })
    this.logger = logger
  }

  #isManagedVmLocalScreen(screen = this.screen) {
    if (!screen) return false
    if (typeof screen.isManagedVmLocal === 'function') return Boolean(screen.isManagedVmLocal())
    return Boolean(typeof screen.isMacVmLocal === 'function' && screen.isMacVmLocal())
  }

  #buildManagedHostSystemSnapshot(diskPaths, {
    gatewayData = null,
    gatewayAvailable = false,
    gatewayUrl = '',
    gatewayError = '',
  } = {}) {
    const isWin = typeof this.screen?.isWinVmLocal === 'function' && this.screen.isWinVmLocal()
    const vmDiag = typeof this.screen?.managedVmDiagnostics === 'function'
      ? this.screen.managedVmDiagnostics()
      : (typeof this.screen?.macVmDiagnostics === 'function' ? this.screen.macVmDiagnostics() : null)
    const hostMetrics = collectLocalHostSystem(diskPaths, {
      degraded: false,
      source: isWin ? 'windows-host' : 'macos-host',
      cgroup: Boolean(gatewayData?.cgroup ?? true),
    })
    return {
      ...hostMetrics,
      gatewayAvailable: Boolean(gatewayAvailable),
      gatewayUrl: gatewayUrl || this.screen?.gatewayUrl || '',
      ...(gatewayError ? { gatewayError } : {}),
      backend: isWin ? 'win-wsl2-microvm' : 'macos-vz-microvm',
      vm: {
        ...(vmDiag || {}),
        ...(gatewayData && typeof gatewayData === 'object' ? { guest: gatewayData } : {}),
      },
    }
  }

  async #refreshScreenSnapshot() {
    if (!this.screen) return this.#screenSnapshot
    const data = await this.screen.listScreens()
    const byBot = {}
    for (const item of data.screens || []) {
      if (item && item.bot_id) byBot[item.bot_id] = item
    }
    const gwUrl = data.gatewayUrl || this.screen.gatewayUrl
    let host = data.host || null
    const hasRichHost = Boolean(host && host.cpu && host.memory && host.disk)
    if (this.#isManagedVmLocalScreen()) {
      // On macOS MicroVM / Windows WSL2 mode, the gateway runs inside a lightweight Linux VM whose
      // `/proc/meminfo` & rootfs reflect the VM sandbox rather than the user's real host machine.
      // Always report real macOS/Windows host CPU/RAM/Disk/Uptime while attaching VM telemetry under `vm`.
      const sysCfg = this.#currentSystemSettings()
      host = this.#buildManagedHostSystemSnapshot(sysCfg.diskPaths, {
        gatewayData: host,
        gatewayAvailable: data.available === true,
        gatewayUrl: gwUrl,
        gatewayError: typeof data.error === 'string' ? data.error : '',
      })
      this.#systemSnapshot = host
    } else if (hasRichHost) {
      this.#systemSnapshot = {
        available: true,
        source: 'gateway',
        gatewayUrl: gwUrl,
        ...host,
      }
    } else if (typeof this.screen.isLocalGateway === 'function' && this.screen.isLocalGateway()) {
      // Local gateway is offline, starting, or pinned on a legacy build without CPU/disk fields:
      // enrich with local Host metrics while preserving any gateway memory-gate fields.
      const sysCfg = this.#currentSystemSettings()
      const fallback = collectLocalHostSystem(sysCfg.diskPaths)
      host = {
        ...fallback,
        ...(host || {}),
        gatewayAvailable: data.available === true,
        gatewayUrl: gwUrl,
        gatewayError: typeof data.error === 'string' ? data.error : '',
        degraded: true,
        source: 'host-fallback',
      }
      this.#systemSnapshot = host
    }
    this.#screenSnapshot = {
      available: data.available === true,
      gatewayUrl: gwUrl,
      autoStartable: Boolean(data.autoStartable),
      starting: Boolean(data.starting),
      error: typeof data.error === 'string' ? data.error : '',
      backend: typeof data.backend === 'string' ? data.backend : (typeof this.screen?.managedVmBackend === 'function' ? this.screen.managedVmBackend() : ''),
      platformStatus: typeof data.platformStatus === 'string' ? data.platformStatus : '',
      fixHint: typeof data.fixHint === 'string' ? data.fixHint : '',
      canOneClickSetup: Boolean(data.canOneClickSetup),
      vmProvisioning: data.vmProvisioning && typeof data.vmProvisioning === 'object' ? data.vmProvisioning : null,
      mirrors: Array.isArray(data.mirrors) ? data.mirrors : [],
      host,
      byBot,
    }
    return this.#screenSnapshot
  }

  async handle(req, res, peer) {
    const url = new URL(req.url ?? '/', 'http://localhost')
    if (url.pathname.startsWith(PREFIX)) {
      const earlyRoute = url.pathname.slice(PREFIX.length)
      const webhookMatch = /^webhook\/([^/]+)$/.exec(earlyRoute)
      if (webhookMatch && req.method === 'POST') {
        if (!this.webhooks) {
          sendJson(res, 503, { ok: false, error: 'webhooks unavailable' })
          return
        }
        const raw = await readBody(req)
        if (raw === undefined) {
          sendJson(res, 413, { ok: false, error: 'body too large' })
          return
        }
        try {
          await this.store.load()
          const webhookId = decodeURIComponent(webhookMatch[1])
          const result = await this.webhooks.trigger(webhookId, {
            headers: req.headers ?? {},
            rawBody: raw,
          })
          sendJson(res, result.status || (result.ok ? 202 : 400), result)
        } catch (error) {
          sendJson(res, 500, { ok: false, error: error instanceof Error ? error.message : String(error) })
        }
        return
      }
    }

    // DSH 0.3+ WebServer admits routes by default and passes the admitted Peer.
    // Older DSH releases (and direct callers without a Peer) use the connection fence.
    if (peer === undefined) {
      const connection = this.ctx.get('connection')
      let rejection
      if (connection && typeof connection.requestRejection === 'function') {
        rejection = connection.requestRejection(req)
      } else if (connection && typeof connection.admit === 'function') {
        const admission = connection.admit(req)
        rejection = admission && typeof admission === 'object' ? admission.rejection : undefined
      } else {
        sendJson(res, 503, { ok: false, error: 'connection auth fence unavailable' })
        return
      }
      if (rejection !== undefined) {
        sendJson(res, rejection, { ok: false, error: rejection === 401 ? 'sign-in required' : 'request refused' })
        return
      }
    }
    void this.remote?.recordUpstreamHintFromRequest?.(req)
    if (!url.pathname.startsWith(PREFIX)) {
      sendJson(res, 404, { ok: false, error: 'not found' })
      return
    }
    const route = url.pathname.slice(PREFIX.length)
    try {
      // ---- Password vault (see vault/server.mjs). No route here returns a stored secret.
      if (route === 'vault/card' && req.method === 'GET') {
        const cardId = stringOr(url.searchParams.get('cardId'))
        if (cardId === '') { sendJson(res, 400, { ok: false, error: 'cardId required' }); return }
        const info = await vault.cardInfo(cardId)
        sendJson(res, info.ok ? 200 : (info.status || 502), info)
        return
      }
      if (route === 'vault/card' && req.method === 'POST') {
        // App-minted card: lets the user re-store (change password) or add a
        // second account for a site without waiting for a Bot to send a card.
        const body = await readJsonBody(req)
        if (!body || typeof body !== 'object') { sendJson(res, 400, { ok: false, error: 'invalid body' }); return }
        const origin = stringOr(body.origin)
        if (origin === '') { sendJson(res, 400, { ok: false, error: 'origin required' }); return }
        const card = await vault.createCard({
          origin,
          originKind: stringOr(body.originKind) || 'web',
          title: stringOr(body.title) || origin,
          usernamePrefill: stringOr(body.usernamePrefill),
          targetEntryId: stringOr(body.targetEntryId),
        })
        sendJson(res, card.ok ? 200 : (card.status || 502), card)
        return
      }
      if (route === 'vault/entry' && req.method === 'POST') {
        const body = await readJsonBody(req)
        if (!body || typeof body !== 'object') { sendJson(res, 400, { ok: false, error: 'invalid body' }); return }
        const stored = await vault.storeEntry(body)
        sendJson(res, stored.ok ? 200 : (stored.status || 502), stored)
        // The App just saved the secret: wake the Bot that asked for this card so it keeps
        // running on its own — the user must not have to send a "已填好" message.
        const card = stored && stored.card
        if (stored.ok && card && card.botId) {
          const origin = String(card.origin || '')
          const text = `[vault] 用户已把「${origin}」的账号密码存入密码箱（entryId=${stored.entryId}）。`
            + '请直接调用 vault_fill 填入当前窗口并继续原来的任务；不要再发卡片，也不用等用户再确认。'
          try {
            this.dispatcher.dispatch(card.botId, text, {
              source: card.roomId ? 'room' : 'chat',
              ...(card.roomId ? { roomId: card.roomId } : {}),
            })
          } catch (error) {
            console.error('[vault] resume dispatch failed:', error && error.message)
          }
        }
        return
      }
      if (route === 'vault/status' && req.method === 'GET') {
        const origin = stringOr(url.searchParams.get('origin'))
        if (origin === '') { sendJson(res, 400, { ok: false, error: 'origin required' }); return }
        const status = await vault.status(origin)
        sendJson(res, status.ok ? 200 : (status.status || 502), status)
        return
      }
      if (route === 'vault/fill' && req.method === 'POST') {
        // User-initiated paste from the App. The bot tool goes through vault-card.js instead.
        const body = await readJsonBody(req)
        if (!body || typeof body !== 'object') { sendJson(res, 400, { ok: false, error: 'invalid body' }); return }
        const origin = stringOr(body.origin)
        const botId = stringOr(body.botId)
        if (origin === '' || botId === '') { sendJson(res, 400, { ok: false, error: 'origin and botId required' }); return }
        // entryId pins the account when a site stores more than one.
        const entryId = stringOr(body.entryId)
        const filled = await vault.fill({
          origin,
          botId,
          actor: 'app',
          pressEnter: body.pressEnter !== false,
          ...(entryId ? { entryId } : {}),
        })
        sendJson(res, filled.ok ? 200 : (filled.status || 502), filled)
        return
      }
      if (route === 'vault/list' && req.method === 'GET') {
        const list = await vault.list()
        sendJson(res, list.ok ? 200 : (list.status || 502), list)
        return
      }
      if (route === 'vault/revoke' && req.method === 'POST') {
        const body = await readJsonBody(req)
        if (!body || typeof body !== 'object') { sendJson(res, 400, { ok: false, error: 'invalid body' }); return }
        const removed = await vault.remove(stringOr(body.entryId))
        sendJson(res, removed.ok ? 200 : (removed.status || 502), removed)
        return
      }
      if (route === 'vault/update' && req.method === 'POST') {
        // Edit the display account of an entry. Usernames are plaintext metadata
        // on /list already; the stored password is never read or rewritten here.
        const body = await readJsonBody(req)
        if (!body || typeof body !== 'object') { sendJson(res, 400, { ok: false, error: 'invalid body' }); return }
        const entryId = stringOr(body.entryId)
        const username = stringOr(body.username)
        if (entryId === '' || username === '') { sendJson(res, 400, { ok: false, error: 'entryId and username required' }); return }
        const updated = await vault.updateUsername({ entryId, username, actor: 'app' })
        sendJson(res, updated.ok ? 200 : (updated.status || 502), updated)
        return
      }
      if (route === 'vault/audit' && req.method === 'GET') {
        const entryId = stringOr(url.searchParams.get('entryId'))
        if (entryId === '') { sendJson(res, 400, { ok: false, error: 'entryId required' }); return }
        const history = await vault.audit(entryId)
        sendJson(res, history.ok ? 200 : (history.status || 502), history)
        return
      }
      if (route === 'state' && req.method === 'GET') {
        await this.store.load()
        if (this.mcp) await this.mcp.syncIfChanged().catch(() => undefined)
        if (this.memory) await this.memory.ensureReady().catch(() => undefined)
        await Promise.all([
          this.#refreshScreenSnapshot().catch(() => undefined),
          this.#refreshBotSkills().catch(() => undefined),
          this.#refreshConnectors().catch(() => undefined),
        ])
        await this.ensureDefaultChiefBot().catch(() => undefined)
        sendJson(res, 200, { ok: true, state: this.publicState() })
        return
      }
      if (route === 'remote' && req.method === 'GET') {
        try {
          await this.remote?.recordUpstreamHintFromRequest?.(req)
          sendJson(res, 200, await this.remote.status({ qr: url.searchParams.get('qr') !== '0' }))
        } catch (error) {
          sendJson(res, 500, { ok: false, error: error instanceof Error ? error.message : String(error) })
        }
        return
      }
      if (route === 'terminal/xterm.js' && req.method === 'GET') {
        const script = xtermBundleScript()
        res.statusCode = 200
        res.setHeader('content-type', 'application/javascript; charset=utf-8')
        res.setHeader('cache-control', 'public, max-age=300')
        res.end(script)
        return
      }
      if (route === 'terminal/status' && req.method === 'GET') {
        if (!this.terminals) { sendJson(res, 503, { ok: false, error: 'Terminal bridge unavailable' }); return }
        const botId = stringOr(url.searchParams.get('botId'))
        if (botId) { sendJson(res, 200, this.terminals.status(botId)); return }
        const bots = (this.store.state && this.store.state.bots) || []
        sendJson(res, 200, { ok: true, terminals: bots.map(b => ({ botId: b.id, ...this.terminals.status(b.id) })) })
        return
      }
      if (route === 'host-screen/state' && req.method === 'GET') {
        if (!this.hostScreen) {
          sendJson(res, 503, { ok: false, error: 'Host screen bridge unavailable' })
          return
        }
        sendJson(res, 200, this.hostScreen.getState())
        return
      }
      if (route === 'host-screen/config' && req.method === 'GET') {
        if (!this.hostScreen) {
          sendJson(res, 503, { ok: false, error: 'Host screen bridge unavailable' })
          return
        }
        sendJson(res, 200, { ok: true, config: this.hostScreen.getConfig() })
        return
      }
      if (route === 'host-screen/config' && (req.method === 'PUT' || req.method === 'POST')) {
        if (!this.hostScreen) {
          sendJson(res, 503, { ok: false, error: 'Host screen bridge unavailable' })
          return
        }
        const body = await readJsonBody(req)
        const state = await this.hostScreen.setConfig(body || {})
        sendJson(res, 200, { ...state, stateSnapshot: this.publicState() })
        return
      }
      if (route === 'host-screen/takeover' && req.method === 'POST') {
        if (!this.hostScreen) {
          sendJson(res, 503, { ok: false, error: 'Host screen bridge unavailable' })
          return
        }
        const body = await readJsonBody(req)
        const resLock = this.hostScreen.acquireTakeover({
          clientId: stringOr(body?.clientId),
          label: stringOr(body?.label) || 'viewer',
          force: body?.force === true,
        })
        sendJson(res, resLock.status || (resLock.ok ? 200 : 409), { ...resLock, state: this.hostScreen.getState() })
        return
      }
      if (route === 'host-screen/release' && req.method === 'POST') {
        if (!this.hostScreen) {
          sendJson(res, 503, { ok: false, error: 'Host screen bridge unavailable' })
          return
        }
        const body = await readJsonBody(req)
        const resLock = this.hostScreen.releaseTakeover({
          clientId: stringOr(body?.clientId),
          force: body?.force === true,
        })
        sendJson(res, resLock.status || (resLock.ok ? 200 : 409), { ...resLock, state: this.hostScreen.getState() })
        return
      }
      if (route === 'screen/status' && req.method === 'GET') {
        const botId = stringOr(url.searchParams.get('botId'))
        if (!this.screen) {
          sendJson(res, 503, { ok: false, error: 'Screen bridge unavailable' })
          return
        }
        if (botId) {
          const status = await this.screen.getStatus(botId)
          this.#screenSnapshot.byBot[botId] = status
          sendJson(res, 200, { ok: true, screen: status })
          return
        }
        const snap = await this.#refreshScreenSnapshot()
        sendJson(res, 200, { ok: true, ...snap })
        return
      }
      if (route === 'screen/preview' && req.method === 'GET') {
        const botId = stringOr(url.searchParams.get('botId'))
        if (!botId || !this.screen) {
          sendJson(res, 404, { ok: false, error: 'unknown bot or screen unavailable' })
          return
        }
        const cached = url.searchParams.get('cached') !== '0'
        const onlyCached = url.searchParams.get('onlyCached') === '1'
        const ifNoneMatch = stringOr(req.headers?.['if-none-match'])
        try {
          const shot = await this.screen.preview(botId, { cached, onlyCached, ifNoneMatch })
          res.setHeader('cache-control', 'no-store')
          if (shot.etag) res.setHeader('etag', shot.etag)
          if (shot.frozen) res.setHeader('x-screen-frozen', 'true')
          if (shot.width) res.setHeader('x-screen-width', String(shot.width))
          if (shot.height) res.setHeader('x-screen-height', String(shot.height))
          if (shot.notModified) {
            res.statusCode = 304
            res.end()
            return
          }
          res.statusCode = 200
          res.setHeader('content-type', shot.mimeType)
          res.end(shot.buffer)
        } catch (error) {
          sendJson(res, error?.status || 409, { ok: false, error: error instanceof Error ? error.message : String(error) })
        }
        return
      }
      if (route === 'screen/stream' && req.method === 'GET') {
        const botId = stringOr(url.searchParams.get('botId'))
        if (!botId || !this.screen) {
          sendJson(res, 404, { ok: false, error: 'unknown bot or screen unavailable' })
          return
        }
        const format = url.searchParams.get('fmt') === 'webp' ? 'webp' : 'jpeg'
        const binary = url.searchParams.get('bin') === '1'
        const ac = new AbortController()
        const onAbort = () => ac.abort()
        const onResClose = () => {
          if (!res.writableEnded) ac.abort()
        }
        req.on?.('aborted', onAbort)
        res.on?.('close', onResClose)
        try {
          const upstream = await this.screen.openTileStream(botId, { format, bin: binary, signal: ac.signal })
          res.statusCode = 200
          res.setHeader('content-type', binary ? 'application/octet-stream' : 'text/event-stream; charset=utf-8')
          res.setHeader('cache-control', 'no-cache, no-transform')
          res.setHeader('connection', 'keep-alive')
          res.setHeader('x-accel-buffering', 'no')
          res.socket?.setNoDelay?.(true)
          res.flushHeaders?.()
          for await (const chunk of upstream.body) {
            if (ac.signal.aborted || res.writableEnded) break
            const ok = res.write(Buffer.from(chunk))
            if (ok === false && typeof res.once === 'function' && !ac.signal.aborted && !res.writableEnded) {
              // 向下游传导反压：客户端读得慢时暂停拉取上游，让 botscreen 2 帧队列自动丢旧帧合脏块，不在 Node 内存里积压延迟
              await new Promise((resolve) => {
                const done = () => {
                  res.off?.('drain', done)
                  res.off?.('close', done)
                  ac.signal.removeEventListener('abort', done)
                  resolve()
                }
                res.once('drain', done)
                res.once('close', done)
                ac.signal.addEventListener('abort', done, { once: true })
              })
            }
          }
          if (!res.writableEnded) res.end()
        } catch (error) {
          if (!ac.signal.aborted && !res.headersSent) {
            sendJson(res, error?.status || 502, { ok: false, error: error instanceof Error ? error.message : String(error) })
          } else if (!res.writableEnded) {
            res.end()
          }
        } finally {
          req.off?.('aborted', onAbort)
          res.off?.('close', onResClose)
          ac.abort()
        }
        return
      }
      if (route === 'screen/input' && req.method === 'POST') {
        const ct = String(req.headers?.['content-type'] ?? '').split(';')[0].trim().toLowerCase()
        if (ct !== 'application/json') {
          sendJson(res, 415, { ok: false, error: 'content-type must be application/json' })
          return
        }
        const raw = await readBody(req)
        if (raw === undefined) {
          sendJson(res, 413, { ok: false, error: 'body too large' })
          return
        }
        let payload
        try {
          payload = JSON.parse(raw)
        } catch (_error) {
          sendJson(res, 400, { ok: false, error: 'invalid JSON' })
          return
        }
        const botId = stringOr(payload?.botId)
        if (!botId || !this.screen) {
          sendJson(res, 400, { ok: false, error: 'missing botId or screen unavailable' })
          return
        }
        const result = await this.screen.humanInput(botId, payload?.input || payload)
        sendJson(res, 200, { ok: true, result })
        return
      }
      if (route === 'screen/audit' && req.method === 'GET') {
        const botId = stringOr(url.searchParams.get('botId'))
        if (!botId || !this.screen) {
          sendJson(res, 400, { ok: false, error: 'missing botId' })
          return
        }
        const limit = Number(url.searchParams.get('limit') || 30)
        const data = await this.screen.audit(botId, limit)
        sendJson(res, 200, { ok: true, ...data })
        return
      }
      if (route === 'screen/files' && req.method === 'GET') {
        const botId = stringOr(url.searchParams.get('botId'))
        if (!botId || !this.screen) {
          sendJson(res, 400, { ok: false, error: 'missing botId' })
          return
        }
        const data = await this.screen.listFiles(botId)
        sendJson(res, 200, { ok: true, ...data })
        return
      }
      if (route === 'screen/mirrors' && req.method === 'GET') {
        if (!this.screen || typeof this.screen.probeMirrors !== 'function') {
          sendJson(res, 503, { ok: false, error: 'Virtual Screen bridge is unavailable in this Host.' })
          return
        }
        const refresh = url.searchParams.get('refresh') === '1'
        const cached = Array.isArray(this.#screenSnapshot.mirrors) ? this.#screenSnapshot.mirrors : []
        if (!refresh && cached.length > 0) {
          sendJson(res, 200, {
            ok: true,
            cached: true,
            backend: this.#screenSnapshot.backend || this.screen.managedVmBackend?.() || '',
            mirrors: cached,
            fastest: cached.find(m => m && m.reachable) || null,
          })
          return
        }
        const timeoutMs = clampInt(url.searchParams.get('timeoutMs'), 800, 10_000, 3500)
        const probed = await this.screen.probeMirrors({ timeoutMs })
        await this.#refreshScreenSnapshot().catch(() => undefined)
        sendJson(res, 200, probed)
        return
      }
      if (route === 'screen/files' && req.method === 'POST') {
        const botId = stringOr(url.searchParams.get('botId'))
        if (!botId || !this.screen) {
          sendJson(res, 400, { ok: false, error: 'missing botId' })
          return
        }
        const body = await readRawBody(req, 32 * 1024 * 1024)
        if (body === undefined) {
          sendJson(res, 413, { ok: false, error: 'file too large' })
          return
        }
        let name = 'upload.bin'
        try {
          const rawName = String(req.headers['x-file-name'] || url.searchParams.get('name') || '')
          if (rawName) name = decodeURIComponent(rawName)
        } catch (_e) { /* keep default */ }
        const data = await this.screen.uploadFile(botId, name, body, String(req.headers['content-type'] || 'application/octet-stream'))
        sendJson(res, 200, { ok: true, ...data })
        return
      }
      if (route === 'screen/file' && req.method === 'GET') {
        const botId = stringOr(url.searchParams.get('botId'))
        const name = stringOr(url.searchParams.get('name'))
        if (!botId || !name || !this.screen) {
          sendJson(res, 400, { ok: false, error: 'missing botId or name' })
          return
        }
        const file = await this.screen.downloadFile(botId, name)
        res.statusCode = 200
        res.setHeader('content-type', file.mimeType)
        res.setHeader('content-disposition', `attachment; filename="${encodeURIComponent(name)}"`)
        res.end(file.buffer)
        return
      }
      if (route === 'screen/file' && req.method === 'DELETE') {
        const botId = stringOr(url.searchParams.get('botId'))
        const name = stringOr(url.searchParams.get('name'))
        if (!botId || !name || !this.screen) {
          sendJson(res, 400, { ok: false, error: 'missing botId or name' })
          return
        }
        const data = await this.screen.deleteFile(botId, name)
        sendJson(res, 200, { ok: true, ...data })
        return
      }
      if (route === 'models' && req.method === 'GET') {
        const force = url.searchParams.get('force') === '1'
        const catalog = await botModelCatalog(this.ctx, { force })
        sendJson(res, 200, { ok: true, catalog })
        return
      }
      if (route === 'memory' && req.method === 'GET') {
        await this.store.load()
        const memory = this.memory ? await this.memory.status() : null
        sendJson(res, 200, { ok: true, memory })
        return
      }
      if (SYSTEM_INFO_ROUTES.has(route) && req.method === 'GET') {
        await this.store.load()
        const rawDisk = url.searchParams.get('diskPath') || url.searchParams.get('disk_path') || ''
        const diskPaths = rawDisk ? normalizeDiskPaths(rawDisk) : undefined
        const data = await this.getSystemInfo({ diskPaths })
        const sys = data.system || {}
        sendJson(res, 200, {
          ok: sys.available !== false,
          ...(sys.hostname !== undefined ? { hostname: sys.hostname } : {}),
          ...(sys.os !== undefined ? { os: sys.os } : {}),
          ...(sys.arch !== undefined ? { arch: sys.arch } : {}),
          ...(sys.kernel !== undefined ? { kernel: sys.kernel } : {}),
          ...(sys.platform !== undefined ? { platform: sys.platform } : {}),
          ...(sys.cgroup !== undefined ? { cgroup: sys.cgroup } : {}),
          ...(sys.source !== undefined ? { source: sys.source } : {}),
          ...(sys.degraded !== undefined ? { degraded: sys.degraded } : {}),
          ...(sys.available_mb !== undefined ? { available_mb: sys.available_mb } : {}),
          ...(sys.limit_mb !== undefined ? { limit_mb: sys.limit_mb } : {}),
          ...(sys.min_free_mb !== undefined ? { min_free_mb: sys.min_free_mb } : {}),
          ...(sys.blocker !== undefined ? { blocker: sys.blocker } : {}),
          ...(sys.cpu !== undefined ? { cpu: sys.cpu } : {}),
          ...(sys.memory !== undefined ? { memory: sys.memory } : {}),
          ...(sys.disk !== undefined ? { disk: sys.disk } : {}),
          ...(sys.uptime !== undefined ? { uptime: sys.uptime } : {}),
          ...data,
        })
        return
      }
      if (route === 'system/config' && req.method === 'GET') {
        await this.store.load()
        const data = await this.getSystemConfig()
        sendJson(res, 200, { ok: true, ...data })
        return
      }
      if (route === 'system/config' && (req.method === 'PUT' || req.method === 'POST')) {
        const ct = String(req.headers?.['content-type'] ?? '').split(';')[0].trim().toLowerCase()
        if (ct !== 'application/json') {
          sendJson(res, 415, { ok: false, error: 'content-type must be application/json' })
          return
        }
        const raw = await readBody(req)
        if (raw === undefined) {
          sendJson(res, 413, { ok: false, error: 'body too large' })
          return
        }
        let payload
        try {
          payload = JSON.parse(raw)
        } catch (_error) {
          sendJson(res, 400, { ok: false, error: 'invalid JSON' })
          return
        }
        await this.store.load()
        const data = await this.saveSystemConfig(payload)
        sendJson(res, 200, { ok: true, ...data, state: this.publicState() })
        return
      }
      if (route === 'system/push' && req.method === 'POST') {
        let payload = {}
        const raw = await readBody(req)
        if (raw === undefined) {
          sendJson(res, 413, { ok: false, error: 'body too large' })
          return
        }
        if (raw.trim() !== '') {
          try {
            payload = JSON.parse(raw)
          } catch (_error) {
            sendJson(res, 400, { ok: false, error: 'invalid JSON' })
            return
          }
        }
        await this.store.load()
        const data = await this.pushSystemInfo(payload)
        sendJson(res, 200, { ok: data?.ok !== false, result: data })
        return
      }
      if (SYSTEM_STREAM_ROUTES.has(route) && req.method === 'GET') {
        if (!this.screen) {
          sendJson(res, 503, { ok: false, error: 'Gateway bridge unavailable' })
          return
        }
        await this.store.load()
        const sysCfg = this.#currentSystemSettings()
        const rawInterval = url.searchParams.get('interval')
        const interval = rawInterval !== null && rawInterval !== ''
          ? Number(rawInterval)
          : sysCfg.refreshIntervalSec
        const stepMs = Math.max(500, Math.min(60_000, Math.round((Number.isFinite(interval) ? interval : 2) * 1000)))
        const rawDisk = url.searchParams.get('diskPath') || url.searchParams.get('disk_path') || ''
        const diskPaths = rawDisk ? normalizeDiskPaths(rawDisk) : sysCfg.diskPaths
        const ac = new AbortController()
        const onAbort = () => ac.abort()
        const onResClose = () => {
          if (!res.writableEnded) ac.abort()
        }
        req.on?.('aborted', onAbort)
        res.on?.('close', onResClose)
        try {
          if (this.#isManagedVmLocalScreen()) {
            res.statusCode = 200
            res.setHeader('content-type', 'text/event-stream; charset=utf-8')
            res.setHeader('cache-control', 'no-cache, no-transform')
            res.setHeader('connection', 'keep-alive')
            res.setHeader('x-accel-buffering', 'no')
            res.flushHeaders?.()
            const emitManagedHost = () => {
              const vmRunning = typeof this.screen.isManagedVmRunning === 'function'
                ? this.screen.isManagedVmRunning()
                : (typeof this.screen.isMacVmRunning === 'function' ? this.screen.isMacVmRunning() : false)
              const pkt = {
                type: 'system',
                ...this.#buildManagedHostSystemSnapshot(diskPaths, {
                  gatewayAvailable: vmRunning,
                  gatewayUrl: this.screen.gatewayUrl,
                }),
              }
              this.#systemSnapshot = pkt
              res.write(`data: ${JSON.stringify(pkt)}\n\n`)
            }
            emitManagedHost()
            if (typeof res.on === 'function') {
              await new Promise((resolveDone) => {
                const timer = setInterval(() => {
                  if (ac.signal.aborted || res.writableEnded) {
                    clearInterval(timer)
                    resolveDone()
                    return
                  }
                  emitManagedHost()
                }, stepMs)
                ac.signal.addEventListener('abort', () => {
                  clearInterval(timer)
                  resolveDone()
                }, { once: true })
              })
            }
            if (!res.writableEnded) res.end()
            return
          }
          const upstream = await this.screen.openSystemStream({ interval, diskPaths, signal: ac.signal })
          res.statusCode = 200
          res.setHeader('content-type', 'text/event-stream; charset=utf-8')
          res.setHeader('cache-control', 'no-cache, no-transform')
          res.setHeader('connection', 'keep-alive')
          res.setHeader('x-accel-buffering', 'no')
          res.flushHeaders?.()
          for await (const chunk of upstream.body) {
            if (ac.signal.aborted || res.writableEnded) break
            res.write(Buffer.from(chunk))
          }
          if (!res.writableEnded) res.end()
        } catch (error) {
          const canLocalFallback = !ac.signal.aborted
            && !res.headersSent
            && typeof this.screen.isLocalGateway === 'function'
            && this.screen.isLocalGateway()
          if (canLocalFallback) {
            const gwErr = error instanceof Error ? error.message : String(error)
            res.statusCode = 200
            res.setHeader('content-type', 'text/event-stream; charset=utf-8')
            res.setHeader('cache-control', 'no-cache, no-transform')
            res.setHeader('connection', 'keep-alive')
            res.setHeader('x-accel-buffering', 'no')
            res.flushHeaders?.()
            const emit = () => {
              const pkt = {
                type: 'system',
                ...collectLocalHostSystem(diskPaths),
                gatewayAvailable: false,
                gatewayUrl: this.screen.gatewayUrl,
                gatewayError: gwErr,
              }
              this.#systemSnapshot = pkt
              res.write(`data: ${JSON.stringify(pkt)}\n\n`)
            }
            emit()
            // Wait on abort/close when the stream is a real HTTP socket; mock test responses without `.on` finish after one frame.
            if (typeof res.on === 'function') {
              await new Promise((resolveDone) => {
                const timer = setInterval(() => {
                  if (ac.signal.aborted || res.writableEnded) {
                    clearInterval(timer)
                    resolveDone()
                    return
                  }
                  emit()
                }, stepMs)
                ac.signal.addEventListener('abort', () => {
                  clearInterval(timer)
                  resolveDone()
                }, { once: true })
              })
            }
            if (!res.writableEnded) res.end()
          } else if (!ac.signal.aborted && !res.headersSent) {
            sendJson(res, error?.status || 502, { ok: false, error: error instanceof Error ? error.message : String(error) })
          } else if (!res.writableEnded) {
            res.end()
          }
        } finally {
          req.off?.('aborted', onAbort)
          res.off?.('close', onResClose)
          ac.abort()
        }
        return
      }
      if (route === 'avatar/catalog' && req.method === 'GET') {
        sendJson(res, 200, { ok: true, catalog: avatarCatalog() })
        return
      }
      if (route === 'avatar/bundle.js' && req.method === 'GET') {
        const script = avatarBundleScript()
        res.statusCode = 200
        res.setHeader('content-type', 'application/javascript; charset=utf-8')
        res.setHeader('cache-control', 'public, max-age=300')
        res.end(script)
        return
      }
      if (route === 'avatar' && req.method === 'GET') {
        await this.store.load()
        const botId = stringOr(url.searchParams.get('botId')).trim()
        if (botId) {
          const bot = this.store.bot(botId)
          if (!bot) {
            sendJson(res, 404, { ok: false, error: 'Unknown Bot.' })
            return
          }
          sendJson(res, 200, {
            ok: true,
            botId: bot.id,
            name: bot.name,
            avatar: bot.avatar,
          })
          return
        }
        const avatars = {}
        for (const bot of this.store.state.bots) {
          avatars[bot.id] = bot.avatar
        }
        sendJson(res, 200, { ok: true, avatars })
        return
      }
      if (route === 'avatar' && (req.method === 'PUT' || req.method === 'POST')) {
        const ct = String(req.headers?.['content-type'] ?? '').split(';')[0].trim().toLowerCase()
        if (ct !== 'application/json') {
          sendJson(res, 415, { ok: false, error: 'content-type must be application/json' })
          return
        }
        const raw = await readBody(req)
        if (raw === undefined) {
          sendJson(res, 413, { ok: false, error: 'body too large' })
          return
        }
        let payload
        try {
          payload = JSON.parse(raw)
        } catch (_error) {
          sendJson(res, 400, { ok: false, error: 'invalid JSON' })
          return
        }
        await this.store.load()
        const botId = stringOr(payload?.botId || url.searchParams.get('botId')).trim()
        const avatarBody = payload?.avatar && typeof payload.avatar === 'object'
          ? payload.avatar
          : payload
        const result = payload?.random === true
          ? await this.randomizeBotAvatar({ botId })
          : await this.saveBotAvatar({ botId, avatar: avatarBody })
        sendJson(res, 200, { ok: true, ...result, state: this.publicState() })
        return
      }
      if (route === 'home-files/config' && req.method === 'GET') {
        await this.store.load()
        sendJson(res, 200, { ok: true, ...this.#currentHomeFilesSettings() })
        return
      }
      if (route === 'home-files/config' && (req.method === 'PUT' || req.method === 'POST')) {
        const ct = String(req.headers?.['content-type'] ?? '').split(';')[0].trim().toLowerCase()
        if (ct !== 'application/json') {
          sendJson(res, 415, { ok: false, error: 'content-type must be application/json' })
          return
        }
        const raw = await readBody(req)
        if (raw === undefined) { sendJson(res, 413, { ok: false, error: 'body too large' }); return }
        let payload
        try { payload = JSON.parse(raw) } catch (_error) { sendJson(res, 400, { ok: false, error: 'invalid JSON' }); return }
        await this.store.load()
        const next = await this.store.mutate((state) => {
          const current = normalizeHomeFilesSettings(state.settings?.homeFiles, defaultSettingsState().homeFiles)
          const patch = payload?.config && typeof payload.config === 'object' ? payload.config : payload
          const merged = {
            enabled: patch.enabled !== undefined ? patch.enabled !== false : current.enabled,
            allowRoot: patch.allowRoot !== undefined ? patch.allowRoot !== false : current.allowRoot,
            allowedPaths: patch.allowedPaths !== undefined ? patch.allowedPaths : current.allowedPaths,
          }
          state.settings = state.settings || defaultSettingsState()
          state.settings.homeFiles = normalizeHomeFilesSettings(merged, current)
          return state.settings.homeFiles
        })
        sendJson(res, 200, { ok: true, ...(next || this.#currentHomeFilesSettings()) })
        return
      }
      if (route === 'home-files/list' && (req.method === 'GET' || req.method === 'POST')) {
        await this.store.load()
        let rawPath = stringOr(url.searchParams.get('path')).trim()
        if (req.method === 'POST') {
          const body = await readJsonBody(req)
          if (body && typeof body === 'object') rawPath = stringOr(body.path || body.dir || body.folder).trim() || rawPath
        }
        const root = await resolveHomeRoot()
        const access = this.#homeFilesAccess(rawPath || '.')
        if (!access.allowed) {
          sendJson(res, 403, { ok: false, error: access.reason, access: { enabled: access.config.enabled, allowRoot: access.config.allowRoot, allowedPaths: access.config.allowedPaths } })
          return
        }
        const listing = await listHomeDirectory(rawPath || '.', root)
        if (!listing) {
          sendJson(res, 404, { ok: false, error: 'folder not found or outside the user home directory' })
          return
        }
        sendJson(res, 200, { ok: true, root: root, ...listing })
        return
      }
      if (route === 'home-files/download' && (req.method === 'GET' || req.method === 'POST' || req.method === 'HEAD')) {
        await this.store.load()
        let rawPath = stringOr(url.searchParams.get('path') || url.searchParams.get('file')).trim()
        let inlineWanted = url.searchParams.get('inline') === '1' || url.searchParams.get('inline') === 'true'
        let downloadName = stringOr(url.searchParams.get('filename')).trim()
        if (req.method === 'POST') {
          const body = await readJsonBody(req)
          if (body && typeof body === 'object') {
            rawPath = stringOr(body.path || body.file).trim() || rawPath
            if (body.inline !== undefined) inlineWanted = body.inline === true
            downloadName = stringOr(body.filename).trim() || downloadName
          }
        }
        if (!rawPath) {
          sendJson(res, 400, { ok: false, error: 'missing path' })
          return
        }
        const access = this.#homeFilesAccess(rawPath)
        if (!access.allowed) {
          sendJson(res, 403, { ok: false, error: access.reason, access: { enabled: access.config.enabled, allowRoot: access.config.allowRoot, allowedPaths: access.config.allowedPaths } })
          return
        }
        const root = await resolveHomeRoot()
        const ac = new AbortController()
        const onAbort = () => ac.abort()
        req.on?.('aborted', onAbort)
        res.on?.('close', onAbort)
        try {
          // File: stream it directly with the right MIME type.
          const file = await resolveHomeFile(rawPath, root)
          if (file) {
            const mimeType = downloadName ? mimeForFilename(downloadName) : file.mimeType
            const filename = downloadName || file.name
            const inline = inlineWanted && isInlineSafe(mimeType)
            res.statusCode = 200
            res.setHeader('content-type', mimeType)
            res.setHeader('content-length', String(file.size))
            res.setHeader('content-disposition', buildContentDisposition(filename, inline))
            res.setHeader('cache-control', 'private, max-age=30')
            res.setHeader('x-content-type-options', 'nosniff')
            res.setHeader('x-home-file-name', encodeURIComponent(filename))
            res.flushHeaders?.()
            if (req.method === 'HEAD') { res.end(); return }
            await new Promise((resolveDone, rejectDone) => {
              const stream = createReadStream(file.path)
              let settled = false
              const settle = (err) => {
                if (settled) return
                settled = true
                stream.off?.('error', onStreamError)
                stream.off?.('end', onStreamEnd)
                res.off?.('close', onResClose)
                if (err) rejectDone(err)
                else resolveDone()
              }
              const onStreamError = (err) => settle(err)
              const onStreamEnd = () => settle()
              const onResClose = () => settle()
              stream.on('error', onStreamError)
              stream.on('end', onStreamEnd)
              res.on('close', onResClose)
              const onAbort = () => stream.destroy()
              ac.signal.addEventListener('abort', onAbort, { once: true })
              stream.on('close', () => ac.signal.removeEventListener('abort', onAbort))
              stream.pipe(res, { end: false })
            })
            if (!res.writableEnded) res.end()
            return
          }

          // Directory: stream a ZIP archive of all files under it.
          const collection = await collectHomeFiles(rawPath, root)
          if (!collection) {
            sendJson(res, 404, { ok: false, error: 'file or folder not found or outside the user home directory' })
            return
          }
          const zipName = downloadName || `${collection.rootName}.zip`
          res.statusCode = 200
          res.setHeader('content-type', 'application/zip')
          res.setHeader('content-disposition', buildContentDisposition(zipName, false))
          res.setHeader('cache-control', 'no-store')
          res.setHeader('x-content-type-options', 'nosniff')
          res.setHeader('x-home-file-count', String(collection.files.length))
          res.setHeader('x-home-file-truncated', collection.truncated ? '1' : '0')
          res.setHeader('x-home-file-name', encodeURIComponent(zipName))
          res.flushHeaders?.()
          if (req.method === 'HEAD') { res.end(); return }
          const result = await streamZip(collection.files, (chunk) => {
            if (ac.signal.aborted || res.writableEnded) return Promise.resolve()
            return new Promise((resolveDone, rejectDone) => {
              const ok = res.write(chunk)
              if (ok) return resolveDone()
              const onDrain = () => { cleanup(); resolveDone() }
              const onClose = () => { cleanup(); resolveDone() }
              const cleanup = () => {
                res.off?.('drain', onDrain)
                res.off?.('close', onClose)
              }
              res.once('drain', onDrain)
              res.once('close', onClose)
            })
          }, { signal: ac.signal })
          if (!res.writableEnded) res.end()
          this.logger?.info?.(`botmode: home-files zip ${collection.files.length} entries, ${result.bytes} bytes`)
          return
        } catch (error) {
          if (!ac.signal.aborted && !res.headersSent) {
            sendJson(res, error?.status || 500, { ok: false, error: error instanceof Error ? error.message : String(error) })
          } else if (!res.writableEnded) {
            res.end()
          }
        } finally {
          req.off?.('aborted', onAbort)
          res.off?.('close', onAbort)
          ac.abort()
        }
        return
      }
      if (route === 'files' && (req.method === 'GET' || req.method === 'HEAD')) {
        await this.store.load()
        const rawPath = stringOr(url.searchParams.get('path') || url.searchParams.get('file')).trim()
        if (!rawPath) {
          sendJson(res, 400, { ok: false, error: 'missing path' })
          return
        }
        const botId = stringOr(url.searchParams.get('botId') || url.searchParams.get('bot_id')).trim()
        const roomId = stringOr(url.searchParams.get('roomId') || url.searchParams.get('room_id')).trim()
        const wantsInline = url.searchParams.get('inline') !== '0' && url.searchParams.get('download') !== '1'
        try {
          const roots = this.#allowedRootsForArtifact({ botId, roomId })
          const resolved = await resolveSafeWorkspaceFile(rawPath, roots)
          if (!resolved) {
            sendJson(res, 404, { ok: false, error: 'file not found or outside the shared workspace' })
            return
          }
          const buffer = await readFile(resolved.path)
          const filename = sanitizeArtifactFilename(resolved.path, rawPath, 'file')
          const mimeType = sniffLocalFileMime(buffer, resolved.path)
          const inline = wantsInline && isInlineSafeMime(mimeType)
          res.statusCode = 200
          res.setHeader('content-type', mimeType)
          res.setHeader('content-length', String(buffer.byteLength))
          res.setHeader('content-disposition', buildContentDisposition(filename, inline))
          res.setHeader('cache-control', 'private, max-age=30')
          res.setHeader('x-content-type-options', 'nosniff')
          res.setHeader('content-security-policy', "default-src 'none'; sandbox")
          res.end(req.method === 'HEAD' ? Buffer.alloc(0) : buffer)
        } catch (error) {
          if (!res.headersSent) {
            sendJson(res, error?.status || 500, { ok: false, error: error instanceof Error ? error.message : String(error) })
          } else if (!res.writableEnded) {
            res.end()
          }
        }
        return
      }
      if (route === 'artifacts' && req.method === 'GET') {
        await this.store.load()
        const botId = stringOr(url.searchParams.get('botId') || url.searchParams.get('bot_id')).trim()
        const roomId = stringOr(url.searchParams.get('roomId') || url.searchParams.get('room_id')).trim()
        const kind = stringOr(url.searchParams.get('kind')).trim()
        const rawLimit = url.searchParams.get('limit')
        const limit = rawLimit !== null && rawLimit.trim() !== '' ? clampInt(rawLimit, 1, 500, 100) : 100
        const data = await this.listArtifacts({ botId, roomId, kind, limit })
        sendJson(res, 200, { ok: true, ...data })
        return
      }
      if (route === 'artifacts' && req.method === 'POST') {
        await this.store.load()
        const ct = String(req.headers?.['content-type'] ?? '').split(';')[0].trim().toLowerCase()
        if (ct === 'application/json') {
          const rawBuf = await readRawBody(req, MAX_ARTIFACT_JSON_BYTES)
          if (rawBuf === undefined) {
            sendJson(res, 413, { ok: false, error: 'artifact payload too large' })
            return
          }
          let payload
          try {
            payload = JSON.parse(rawBuf.toString('utf8'))
          } catch (_error) {
            sendJson(res, 400, { ok: false, error: 'invalid JSON' })
            return
          }
          const result = await this.publishArtifact(payload)
          sendJson(res, 200, { ok: true, ...result })
          return
        }
        const rawBuf = await readRawBody(req, MAX_ARTIFACT_BYTES)
        if (rawBuf === undefined) {
          sendJson(res, 413, { ok: false, error: 'artifact file too large' })
          return
        }
        let filename = 'artifact.bin'
        try {
          const rawName = String(req.headers['x-file-name'] || url.searchParams.get('filename') || url.searchParams.get('name') || '')
          if (rawName) filename = decodeURIComponent(rawName)
        } catch (_error) { /* keep default */ }
        const result = await this.publishArtifact({
          botId: stringOr(url.searchParams.get('botId') || url.searchParams.get('bot_id')).trim(),
          artifactId: stringOr(url.searchParams.get('id') || url.searchParams.get('artifactId')).trim(),
          title: stringOr(url.searchParams.get('title')).trim() || filename,
          filename,
          kind: stringOr(url.searchParams.get('kind')).trim() || 'file',
          type: stringOr(url.searchParams.get('type')).trim() || 'file',
          mimeType: ct || 'application/octet-stream',
          roomId: stringOr(url.searchParams.get('roomId') || url.searchParams.get('room_id')).trim(),
          messageId: stringOr(url.searchParams.get('messageId') || url.searchParams.get('message_id')).trim(),
          buffer: rawBuf,
        })
        sendJson(res, 200, { ok: true, ...result })
        return
      }
      if (route === 'artifacts/bundle' && req.method === 'POST') {
        await this.store.load()
        const raw = await readBody(req)
        if (raw === undefined) {
          sendJson(res, 413, { ok: false, error: 'body too large' })
          return
        }
        let payload = {}
        if (raw.trim() !== '') {
          try {
            payload = JSON.parse(raw)
          } catch (_error) {
            sendJson(res, 400, { ok: false, error: 'invalid JSON' })
            return
          }
        }
        const ac = new AbortController()
        const onAbort = () => ac.abort()
        req.on?.('close', onAbort)
        res.on?.('close', onAbort)
        try {
          await this.#streamArtifactsBundle(payload, res, ac.signal)
        } catch (error) {
          if (!ac.signal.aborted && !res.headersSent) {
            sendJson(res, error?.status || 502, { ok: false, error: error instanceof Error ? error.message : String(error) })
          } else if (!res.writableEnded) {
            res.end()
          }
        } finally {
          ac.abort()
        }
        return
      }
      const dlMatch = /^artifacts\/([^/]+)\/download$/.exec(route)
      if ((route === 'artifacts/download' || dlMatch) && req.method === 'GET') {
        await this.store.load()
        const artifactId = dlMatch
          ? decodeURIComponent(dlMatch[1])
          : stringOr(url.searchParams.get('id') || url.searchParams.get('artifactId') || url.searchParams.get('artifact_id')).trim()
        if (!artifactId) {
          sendJson(res, 400, { ok: false, error: 'missing artifact id' })
          return
        }
        const botId = stringOr(url.searchParams.get('botId') || url.searchParams.get('bot_id')).trim()
        const inline = url.searchParams.get('inline') === '1' || url.searchParams.get('inline') === 'true'
        const filename = stringOr(url.searchParams.get('filename')).trim()
        const ac = new AbortController()
        const onAbort = () => ac.abort()
        req.on?.('close', onAbort)
        res.on?.('close', onAbort)
        try {
          await this.#streamArtifactDownload({ artifactId, botId, inline, filename }, res, ac.signal)
        } catch (error) {
          if (!ac.signal.aborted && !res.headersSent) {
            sendJson(res, error?.status || 404, { ok: false, error: error instanceof Error ? error.message : String(error) })
          } else if (!res.writableEnded) {
            res.end()
          }
        } finally {
          ac.abort()
        }
        return
      }
      const delArtMatch = /^artifacts\/([^/]+)$/.exec(route)
      if ((route === 'artifacts' || delArtMatch) && req.method === 'DELETE') {
        await this.store.load()
        const artifactId = delArtMatch
          ? decodeURIComponent(delArtMatch[1])
          : stringOr(url.searchParams.get('id') || url.searchParams.get('artifactId') || url.searchParams.get('artifact_id')).trim()
        if (!artifactId) {
          sendJson(res, 400, { ok: false, error: 'missing artifact id' })
          return
        }
        const botId = stringOr(url.searchParams.get('botId') || url.searchParams.get('bot_id')).trim()
        const result = await this.deleteArtifact({ artifactId, botId })
        sendJson(res, 200, { ok: true, ...result })
        return
      }
      if (route === 'transcript' && req.method === 'GET') {
        const botId = stringOr(url.searchParams.get('botId') || url.searchParams.get('bot_id')).trim()
        const roomId = stringOr(url.searchParams.get('roomId') || url.searchParams.get('room_id')).trim()
        const chatId = stringOr(url.searchParams.get('chatId') || url.searchParams.get('chat_id')).trim()
        const rawLimit = url.searchParams.get('limit')
        const limit = rawLimit !== null && rawLimit.trim() !== '' ? clampInt(rawLimit, 1, 500, 120) : 120
        const rawAfter = url.searchParams.get('after')
        const after = rawAfter !== null && /^-?\d+$/.test(rawAfter.trim()) ? Number(rawAfter.trim()) : -1
        await this.store.load()
        const { sessionId, cursor, turns } = await this.readTranscript({ botId, roomId, chatId, limit, after })
        sendJson(res, 200, { ok: true, sessionId, chatId, cursor, turns })
        return
      }
      if (route === 'chats' && req.method === 'GET') {
        const botId = stringOr(url.searchParams.get('botId') || url.searchParams.get('bot_id')).trim()
        await this.store.load()
        if (botId === '' || !this.store.bot(botId)) {
          sendJson(res, 404, { ok: false, error: 'unknown bot' })
          return
        }
        sendJson(res, 200, {
          ok: true,
          botId,
          chats: this.store.publicChats(botId),
          archives: await listChatArchives({ archiveRoot: this.store.archivesRoot, botId }),
        })
        return
      }
      if (route === 'events' && req.method === 'GET') {
        const botId = stringOr(url.searchParams.get('botId') || url.searchParams.get('bot_id')).trim()
        const roomId = stringOr(url.searchParams.get('roomId') || url.searchParams.get('room_id')).trim()
        const chatId = stringOr(url.searchParams.get('chatId') || url.searchParams.get('chat_id')).trim()
        const rawLimit = url.searchParams.get('limit')
        const limit = rawLimit !== null && rawLimit.trim() !== '' ? clampInt(rawLimit, 1, 5000, 1400) : 1400
        await this.store.load()
        const sessionId = this.sessionIdFor({ botId, roomId, chatId })
        if (sessionId === '') {
          sendJson(res, 200, { ok: true, sessionId: '', cursor: -1, entries: [] })
          return
        }
        const events = await readSessionEvents(this.ctx, sessionId)
        const entries = projectEntries(events, limit)
        const cursor = events.reduce((max, event) => (event && Number.isInteger(event.seq) && event.seq > max ? event.seq : max), -1)
        sendJson(res, 200, { ok: true, sessionId, cursor, entries })
        return
      }
      if (route === 'live' && req.method === 'GET') {
        const botId = stringOr(url.searchParams.get('botId') || url.searchParams.get('bot_id')).trim()
        const roomId = stringOr(url.searchParams.get('roomId') || url.searchParams.get('room_id')).trim()
        const chatId = stringOr(url.searchParams.get('chatId') || url.searchParams.get('chat_id')).trim()
        await this.store.load()
        res.writeHead(200, {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-store, no-transform',
          connection: 'keep-alive',
          'x-accel-buffering': 'no',
        })
        if (typeof res.flushHeaders === 'function') res.flushHeaders()
        let closed = false
        // One small frame immediately: a proxy that buffers the (large) transcript
        // still has to pass this through, so the page knows the stream is alive.
        try { res.write(`event: hello\ndata: ${JSON.stringify({ at: Date.now() })}\n\n`) } catch (_error) { closed = true }
        const write = (name, payload) => {
          if (closed) return
          try { res.write(`event: ${name}\ndata: ${JSON.stringify(payload)}\n\n`) } catch (_error) { closed = true }
        }
        let detach = () => {}
        let poll = null
        const finish = () => {
          if (closed) return
          closed = true
          if (poll !== null) clearInterval(poll)
          try { detach() } catch (_error) { /* listeners already gone */ }
          try { res.end() } catch (_error) { /* socket already closed */ }
        }
        const PENDING_CAP = 20000
        const pending = []
        let buffering = true
        const listen = (sessionId) => {
          detach()
          detach = attachLive(this.ctx, sessionId, {
            onEvent: (entry) => { if (closed) return; if (buffering) { if (pending.length < PENDING_CAP) pending.push(entry) } else write('durable', entry) },
            onFrame: (entry) => { if (closed) return; if (buffering) { if (pending.length < PENDING_CAP) pending.push(entry) } else write('frame', entry) },
          })
        }
        // Snapshot in bounded chunks: a single multi-hundred-KB frame is exactly
        // what makes a buffered proxy look like "history never loads".
        const sendSnapshot = async (sessionId) => {
          const events = await readSessionEvents(this.ctx, sessionId)
          const entries = projectEntries(events, 1400)
          const cursor = events.reduce((max, event) => (event && Number.isInteger(event.seq) && event.seq > max ? event.seq : max), -1)
          const CHUNK = 120
          const total = Math.max(1, Math.ceil(entries.length / CHUNK))
          write('snapshot-begin', { sessionId, cursor, count: entries.length })
          for (let index = 0; index < total; index += 1) {
            write('snapshot-chunk', { index, total, entries: entries.slice(index * CHUNK, (index + 1) * CHUNK) })
          }
          write('snapshot-end', { sessionId, cursor, count: entries.length })
          const flush = pending.splice(0, pending.length)
          for (const entry of flush) {
            const seq = entry && entry.event && Number.isInteger(entry.event.seq) ? entry.event.seq : -1
            if (seq >= 0 && seq <= cursor) continue
            write(entry.type === 'transient' ? 'frame' : 'durable', entry)
          }
          buffering = false
          return { cursor, entries }
        }
        const start = async () => {
          const sessionId = this.sessionIdFor({ botId, roomId, chatId })
          if (sessionId === '') {
            // No Session yet: hold the stream open and watch for the first turn
            // instead of answering a non-streaming error the page must guess at.
            write('snapshot-begin', { sessionId: '', cursor: -1, count: 0 })
            write('snapshot-end', { sessionId: '', cursor: -1, count: 0 })
            poll = setInterval(() => {
              if (closed) { clearInterval(poll); poll = null; return }
              const next = this.sessionIdFor({ botId, roomId, chatId })
              if (next === '') return
              clearInterval(poll)
              poll = null
              listen(next)
              void sendSnapshot(next).catch(() => { buffering = false })
            }, 2000)
            if (poll && typeof poll.unref === 'function') poll.unref()
            return
          }
          listen(sessionId)
          await sendSnapshot(sessionId)
        }
        void start().catch((error) => {
          write('feed-error', { error: error && error.message ? error.message : String(error) })
          buffering = false
        })
        const heartbeat = setInterval(() => {
          write('ping', { at: Date.now() })
          // A Bot Session may be created after this stream opened; keep watching
          // until the page goes away so the first snapshot is never missed.
        }, 15000)
        if (heartbeat && typeof heartbeat.unref === 'function') heartbeat.unref()
        const onClose = () => { clearInterval(heartbeat); finish() }
        req.on?.('close', onClose)
        res.on?.('close', onClose)
        return
      }
      if (route === 'image' && req.method === 'POST') {
        const mediaType = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase()
        if (!IMAGE_TYPES.has(mediaType)) {
          sendJson(res, 415, { ok: false, error: 'unsupported image type' })
          return
        }
        const body = await readRawBody(req, MAX_IMAGE_BYTES)
        if (body === undefined) {
          sendJson(res, 413, { ok: false, error: 'image too large' })
          return
        }
        const attachments = this.ctx.get('attachments')
        if (!attachments || typeof attachments.saveImages !== 'function') {
          throw new Error('Image attachments are unavailable in this Host.')
        }
        let name = ''
        try {
          const raw = String(req.headers['x-botmode-image-name'] ?? '')
          name = raw === '' ? '' : decodeURIComponent(raw)
        } catch (_error) {
          name = ''
        }
        const [attachment] = await attachments.saveImages([{
          data: body,
          mediaType,
          ...name === '' ? {} : { name },
        }])
        sendJson(res, 200, { ok: true, attachment })
        return
      }
      if (route === 'file' && req.method === 'POST') {
        const body = await readRawBody(req, MAX_FILE_BYTES)
        if (body === undefined) {
          sendJson(res, 413, { ok: false, error: 'file too large' })
          return
        }
        const attachments = this.ctx.get('attachments')
        if (!attachments || typeof attachments.saveFile !== 'function') {
          throw new Error('File attachments are unavailable in this Host.')
        }
        let name = ''
        try {
          const raw = String(req.headers['x-botmode-file-name'] ?? '')
          name = raw === '' ? '' : decodeURIComponent(raw)
        } catch (_error) {
          name = ''
        }
        const attachment = await attachments.saveFile({
          data: body,
          ...name === '' ? {} : { name },
        })
        sendJson(res, 200, { ok: true, attachment })
        return
      }
      if (route === 'command' && req.method === 'POST') {
        const ct = String(req.headers?.['content-type'] ?? '').split(';')[0].trim().toLowerCase()
        if (ct !== 'application/json') {
          sendJson(res, 415, { ok: false, error: 'content-type must be application/json' })
          return
        }
        const raw = await readBody(req)
        if (raw === undefined) {
          sendJson(res, 413, { ok: false, error: 'body too large' })
          return
        }
        let payload
        try {
          payload = JSON.parse(raw)
        } catch (_error) {
          sendJson(res, 400, { ok: false, error: 'invalid JSON' })
          return
        }
        if (String(payload?.type ?? '').startsWith('remote.')) {
          await this.remote?.recordUpstreamHintFromRequest?.(req)
        }
        const result = await this.command(payload)
        sendJson(res, 200, { ok: true, state: this.publicState(), result })
        return
      }
      sendJson(res, 404, { ok: false, error: 'not found' })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.logger?.warn?.(`botmode: API ${route} failed: ${message}`)
      sendJson(res, 400, { ok: false, error: message })
    }
  }

  /**
   * Fold the Bot's Session log into readable turns for the Bot page.
   * Rooms read the member Session of that Bot, a primary chat reads the Bot's own.
   */
  /** The Session a chat reads: a chat slot, the room's member Session, or the Bot's own. */
  sessionIdFor({ botId, roomId, chatId = '' }) {
    if (roomId !== '') {
      const room = this.store.room(roomId)
      return room?.memberSessions?.[botId] ?? ''
    }
    if (chatId !== '' && chatId !== 'primary') {
      return this.store.chatSessionId(botId, chatId)
    }
    return this.store.bot(botId)?.sessionId ?? ''
  }

  async readTranscript({ botId, roomId, chatId = '', limit, after }) {
    const sessionId = this.sessionIdFor({ botId, roomId, chatId })
    if (sessionId === '') return { sessionId: '', cursor: -1, turns: [] }
    const { cursor, turns } = await readBotTranscript(this.ctx, sessionId, { limit, after })
    return { sessionId, cursor, turns }
  }

  publicState() {
    const state = this.store.state
    const status = this.dispatcher.status()
    return {
      version: state.version,
      sections: state.sections.slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
      bots: state.bots.map((bot) => ({
        ...bot,
        sessionId: bot.sessionId,
        running: status.busy[bot.id]?.running === true,
        queued: status.busy[bot.id]?.queued ?? 0,
        queue: this.dispatcher.queueItems(bot.id),
        last: status.last[bot.id] ?? undefined,
        inRoom: this.dispatcher.inRoom(bot.id),
        roomSpeaking: this.dispatcher.roomSpeaking?.(bot.id) === true,
        activeRoomId: this.dispatcher.activeRoomId?.(bot.id) ?? '',
        discoveredSkills: this.#skillsByBot.get(bot.id) ?? [],
      })),
      rooms: state.rooms.map((room) => {
        const runtime = this.rooms.state(room.id)
        return {
          ...room,
          running: runtime.running,
          stopping: runtime.stopping,
          currentSpeakerId: runtime.currentSpeakerId || '',
          speakingBotIds: runtime.speakingBotIds || [],
          actors: runtime.actors || [],
          members: room.memberIds.map((id) => {
            const bot = this.store.bot(id)
            return bot
              ? { id: bot.id, name: bot.name, role: bot.role, color: bot.color, avatar: bot.avatar }
              : { id, name: id, role: '' }
          }),
        }
      }),
      routines: state.routines.map(routine => ({
        ...routine,
        botName: this.store.bot(routine.botId)?.name ?? '',
      })),
      routineNotices: (state.routineNotices ?? []).slice(-50),
      approvals: this.approvals ? this.approvals.list() : [],
      questions: this.approvals && typeof this.approvals.listQuestions === 'function'
        ? this.approvals.listQuestions()
        : [],
      screenHelps: this.approvals && typeof this.approvals.listScreenHelps === 'function'
        ? this.approvals.listScreenHelps()
        : [],
      screens: this.#screenSnapshot.byBot,
      screenGateway: {
        available: this.#screenSnapshot.available,
        gatewayUrl: this.#screenSnapshot.gatewayUrl,
        autoStartable: this.#screenSnapshot.autoStartable,
        starting: this.#screenSnapshot.starting,
        error: this.#screenSnapshot.error,
        backend: this.#screenSnapshot.backend,
        platformStatus: this.#screenSnapshot.platformStatus,
        fixHint: this.#screenSnapshot.fixHint,
        canOneClickSetup: this.#screenSnapshot.canOneClickSetup,
        vmProvisioning: this.#screenSnapshot.vmProvisioning,
        mirrors: this.#screenSnapshot.mirrors,
        host: this.#screenSnapshot.host,
      },
      system: this.#systemSnapshot || (this.#screenSnapshot.host?.cpu ? this.#screenSnapshot.host : null),
      hostScreen: this.hostScreen ? this.hostScreen.getState() : null,
      memory: this.memory ? this.memory.publicSummary() : null,
      mcp: this.mcp ? this.mcp.publicConfig() : null,
      connectors: this.#connectorSnapshot,
      webhooks: this.webhooks ? this.webhooks.list() : (state.webhooks ?? []),
      notificationLogs: this.notifications ? this.notifications.recentLogs(20) : [],
      settings: state.settings ?? defaultSettingsState(),
      usage: this.#usageSummary(state),
      artifacts: this.#artifactsSummary(state),
      tools: (() => {
        try {
          const tools = this.ctx.get('tools')
          const globalAllowed = tools
            ? (tools.definitions?.() ?? [])
              .map(tool => tool.name)
              .filter(toolName => !isNormalModeOnlyTool(toolName))
            : []
          return [...new Set([...globalAllowed, ...BOT_SCOPED_TOOL_NAMES])].sort()
        } catch (_error) {
          return [...BOT_SCOPED_TOOL_NAMES].sort()
        }
      })(),
      runtime: {
        root: this.store.root,
        botsRoot: this.store.botsRoot,
        skillsRoot: this.store.skillsRoot,
        mcpConfigPath: this.store.mcpConfigPath,
        pid: process.pid,
      },
    }
  }

  async #refreshBotSkills() {
    const bots = this.store.state?.bots ?? []
    const hostSkills = this.ctx?.get?.('skills') ?? null
    const next = new Map()
    await Promise.all(bots.map(async (bot) => {
      try {
        const list = await discoverBotSkills(this.store, bot, { hostSkills, includeDisabled: true })
        next.set(bot.id, list.map(sk => ({
          name: sk.name,
          description: sk.description,
          source: sk.source,
          tier: sk.tier || 'bot',
          path: sk.path,
          enabled: sk.enabled !== false,
          editable: sk.editable === true,
        })))
      } catch (_error) {
        next.set(bot.id, [])
      }
    }))
    this.#skillsByBot = next
  }

  #usageSummary(state) {
    let totalTokens = 0
    let totalRoomMessages = 0
    let todayTokens = 0
    const todayKey = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` })()
    const byRoom = []
    // 汇总每个 Bot 的每日 token 历史，供用量页按天堆叠面积图展示。
    const dailyMap = new Map() // day -> { day, [botId]: tokens }
    const botsMeta = []
    for (const bot of state.bots ?? []) {
      botsMeta.push({ id: bot.id, name: bot.name || bot.id, color: bot.color || '' })
      const usage = bot.tokenUsage
      if (usage && usage.day === todayKey) todayTokens += Number(usage.tokens) || 0
      const rows = Array.isArray(usage?.history) && usage.history.length
        ? usage.history
        : (usage && usage.day ? [{ day: usage.day, tokens: Number(usage.tokens) || 0 }] : [])
      for (const row of rows) {
        if (!row || typeof row.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(row.day)) continue
        let entry = dailyMap.get(row.day)
        if (!entry) { entry = { day: row.day }; dailyMap.set(row.day, entry) }
        entry[bot.id] = (entry[bot.id] || 0) + (Number(row.tokens) || 0)
      }
    }
    const byBotDaily = [...dailyMap.values()].sort((a, b) => a.day.localeCompare(b.day)).slice(-30)
    for (const room of state.rooms ?? []) {
      const tokens = Number(room.budget?.tokensUsed) || 0
      const messages = Number(room.budget?.messages) || (room.transcript?.length ?? 0)
      totalTokens += tokens
      totalRoomMessages += messages
      byRoom.push({
        roomId: room.id,
        name: room.name,
        status: room.status,
        tokensUsed: tokens,
        tokenLimit: Number(room.budget?.tokenLimit) || 0,
        messages: room.transcript?.length ?? 0,
        epoch: room.epoch ?? 0,
      })
    }
    return {
      totalTokens,
      todayTokens,
      totalRoomMessages,
      botCount: (state.bots ?? []).length,
      roomCount: (state.rooms ?? []).length,
      routineCount: (state.routines ?? []).length,
      byBotDaily,
      bots: botsMeta,
      byRoom,
    }
  }

  /** Gateway download URL for a path under the user home directory. */
  homeFileDownloadUrl(filePath = '', { inline = false, filename = '' } = {}) {
    const qs = new URLSearchParams()
    qs.set('path', String(filePath ?? ''))
    if (inline) qs.set('inline', '1')
    if (filename) qs.set('filename', filename)
    return `${PREFIX}home-files/download?${qs.toString()}`
  }

  #artifactDownloadUrls(artifactId, botId = '') {
    const gw = this.screen?.gatewayUrl || 'http://127.0.0.1:6200'
    const encId = encodeURIComponent(artifactId)
    const botQs = botId ? `&botId=${encodeURIComponent(botId)}` : ''
    return {
      downloadUrl: `${PREFIX}artifacts/download?id=${encId}${botQs}`,
      restDownloadUrl: `${PREFIX}artifacts/${encId}/download${botId ? `?botId=${encodeURIComponent(botId)}` : ''}`,
      gatewayDownloadUrl: `${gw}/api/artifacts/${encId}/download`,
      gatewayBotDownloadUrl: botId ? `${gw}/api/screens/${encodeURIComponent(botId)}/artifacts/${encId}/download` : '',
    }
  }

  #artifactEndpoints() {
    const gw = this.screen?.gatewayUrl || 'http://127.0.0.1:6200'
    return {
      hostList: `${PREFIX}artifacts`,
      hostPublish: `${PREFIX}artifacts`,
      hostDownload: `${PREFIX}artifacts/download`,
      hostRestDownload: `${PREFIX}artifacts/{id}/download`,
      hostBundle: `${PREFIX}artifacts/bundle`,
      hostDelete: `${PREFIX}artifacts/{id}`,
      gatewayList: `${gw}/api/artifacts`,
      gatewayMeta: `${gw}/api/artifacts/{artifact_id}`,
      gatewayDownload: `${gw}/api/artifacts/{artifact_id}/download`,
      gatewayBundle: `${gw}/api/artifacts/bundle`,
      gatewayDelete: `${gw}/api/artifacts/{artifact_id}`,
      gatewayBotList: `${gw}/api/screens/{bot_id}/artifacts`,
      gatewayBotPublish: `${gw}/api/screens/{bot_id}/artifacts`,
      gatewayBotDownload: `${gw}/api/screens/{bot_id}/artifacts/{artifact_id}/download`,
      gatewayAgentPublish: `${gw}/api/agent/{bot_id}/artifacts`,
      gatewayAgentList: `${gw}/api/agent/{bot_id}/artifacts`,
      gatewayAgentDownload: `${gw}/api/agent/{bot_id}/artifacts/{artifact_id}/download`,
    }
  }

  #artifactsSummary(state) {
    const byId = new Map()
    const upsert = (entry) => {
      if (!entry || !entry.id) return
      const existing = byId.get(entry.id)
      const urls = this.#artifactDownloadUrls(entry.id, entry.botId || existing?.botId || '')
      byId.set(entry.id, {
        ...(existing || {}),
        ...entry,
        artifactId: entry.id,
        ...urls,
      })
    }

    for (const room of state.rooms ?? []) {
      if (room.completion && Array.isArray(room.completion.deliverables)) {
        for (const filePath of room.completion.deliverables) {
          const aid = makeDeliverableArtifactId(room.id, filePath)
          const filename = sanitizeArtifactFilename(filePath, filePath, 'file')
          upsert({
            id: aid,
            kind: 'deliverable',
            title: filePath,
            type: 'file',
            filename,
            mimeType: inferArtifactMimeType(filename, 'file'),
            sourcePath: filePath,
            roomId: room.id,
            roomName: room.name,
            botId: room.completion.finishedBy || '',
            botName: room.completion.finishedByName || '',
            at: room.completion.at || room.updatedAt || '',
          })
        }
      }
      for (const msg of (room.transcript ?? []).slice(-100)) {
        if (typeof msg.text !== 'string' || !msg.text.includes('<artifact')) continue
        const extracted = extractXmlArtifacts(msg.text, {
          botId: msg.from || '',
          botName: msg.name || '',
          roomId: room.id,
          roomName: room.name,
          messageId: msg.id || '',
          at: msg.at || '',
        })
        for (const item of extracted) {
          const { content: _omitContent, ...metaOnly } = item
          upsert(metaOnly)
        }
      }
    }

    for (const item of state.artifacts ?? []) {
      if (item && item.id) {
        const filename = sanitizeArtifactFilename(item.filename, item.title, item.type)
        upsert({
          ...item,
          filename,
          mimeType: item.mimeType || inferArtifactMimeType(filename, item.type),
        })
      }
    }

    return [...byId.values()]
      .sort((a, b) => Date.parse(b.at || 0) - Date.parse(a.at || 0))
      .slice(0, 80)
  }

  async command(payload) {
    await this.store.load()
    const type = stringOr(payload?.type)
    switch (type) {
      case 'bot.save': return this.saveBot(payload)
      case 'prompt.audit': return this.auditPrompt(payload)
      case 'prompt.preview': return this.previewPrompt(payload)
      case 'bot.model.set': return this.saveBot({
        botId: payload?.botId,
        draft: {
          ...(payload?.draft && typeof payload.draft === 'object' ? payload.draft : {}),
          model: payload?.model ?? payload?.draft?.model ?? {
            provider: payload?.provider,
            model: payload?.modelId ?? payload?.modelName,
            reasoningEffort: payload?.reasoningEffort,
          },
        },
      })
      case 'bot.permission.set': return this.saveBot({
        botId: payload?.botId,
        draft: {
          ...(payload?.draft && typeof payload.draft === 'object' ? payload.draft : {}),
          ...(payload?.permissionPreset !== undefined ? { permissionPreset: payload.permissionPreset } : {}),
          ...(payload?.approvalPolicy !== undefined ? { approvalPolicy: payload.approvalPolicy } : {}),
        },
      })
      case 'bot.delete': return this.deleteBot(payload)
      case 'bot.avatar.save': return this.saveBotAvatar(payload)
      case 'bot.avatar.randomize': return this.randomizeBotAvatar(payload)
      case 'bot.dispatch': return this.dispatchBot(payload)
      case 'bot.stop': return this.stopBot(payload)
      case 'chat.create': return this.createChat(payload)
      case 'chat.rename': return this.renameChat(payload)
      case 'chat.archive': return this.archiveChat(payload)
      case 'chat.delete': return this.deleteChat(payload)
      case 'chat.archive.delete': return this.removeChatArchive(payload)
      case 'section.save': return this.saveSection(payload)
      case 'section.delete': return this.deleteSection(payload)
      case 'room.save': return this.rooms.save(stringOr(payload.roomId), {
        name: payload?.draft?.name,
        memberIds: payload?.draft?.memberIds,
        mode: payload?.draft?.mode,
        leadBotId: payload?.draft?.leadBotId,
        color: payload?.draft?.color,
        purpose: payload?.draft?.purpose,
        notes: payload?.draft?.notes,
        workDir: payload?.draft?.workDir,
        maxRounds: payload?.draft?.maxRounds,
        maxMessages: payload?.draft?.maxMessages,
        tokenLimit: payload?.draft?.tokenLimit,
        idleRoundLimit: payload?.draft?.idleRoundLimit,
        pinned: payload?.draft?.pinned,
        hidden: payload?.draft?.hidden,
        unread: payload?.draft?.unread,
      })
      case 'room.delete': return this.rooms.remove(stringOr(payload.roomId))
      case 'room.send': return this.rooms.send(stringOr(payload.roomId), stringOr(payload.text), {
        source: stringOr(payload.source || payload.origin, 'room'),
      })
      case 'room.control': return this.rooms.control(stringOr(payload.roomId), stringOr(payload.action), {
        botId: stringOr(payload.botId),
      })
      case 'routine.save': return this.routines.save(stringOr(payload.routineId), {
        botId: stringOr(payload.botId),
        name: payload?.name,
        cron: payload?.cron,
        schedule: payload?.schedule,
        tz: payload?.tz,
        prompt: payload?.prompt,
        contract: payload?.contract,
        vars: payload?.vars,
        enabled: payload?.enabled,
        policy: payload?.policy,
      })
      case 'routine.delete': return this.routines.remove(stringOr(payload.routineId))
      case 'routine.toggle': return this.routines.setEnabled(stringOr(payload.routineId), payload?.enabled === true)
      case 'routine.run': return this.routines.runNow(stringOr(payload.routineId))
      case 'routine.renew': return this.routines.renew(stringOr(payload.routineId), payload?.days)
      case 'routine.history': return this.routines.history(stringOr(payload.routineId), payload?.limit)
      case 'routine.audit': return this.auditRoutine(payload)
      case 'routine.preview': return this.routines.previewSchedule(payload?.schedule ?? payload?.cron, payload?.tz)
      case 'routine.notices.read': return this.routines.markNoticesRead(payload?.ids)
      case 'routine.notices.clear': return this.routines.clearNotices()
      case 'approval.decide': return this.approvals.decide(stringOr(payload.approvalId), stringOr(payload.decision))
      case 'question.decide': return this.approvals.decideQuestion(stringOr(payload.questionId), payload.answers)
      case 'remote.status': return this.remote.status({ qr: payload?.qr !== false })
      case 'remote.probeLatency': return this.remote.probeLatency({ timeoutMs: payload?.timeoutMs })
      case 'remote.setEnabled': return this.remote.setEnabled({
        enabled: Boolean(payload?.enabled),
        source: stringOr(payload?.source) || undefined,
      })
      case 'remote.setMode': return this.remote.setMode({
        mode: stringOr(payload?.mode),
        source: stringOr(payload?.source) || undefined,
      })
      case 'remote.setChannel': return this.remote.setGatewayChannel({
        channel: stringOr(payload?.channel),
      })
      case 'remote.hubLogin': return this.remote.hubLogin({
        email: stringOr(payload?.email),
        hostId: stringOr(payload?.hostId),
        slug: stringOr(payload?.slug),
        secret: stringOr(payload?.secret || payload?.agentSecret),
        accountTicketSecret: stringOr(payload?.accountTicketSecret) || undefined,
        password: stringOr(payload?.password),
        gatewayUrl: stringOr(payload?.gatewayUrl) || undefined,
        publicUrl: stringOr(payload?.publicUrl) || undefined,
      })
      case 'remote.hubAuthenticate': return this.remote.hubAuthenticate({
        email: stringOr(payload?.email),
        password: stringOr(payload?.password),
        gatewayUrl: stringOr(payload?.gatewayUrl) || undefined,
      })
      case 'remote.hubSendCode': return this.remote.hubSendCode({
        email: stringOr(payload?.email),
        purpose: stringOr(payload?.purpose) || 'register',
        gatewayUrl: stringOr(payload?.gatewayUrl) || undefined,
      })
      case 'remote.hubRegister': return this.remote.hubRegister({
        email: stringOr(payload?.email),
        code: stringOr(payload?.code),
        password: stringOr(payload?.password),
        confirmPassword: stringOr(payload?.confirmPassword),
        gatewayUrl: stringOr(payload?.gatewayUrl) || undefined,
      })
      case 'remote.hubResetPassword': return this.remote.hubResetPassword({
        email: stringOr(payload?.email),
        code: stringOr(payload?.code),
        password: stringOr(payload?.password),
        confirmPassword: stringOr(payload?.confirmPassword),
        gatewayUrl: stringOr(payload?.gatewayUrl) || undefined,
      })
      case 'remote.hubGithubStart': return this.remote.hubGithubStart({
        gatewayUrl: stringOr(payload?.gatewayUrl) || undefined,
        openBrowser: payload?.openBrowser !== false,
      })
      case 'remote.hubGithubPoll': return this.remote.hubGithubPoll({
        flowId: stringOr(payload?.flowId),
      })
      case 'remote.hubGithubCancel': return this.remote.hubGithubCancel({
        flowId: stringOr(payload?.flowId),
      })
      case 'remote.hubLogout': return this.remote.hubLogout()
      case 'remote.pairCode': return this.remote.issuePairingCode({
        label: stringOr(payload?.label),
        ttlSeconds: Number(payload?.ttlSeconds || 300),
      })
      case 'remote.credentials': return this.remote.listCredentials()
      case 'remote.revokeCredential': return this.remote.revokeCredential(stringOr(payload?.credId))
      case 'remote.gatewayReset': return this.remote.gatewayReset()
      case 'remote.gatewaySetUrl': return this.remote.gatewaySetUrl({ gatewayUrl: stringOr(payload?.gatewayUrl) })
      case 'remote.setE2eStrict': return this.remote.setE2eStrict({ strict: Boolean(payload?.strict) })
      case 'remote.up': return this.remote.up({
        source: stringOr(payload?.source) || undefined,
        restart: Boolean(payload?.restart),
      })
      case 'remote.installCloudflared': return this.remote.installCloudflared(stringOr(payload?.source) || 'mirror')
      case 'remote.rotate': return this.remote.rotate()
      case 'remote.rotateApp': return this.remote.rotateApp()
      case 'remote.setPassword': return this.remote.setConnectPassword(payload?.password)
      case 'remote.down': return this.remote.down()
      case 'remote.inspect': return this.remote.inspectLink(payload?.link ?? payload?.text ?? '')
      case 'terminal.start': {
        if (!this.terminals) return { ok: false, error: 'Terminal bridge unavailable' }
        return this.terminals.start(stringOr(payload.botId), stringOr(payload.sessionId), {
          cols: payload?.cols,
          rows: payload?.rows,
        })
      }
      case 'terminal.stop': {
        if (!this.terminals) return { ok: false, error: 'Terminal bridge unavailable' }
        const sessionId = stringOr(payload.sessionId)
        if (sessionId) return this.terminals.stop(sessionId)
        // 只有 botId 时终止该 Bot 的全部终端会话。
        return this.terminals.stopBot(stringOr(payload.botId))
      }
      case 'terminal.status': {
        if (!this.terminals) return { ok: false, error: 'Terminal bridge unavailable' }
        return this.terminals.status(stringOr(payload.botId))
      }
      case 'screen.help.decide': {
        const helpId = stringOr(payload.helpId)
        const decision = stringOr(payload.decision, 'release')
        const note = stringOr(payload.note)
        const result = await this.approvals.decideScreenHelp(helpId, decision, note)
        if (result?.botId && this.screen) {
          await this.screen.release(result.botId).catch(() => undefined)
          await this.#refreshScreenSnapshot().catch(() => undefined)
        }
        return result
      }
      case 'screen.start': {
        const botId = stringOr(payload.botId)
        const out = await this.#requireScreen().start(botId, Array.isArray(payload.apps) ? payload.apps : undefined)
        await this.#refreshScreenSnapshot().catch(() => undefined)
        return out
      }
      case 'screen.stop': {
        const botId = stringOr(payload.botId)
        const out = await this.#requireScreen().stop(botId)
        await this.#refreshScreenSnapshot().catch(() => undefined)
        return out
      }
      case 'screen.freeze': {
        const botId = stringOr(payload.botId)
        const out = await this.#requireScreen().freeze(botId)
        await this.#refreshScreenSnapshot().catch(() => undefined)
        return out
      }
      case 'screen.thaw': {
        const botId = stringOr(payload.botId)
        const out = await this.#requireScreen().thaw(botId)
        await this.#refreshScreenSnapshot().catch(() => undefined)
        return out
      }
      case 'screen.takeover': {
        const botId = stringOr(payload.botId)
        const out = await this.#requireScreen().takeover(botId, stringOr(payload.reason, 'human'))
        await this.#refreshScreenSnapshot().catch(() => undefined)
        return out
      }
      case 'screen.release': {
        const botId = stringOr(payload.botId)
        const out = await this.#requireScreen().release(botId)
        await this.#refreshScreenSnapshot().catch(() => undefined)
        return out
      }
      case 'screen.brake': {
        const botId = stringOr(payload.botId)
        const out = await this.#requireScreen().brake(botId)
        await this.#refreshScreenSnapshot().catch(() => undefined)
        return out
      }
      case 'screen.human_input': {
        const botId = stringOr(payload.botId)
        return this.#requireScreen().humanInput(botId, payload.input || payload)
      }
      case 'screen.mirrors.probe': {
        const timeoutMs = clampInt(payload?.timeoutMs, 800, 10_000, 3500)
        const out = await this.#requireScreen().probeMirrors({ timeoutMs })
        await this.#refreshScreenSnapshot().catch(() => undefined)
        return out
      }
      case 'screen.vm.setup': {
        const out = await this.#requireScreen().setupManagedVm()
        await this.#refreshScreenSnapshot().catch(() => undefined)
        return out
      }
      case 'memory.select': return this.#requireMemory().select(stringOr(payload.providerId))
      case 'memory.configure': return this.#requireMemory().configure({
        providerId: stringOr(payload.providerId),
        teamId: payload?.teamId,
        userId: payload?.userId,
        prefetchEnabled: payload?.prefetchEnabled,
        syncEnabled: payload?.syncEnabled,
        syncGroupRooms: payload?.syncGroupRooms,
        autoReflectionEnabled: payload?.autoReflectionEnabled,
        reflectionOnTurnEnd: payload?.reflectionOnTurnEnd,
        reflectionContextTokenThreshold: payload?.reflectionContextTokenThreshold,
        reflectionGroupRooms: payload?.reflectionGroupRooms,
        config: payload?.config,
      })
      case 'memory.test': return this.#requireMemory().test(stringOr(payload.providerId))
      case 'memory.install': return this.#requireMemory().install(stringOr(payload.source), {
        overwrite: payload?.overwrite === true,
        activate: payload?.activate === true,
      })
      case 'memory.uninstall': return this.#requireMemory().uninstall(stringOr(payload.providerId))
      case 'memory.search': return this.searchBotMemory(payload)
      case 'system.info': return this.getSystemInfo({
        diskPaths: payload?.diskPaths ?? payload?.disk_paths ?? payload?.diskPath ?? payload?.disk_path,
      })
      case 'system.config.get': return this.getSystemConfig()
      case 'system.config.save': return this.saveSystemConfig(payload)
      case 'hostScreen.state': return this.hostScreen ? this.hostScreen.getState() : { ok: false, error: 'unavailable' }
      case 'hostScreen.setEnabled': return this.hostScreen
        ? this.hostScreen.setConfig({ enabled: payload?.enabled !== false })
        : { ok: false, error: 'unavailable' }
      case 'hostScreen.config': return this.hostScreen
        ? this.hostScreen.setConfig(payload?.config ?? payload ?? {})
        : { ok: false, error: 'unavailable' }
      case 'hostScreen.takeover': return this.hostScreen
        ? this.hostScreen.acquireTakeover({ clientId: stringOr(payload?.clientId), label: stringOr(payload?.label), force: payload?.force === true })
        : { ok: false, error: 'unavailable' }
      case 'hostScreen.release': return this.hostScreen
        ? this.hostScreen.releaseTakeover({ clientId: stringOr(payload?.clientId), force: payload?.force === true })
        : { ok: false, error: 'unavailable' }
      case 'system.push': return this.pushSystemInfo(payload)
      case 'artifact.list': return this.listArtifacts({
        botId: stringOr(payload?.botId || payload?.bot_id).trim(),
        roomId: stringOr(payload?.roomId || payload?.room_id).trim(),
        kind: stringOr(payload?.kind).trim(),
        limit: payload?.limit !== undefined && payload?.limit !== null && payload?.limit !== ''
          ? clampInt(payload.limit, 1, 500, 100)
          : 100,
      })
      case 'artifact.publish': return this.publishArtifact({
        ...payload,
        type: stringOr(payload?.artifactType || payload?.artifact_type).trim(),
      })
      case 'artifact.delete': return this.deleteArtifact({
        artifactId: stringOr(payload?.artifactId || payload?.artifact_id || payload?.id).trim(),
        botId: stringOr(payload?.botId || payload?.bot_id).trim(),
      })
      case 'settings.save': return this.saveSettings(payload)
      case 'mcp.list': return this.#requireMcp().publicConfig()
      case 'mcp.save': return this.#requireMcp().saveServer(stringOr(payload.name), payload.config ?? payload)
      case 'mcp.delete': return this.#requireMcp().deleteServer(stringOr(payload.name))
      case 'mcp.toggle': return this.#requireMcp().toggleServer(
        stringOr(payload.name),
        payload.enabled !== undefined ? payload.enabled === true : payload.disabled !== true,
      )
      case 'mcp.test': return this.#requireMcp().probeServer(stringOr(payload.name))
      case 'connector.list': return this.#requireConnectors().publicSummary()
      case 'connector.connect': {
        const summary = await this.#requireConnectors().connect(payload)
        await this.#refreshConnectors()
        return summary
      }
      case 'connector.test': return this.#requireConnectors().test(stringOr(payload.connectorId || payload.id))
      case 'connector.disconnect': {
        const summary = await this.#requireConnectors().disconnect(stringOr(payload.connectorId || payload.id))
        await this.#refreshConnectors()
        return summary
      }
      case 'skills.list': return this.listSkills(payload)
      case 'skills.read': return this.readSkill(payload)
      case 'skills.save': return this.saveSkill(payload)
      case 'skills.delete': return this.deleteSkill(payload)
      case 'skills.toggle': return this.toggleBotSkill(payload)
      case 'webhook.list': return { ok: true, webhooks: this.#requireWebhooks().list() }
      case 'webhook.save': return this.#requireWebhooks().save(stringOr(payload.webhookId), payload.draft ?? payload)
      case 'webhook.delete': return this.#requireWebhooks().remove(stringOr(payload.webhookId))
      case 'webhook.test': return this.testWebhook(payload)
      case 'notifications.test': return this.#requireNotifications().test(payload.override ?? null)
      case 'bot.files.read': return this.readBotFiles(payload)
      case 'bot.files.save': return this.saveBotFiles(payload)
      case 'logs.read': return this.readLogs(payload)
      default: throw new Error(`Unknown command "${type}".`)
    }
  }

  #requireMemory() {
    if (!this.memory) throw new Error('Memory Hub is unavailable in this Host.')
    return this.memory
  }

  #requireScreen() {
    if (!this.screen) throw new Error('Virtual Screen bridge is unavailable in this Host.')
    return this.screen
  }

  #requireMcp() {
    if (!this.mcp) throw new Error('Bot MCP Registry is unavailable in this Host.')
    return this.mcp
  }

  #requireConnectors() {
    if (!this.connectors) throw new Error('Connectors are unavailable in this Host.')
    return this.connectors
  }

  async #refreshConnectors() {
    if (!this.connectors) {
      this.#connectorSnapshot = { catalog: [], connections: [] }
      return this.#connectorSnapshot
    }
    this.#connectorSnapshot = await this.connectors.publicSummary()
    return this.#connectorSnapshot
  }

  async ensureDefaultChiefBot() {
    await this.store.load()
    const existing = findChiefBot(this.store.state.bots)
    if (existing) {
      const refreshed = await this.#refreshChiefIdentity(existing)
      return { botId: refreshed.id, bot: refreshed, created: false, refreshed: refreshed !== existing }
    }
    if (this.store.state.settings?.builtinChiefDismissed === true) {
      return { skipped: true, reason: 'dismissed' }
    }
    const named = findChiefByName(this.store.state.bots)
    if (named) {
      await this.store.mutate((state) => {
        const target = state.bots.find(bot => bot.id === named.id)
        if (target) {
          target.builtin = CHIEF_BUILTIN
          target.pinned = true
          target.permissionRole = 'admin'
        }
      })
      const adopted = this.store.bot(named.id) ?? named
      const refreshed = await this.#refreshChiefIdentity(adopted)
      return { botId: refreshed.id, bot: refreshed, created: false, adopted: true }
    }
    const saved = await this.saveBot({ draft: chiefDraft() })
    return { ...saved, created: true }
  }

  async #refreshChiefIdentity(bot) {
    const draft = chiefRefreshDraft(bot, this.store.state.bots)
    const needsSave = Object.keys(draft).some((key) => {
      if (key === 'builtin') return bot.builtin !== CHIEF_BUILTIN
      if (key === 'pinned') return bot.pinned !== true
      if (key === 'permissionRole') return bot.permissionRole !== 'admin'
      return draft[key] !== bot[key]
    })
    if (!needsSave) return bot
    await this.saveBot({ botId: bot.id, draft })
    return this.store.bot(bot.id) ?? bot
  }

  #requireWebhooks() {
    if (!this.webhooks) throw new Error('Webhook Manager is unavailable in this Host.')
    return this.webhooks
  }

  #requireNotifications() {
    if (!this.notifications) throw new Error('Notification Hub is unavailable in this Host.')
    return this.notifications
  }

  async listSkills(payload = {}) {
    await this.#refreshBotSkills()
    const botId = stringOr(payload.botId).trim()
    const bot = botId ? this.store.bot(botId) : null
    const hostSkills = this.ctx?.get?.('skills') ?? null
    const list = await discoverBotSkills(this.store, bot, { hostSkills, includeDisabled: true })
    return {
      ok: true,
      botId: bot?.id || '',
      skills: list.map(sk => ({
        name: sk.name,
        description: sk.description,
        source: sk.source,
        tier: sk.tier || 'bot',
        path: sk.path,
        enabled: sk.enabled !== false,
        editable: sk.editable === true,
      })),
    }
  }

  async readSkill(payload = {}) {
    const botId = stringOr(payload.botId).trim()
    const bot = botId ? this.store.bot(botId) : null
    const hostSkills = this.ctx?.get?.('skills') ?? null
    const res = await readBotSkillRaw(this.store, bot, stringOr(payload.name), { hostSkills })
    if (!res.ok) throw new Error(res.error || 'Skill read failed.')
    return res
  }

  async saveSkill(payload = {}) {
    const scope = payload.scope === 'bot' ? 'bot' : 'shared'
    const botId = stringOr(payload.botId).trim()
    const bot = scope === 'bot' ? this.store.bot(botId) : null
    if (scope === 'bot' && !bot) throw new Error('Select a Bot to save a Bot-local skill.')
    if (bot) await this.store.ensureBotDir(bot)
    const res = await saveBotSkillFile(this.store, bot, {
      scope,
      name: stringOr(payload.name),
      content: stringOr(payload.content),
    })
    if (!res.ok) throw new Error(res.error || 'Skill save failed.')
    await this.#refreshBotSkills()
    return res
  }

  async deleteSkill(payload = {}) {
    const scope = payload.scope === 'bot' ? 'bot' : 'shared'
    const botId = stringOr(payload.botId).trim()
    const bot = scope === 'bot' ? this.store.bot(botId) : null
    const res = await deleteBotSkillFile(this.store, bot, {
      scope,
      name: stringOr(payload.name),
    })
    if (!res.ok) throw new Error(res.error || 'Skill delete failed.')
    await this.#refreshBotSkills()
    return res
  }

  async toggleBotSkill(payload = {}) {
    const botId = stringOr(payload.botId).trim()
    const skillName = stringOr(payload.name).trim()
    const enabled = payload.enabled === true
    if (!botId || !skillName) throw new Error('botId and name are required.')
    const bot = this.store.bot(botId)
    if (!bot) throw new Error('Unknown Bot.')
    let disabledSkills = []
    await this.store.mutate((state) => {
      const target = state.bots.find(item => item.id === botId)
      if (!target) return
      const set = new Set(Array.isArray(target.disabledSkills) ? target.disabledSkills : [])
      if (enabled) set.delete(skillName)
      else set.add(skillName)
      target.disabledSkills = [...set].sort()
      target.updatedAt = new Date().toISOString()
      disabledSkills = target.disabledSkills
    })
    await this.#refreshBotSkills()
    return { ok: true, botId, name: skillName, enabled, disabledSkills }
  }

  async testWebhook(payload = {}) {
    const manager = this.#requireWebhooks()
    const webhookId = stringOr(payload.webhookId).trim()
    const hook = manager.get(webhookId)
    if (!hook) throw new Error('Unknown webhook.')
    const body = JSON.stringify({
      event: 'webhook.test',
      message: stringOr(payload.message, 'Test event from DSH Bot Mode Settings'),
      at: new Date().toISOString(),
    })
    return manager.trigger(webhookId, {
      headers: {
        authorization: `Bearer ${hook.secret}`,
        'content-type': 'application/json',
      },
      rawBody: body,
    })
  }

  #currentHomeFilesSettings() {
    const defaults = defaultSettingsState().homeFiles
    return normalizeHomeFilesSettings(this.store.state?.settings?.homeFiles, defaults)
  }

  /**
   * Access check for the Home Files gateway feature.
   * Returns { allowed, reason, config }. A requested relative path is allowed when
   * it sits under any configured whitelist entry, or the home root itself is allowed.
   */
  #homeFilesAccess(rawPath = '') {
    const config = this.#currentHomeFilesSettings()
    if (!config.enabled) return { allowed: false, reason: 'home-files access is disabled', config }
    const rel = String(rawPath ?? '').trim().replace(/^\/+/, '').replace(/\\/g, '/')
      .split('/').filter(Boolean).join('/')
    if (rel.split('/').includes('..')) return { allowed: false, reason: 'path escapes the user home directory', config }
    const allowedPaths = config.allowedPaths || []
    if (allowedPaths.length > 0) {
      const inWhitelist = allowedPaths.some((entry) => {
        const base = String(entry).replace(/^\/+|\/+$/g, '')
        return rel === base || rel.startsWith(`${base}/`)
      })
      if (!inWhitelist) return { allowed: false, reason: 'path is outside the allowed folders', config }
    } else if (!config.allowRoot) {
      return { allowed: false, reason: 'home root access is disabled and no folders are whitelisted', config }
    }
    return { allowed: true, reason: '', config }
  }

  #currentSystemSettings() {
    const defaults = defaultSettingsState().system
    return normalizeSystemSettings(this.store.state?.settings?.system, defaults)
  }

  #systemEndpoints() {
    const gw = this.screen?.gatewayUrl || 'http://127.0.0.1:6200'
    return {
      hostInfo: `${PREFIX}system`,
      hostAlias: `${PREFIX}host/system`,
      hostConfig: `${PREFIX}system/config`,
      hostPush: `${PREFIX}system/push`,
      hostStream: `${PREFIX}system/stream`,
      gatewayInfo: `${gw}/api/system`,
      gatewayAlias: `${gw}/api/host/system`,
      gatewayConfig: `${gw}/api/system/config`,
      gatewayPush: `${gw}/api/system/push`,
      gatewayStream: `${gw}/api/system/stream`,
    }
  }

  async getSystemInfo({ diskPaths, timeoutMs } = {}) {
    const screen = this.#requireScreen()
    const sysCfg = this.#currentSystemSettings()
    const resolvedPaths = diskPaths
      ? normalizeDiskPaths(diskPaths, sysCfg.diskPaths)
      : sysCfg.diskPaths
    let data
    if (this.#isManagedVmLocalScreen(screen)) {
      let gatewayData = null
      let gatewayAvailable = false
      let gatewayError = ''
      const vmRunning = typeof screen.isManagedVmRunning === 'function'
        ? screen.isManagedVmRunning()
        : (typeof screen.isMacVmRunning === 'function' ? screen.isMacVmRunning() : false)
      if (vmRunning) {
        const probe = await screen.getSystemInfo({
          diskPaths: resolvedPaths,
          timeoutMs: Math.min(timeoutMs || 1500, 2000),
        }).catch(() => null)
        if (probe?.available) {
          gatewayData = probe
          gatewayAvailable = true
        } else if (probe?.error) {
          gatewayError = probe.error
        }
      }
      data = this.#buildManagedHostSystemSnapshot(resolvedPaths, {
        gatewayData,
        gatewayAvailable,
        gatewayUrl: screen.gatewayUrl,
        gatewayError,
      })
    } else {
      data = await screen.getSystemInfo({ diskPaths: resolvedPaths, ...(timeoutMs ? { timeoutMs } : {}) })
      if (!data?.available && typeof screen.isLocalGateway === 'function' && screen.isLocalGateway()) {
        const fallback = collectLocalHostSystem(resolvedPaths)
        data = {
          ...fallback,
          gatewayAvailable: false,
          gatewayUrl: screen.gatewayUrl,
          gatewayError: data?.error || 'BotScreen gateway unavailable',
          status: data?.status,
        }
      }
    }
    if (data?.available) {
      this.#systemSnapshot = data
    }
    return {
      system: data,
      config: {
        ...sysCfg,
        effectiveGatewayUrl: screen.gatewayUrl,
        endpoints: this.#systemEndpoints(),
      },
    }
  }

  async getSystemConfig() {
    const sysCfg = this.#currentSystemSettings()
    let gatewayConfig = null
    let gatewayError = ''
    if (this.screen) {
      try {
        const res = await this.screen.getSystemConfig()
        gatewayConfig = res?.config || res || null
      } catch (error) {
        gatewayError = error instanceof Error ? error.message : String(error)
      }
    }
    return {
      config: {
        ...sysCfg,
        effectiveGatewayUrl: this.screen?.gatewayUrl || 'http://127.0.0.1:6200',
        endpoints: this.#systemEndpoints(),
      },
      gatewayConfig,
      gatewayError,
    }
  }

  async saveSystemConfig(payload = {}) {
    const rawPatch = payload?.config && typeof payload.config === 'object'
      ? payload.config
      : (payload?.system && typeof payload.system === 'object' ? payload.system : payload)

    const validateOptUrl = (val, label) => {
      if (val === undefined) return
      const s = String(val ?? '').trim()
      if (s !== '' && !/^https?:\/\//i.test(s)) {
        throw new Error(`${label} must start with http:// or https://`)
      }
    }
    validateOptUrl(rawPatch.gatewayUrl, 'gatewayUrl')
    validateOptUrl(rawPatch.pushUrl ?? rawPatch.push_url, 'pushUrl')

    const mappedPatch = {
      ...(rawPatch.enabled !== undefined ? { enabled: rawPatch.enabled === true } : {}),
      ...(rawPatch.gatewayUrl !== undefined ? { gatewayUrl: String(rawPatch.gatewayUrl ?? '').trim() } : {}),
      ...(rawPatch.adminToken !== undefined ? { adminToken: String(rawPatch.adminToken ?? '').trim() } : {}),
      ...(rawPatch.diskPaths !== undefined ? { diskPaths: rawPatch.diskPaths } : {}),
      ...(rawPatch.disk_paths !== undefined ? { diskPaths: rawPatch.disk_paths } : {}),
      ...(rawPatch.diskPath !== undefined ? { diskPath: rawPatch.diskPath } : {}),
      ...(rawPatch.disk_path !== undefined ? { diskPath: rawPatch.disk_path } : {}),
      ...(rawPatch.refreshIntervalSec !== undefined ? { refreshIntervalSec: rawPatch.refreshIntervalSec } : {}),
      ...(rawPatch.stream_interval_sec !== undefined ? { refreshIntervalSec: rawPatch.stream_interval_sec } : {}),
      ...(rawPatch.frameRate !== undefined ? { frameRate: rawPatch.frameRate } : {}),
      ...(rawPatch.frame_rate !== undefined ? { frameRate: rawPatch.frame_rate } : {}),
      ...(rawPatch.qualityMode !== undefined ? { qualityMode: String(rawPatch.qualityMode) } : {}),
      ...(rawPatch.quality_mode !== undefined ? { qualityMode: String(rawPatch.quality_mode) } : {}),
      ...(rawPatch.quality !== undefined ? { qualityMode: String(rawPatch.quality) } : {}),
      ...(rawPatch.pushUrl !== undefined ? { pushUrl: String(rawPatch.pushUrl ?? '').trim() } : {}),
      ...(rawPatch.push_url !== undefined ? { pushUrl: String(rawPatch.push_url ?? '').trim() } : {}),
      ...(rawPatch.pushIntervalSec !== undefined ? { pushIntervalSec: rawPatch.pushIntervalSec } : {}),
      ...(rawPatch.push_interval_sec !== undefined ? { pushIntervalSec: rawPatch.push_interval_sec } : {}),
      ...(rawPatch.pushToken !== undefined ? { pushToken: String(rawPatch.pushToken ?? '').trim() } : {}),
      ...(rawPatch.push_token !== undefined ? { pushToken: String(rawPatch.push_token ?? '').trim() } : {}),
      ...(rawPatch.hostScreen && typeof rawPatch.hostScreen === 'object' ? { hostScreen: rawPatch.hostScreen } : {}),
    }

    let updated
    await this.store.mutate((state) => {
      state.settings = state.settings ?? defaultSettingsState()
      const current = normalizeSystemSettings(state.settings.system, defaultSettingsState().system)
      updated = normalizeSystemSettings(mappedPatch, current)
      state.settings.system = updated
    })

    let gatewaySynced = false
    let gatewayConfig = null
    let gatewayError = ''
    if (this.screen) {
      this.screen.configure({
        gatewayUrl: updated.gatewayUrl,
        adminToken: updated.adminToken,
      })
      try {
        const synced = await this.screen.updateSystemConfig({
          enabled: updated.enabled,
          diskPaths: updated.diskPaths,
          refreshIntervalSec: updated.refreshIntervalSec,
          frameRate: updated.frameRate,
          qualityMode: updated.qualityMode,
          pushUrl: updated.pushUrl,
          pushIntervalSec: updated.pushIntervalSec,
          pushToken: updated.pushToken,
        })
        gatewaySynced = true
        gatewayConfig = synced?.config || synced || null
      } catch (error) {
        gatewayError = error instanceof Error ? error.message : String(error)
      }
    }

    return {
      config: {
        ...updated,
        effectiveGatewayUrl: this.screen?.gatewayUrl || 'http://127.0.0.1:6200',
        endpoints: this.#systemEndpoints(),
      },
      gatewaySynced,
      gatewayConfig,
      gatewayError,
    }
  }

  async pushSystemInfo(payload = {}) {
    const screen = this.#requireScreen()
    const sysCfg = this.#currentSystemSettings()
    const url = typeof payload?.url === 'string' && payload.url.trim() !== ''
      ? payload.url.trim()
      : sysCfg.pushUrl
    const token = typeof payload?.token === 'string' && payload.token.trim() !== ''
      ? payload.token.trim()
      : sysCfg.pushToken
    const diskPaths = payload?.diskPaths ?? payload?.disk_paths ?? payload?.diskPath ?? payload?.disk_path ?? sysCfg.diskPaths
    const normalizedPaths = normalizeDiskPaths(diskPaths, sysCfg.diskPaths)
    return screen.pushSystemInfo({ url, token, diskPaths: normalizedPaths })
  }

  // ---- Agent Reply Artifact gateway transport -----------------------------

  #allowedRootsForArtifact({ botId = '', roomId = '' } = {}) {
    const roots = []
    if (roomId) {
      const room = this.store.room(roomId)
      if (room?.workDir) roots.push(room.workDir)
    }
    if (botId) {
      const bot = this.store.bot(botId)
      if (bot?.dir) roots.push(bot.dir)
    }
    for (const room of this.store.state.rooms ?? []) {
      if (room?.workDir && !roots.includes(room.workDir)) roots.push(room.workDir)
    }
    for (const bot of this.store.state.bots ?? []) {
      if (bot?.dir && !roots.includes(bot.dir)) roots.push(bot.dir)
    }
    /* DSH attachment objects live outside the Bot folders; Bot replies quote
       them with `![alt](/home/<user>/.dsh/attachments/v1/objects/...)`, so the
       store has to be servable or every embedded screenshot renders broken. */
    const attachmentsRoot = join(dirname(this.store.root), 'attachments')
    if (!roots.includes(attachmentsRoot)) roots.push(attachmentsRoot)
    return roots
  }

  async #recordArtifactMeta(entry) {
    if (!entry || !entry.id) return
    await this.store.mutate((state) => {
      state.artifacts = Array.isArray(state.artifacts) ? state.artifacts : []
      const idx = state.artifacts.findIndex(item => item && item.id === entry.id)
      const prev = idx >= 0 ? state.artifacts[idx] : {}
      const merged = {
        ...prev,
        ...entry,
        id: entry.id,
        artifactId: entry.id,
        at: entry.at || prev.at || new Date().toISOString(),
      }
      if (idx >= 0) state.artifacts[idx] = merged
      else state.artifacts.push(merged)
      if (state.artifacts.length > 200) {
        state.artifacts = state.artifacts.slice(-200)
      }
    }).catch(() => undefined)
  }

  async #resolveLocalArtifact(artifactId, hintBotId = '') {
    const state = this.store.state
    // 1. Check `<artifact>` blocks in room transcripts
    for (const room of state.rooms ?? []) {
      for (const msg of (room.transcript ?? []).slice(-100)) {
        if (typeof msg.text !== 'string' || !msg.text.includes('<artifact')) continue
        const extracted = extractXmlArtifacts(msg.text, {
          botId: msg.from || hintBotId || '',
          botName: msg.name || '',
          roomId: room.id,
          roomName: room.name,
          messageId: msg.id || '',
          at: msg.at || '',
        })
        const match = extracted.find(item => item.id === artifactId)
        if (match) {
          return {
            ...match,
            buffer: Buffer.from(match.content, 'utf8'),
          }
        }
      }
      // 2. Check completion deliverables for this room
      if (room.completion && Array.isArray(room.completion.deliverables)) {
        for (const filePath of room.completion.deliverables) {
          const aid = makeDeliverableArtifactId(room.id, filePath)
          if (aid !== artifactId && `deliv:${room.id}:${filePath}` !== artifactId) continue
          const botId = room.completion.finishedBy || hintBotId || room.memberIds?.[0] || ''
          const roots = this.#allowedRootsForArtifact({ botId, roomId: room.id })
          const resolved = await resolveSafeWorkspaceFile(filePath, roots)
          if (!resolved) {
            const err = new Error(`Deliverable file not found or outside workspace: ${filePath}`)
            err.status = 404
            throw err
          }
          const buffer = await readFile(resolved.path)
          const filename = sanitizeArtifactFilename(resolved.path, filePath, 'file')
          return {
            id: aid,
            artifactId: aid,
            kind: 'deliverable',
            title: filePath,
            type: 'file',
            filename,
            mimeType: inferArtifactMimeType(filename, 'file'),
            size: buffer.byteLength,
            sourcePath: resolved.path,
            roomId: room.id,
            roomName: room.name,
            botId,
            botName: room.completion.finishedByName || '',
            at: room.completion.at || room.updatedAt || new Date().toISOString(),
            buffer,
          }
        }
      }
    }

    // 3. Check persisted state.artifacts with a workspace sourcePath
    const stored = (state.artifacts ?? []).find(item => item && item.id === artifactId)
    if (stored?.sourcePath) {
      const roots = this.#allowedRootsForArtifact({ botId: stored.botId || hintBotId, roomId: stored.roomId })
      const resolved = await resolveSafeWorkspaceFile(stored.sourcePath, roots)
      if (resolved) {
        const buffer = await readFile(resolved.path)
        const filename = sanitizeArtifactFilename(stored.filename || resolved.path, stored.title, stored.type)
        return {
          ...stored,
          filename,
          mimeType: stored.mimeType || inferArtifactMimeType(filename, stored.type),
          size: buffer.byteLength,
          buffer,
        }
      }
    }
    return null
  }

  async listArtifacts({ botId = '', roomId = '', kind = '', limit = 100 } = {}) {
    const byId = new Map()
    for (const item of this.#artifactsSummary(this.store.state)) {
      byId.set(item.id, item)
    }

    let gatewayAvailable = false
    let gatewayError = ''
    if (this.screen) {
      try {
        const res = await this.screen.listArtifacts({ botId, roomId, kind, limit })
        gatewayAvailable = true
        for (const gwItem of res?.artifacts ?? []) {
          if (!gwItem || !gwItem.artifact_id) continue
          const aid = gwItem.artifact_id
          const bid = gwItem.bot_id || ''
          const bot = bid ? this.store.bot(bid) : null
          const urls = this.#artifactDownloadUrls(aid, bid)
          const existing = byId.get(aid) || {}
          byId.set(aid, {
            ...existing,
            id: aid,
            artifactId: aid,
            kind: gwItem.kind || existing.kind || 'artifact',
            title: gwItem.title || existing.title || gwItem.filename || aid,
            type: gwItem.artifact_type || existing.type || 'file',
            filename: gwItem.filename || existing.filename || '',
            mimeType: gwItem.mime_type || existing.mimeType || 'application/octet-stream',
            size: Number.isFinite(Number(gwItem.size)) ? Number(gwItem.size) : (existing.size || 0),
            sha256: gwItem.sha256 || existing.sha256 || '',
            botId: bid || existing.botId || '',
            botName: bot?.name || existing.botName || '',
            roomId: gwItem.room_id || existing.roomId || '',
            roomName: gwItem.room_name || existing.roomName || '',
            messageId: gwItem.message_id || existing.messageId || '',
            sourcePath: gwItem.source_path || existing.sourcePath || '',
            preview: gwItem.preview || existing.preview || '',
            gatewaySynced: true,
            at: existing.at || (gwItem.updated_at ? new Date(gwItem.updated_at * 1000).toISOString() : new Date().toISOString()),
            ...urls,
          })
        }
      } catch (error) {
        gatewayError = error instanceof Error ? error.message : String(error)
      }
    }

    let items = [...byId.values()]
    if (botId) items = items.filter(item => item.botId === botId)
    if (roomId) items = items.filter(item => item.roomId === roomId)
    if (kind) items = items.filter(item => item.kind === kind)
    items.sort((a, b) => Date.parse(b.at || 0) - Date.parse(a.at || 0))
    const sliced = items.slice(0, clampInt(limit, 1, 500, 100))

    return {
      total: sliced.length,
      artifacts: sliced,
      gatewayAvailable,
      gatewayError,
      endpoints: this.#artifactEndpoints(),
    }
  }

  async publishArtifact(payload = {}) {
    const rawBotId = stringOr(payload.botId || payload.bot_id).trim()
    const bot = rawBotId ? this.store.bot(rawBotId) : this.store.state.bots[0]
    const targetBotId = rawBotId || bot?.id || 'default'
    if (targetBotId.includes('/') || targetBotId.includes('..')) {
      throw new Error('Invalid botId.')
    }
    const roomId = stringOr(payload.roomId || payload.room_id).trim()
    const room = roomId ? this.store.room(roomId) : null
    const rawId = stringOr(payload.artifactId || payload.artifact_id || payload.id).trim()
    if (rawId && !isValidArtifactId(rawId)) {
      throw new Error('Invalid artifactId: only [A-Za-z0-9._-] up to 96 chars allowed.')
    }

    let buffer = Buffer.isBuffer(payload.buffer)
      ? payload.buffer
      : (payload.buffer instanceof Uint8Array ? Buffer.from(payload.buffer) : null)
    let sourcePath = stringOr(payload.sourcePath || payload.source_path || payload.filePath || payload.file_path).trim()
    const kind = stringOr(payload.kind).trim() || (sourcePath ? 'deliverable' : 'artifact')
    const type = stringOr(payload.type || payload.artifactType || payload.artifact_type).trim() || (sourcePath ? 'file' : 'text')
    let title = stringOr(payload.title).trim()
    let filename = stringOr(payload.filename || payload.name).trim()
    let encoding = stringOr(payload.encoding).trim() || 'utf-8'

    if (!buffer && sourcePath) {
      const roots = this.#allowedRootsForArtifact({ botId: targetBotId, roomId })
      const resolved = await resolveSafeWorkspaceFile(sourcePath, roots)
      if (!resolved) {
        const err = new Error(`File not found or outside allowed Bot/Room workspace: ${sourcePath}`)
        err.status = 404
        throw err
      }
      buffer = await readFile(resolved.path)
      sourcePath = resolved.path
      if (!filename) filename = sanitizeArtifactFilename(resolved.path, title, type)
      if (!title) title = filename
    }

    let contentStr
    if (!buffer) {
      if (payload.content === undefined || payload.content === null) {
        throw new Error('Provide either content, buffer, or a workspace sourcePath/filePath.')
      }
      contentStr = typeof payload.content === 'string'
        ? payload.content
        : JSON.stringify(payload.content, null, 2)
      if (encoding.toLowerCase() === 'base64' || encoding.toLowerCase() === 'b64') {
        buffer = Buffer.from(contentStr, 'base64')
      } else {
        buffer = Buffer.from(contentStr, 'utf8')
      }
    }
    if (buffer.byteLength > MAX_ARTIFACT_BYTES) {
      const err = new Error(`Artifact exceeds max size (${MAX_ARTIFACT_BYTES} bytes).`)
      err.status = 413
      throw err
    }

    filename = sanitizeArtifactFilename(filename, title, type)
    if (!title) title = filename
    const mimeType = inferArtifactMimeType(filename, type, stringOr(payload.mimeType || payload.mime_type))
    const sha256 = createHash('sha256').update(buffer).digest('hex')
    const artifactId = rawId || newId('art')
    const now = new Date().toISOString()

    let gatewaySynced = false
    let gatewayError = ''
    let gwRecord = null
    if (this.screen) {
      try {
        const res = await this.screen.publishArtifact(targetBotId, {
          artifactId,
          title,
          filename,
          kind,
          type,
          mimeType,
          buffer,
          roomId,
          roomName: stringOr(payload.roomName || payload.room_name).trim() || room?.name || '',
          messageId: stringOr(payload.messageId || payload.message_id).trim(),
          sourcePath,
          metadata: payload.metadata && typeof payload.metadata === 'object' ? payload.metadata : {},
        })
        gwRecord = res?.artifact || null
        gatewaySynced = Boolean(gwRecord)
      } catch (error) {
        gatewayError = error instanceof Error ? error.message : String(error)
      }
    } else {
      gatewayError = 'Screen bridge unavailable'
    }

    const preview = (mimeType.startsWith('text/') || mimeType.includes('json') || mimeType.includes('xml') || mimeType.includes('svg'))
      ? buffer.subarray(0, 2048).toString('utf8').trim().slice(0, 400)
      : ''

    const finalId = gwRecord?.artifact_id || artifactId
    const urls = this.#artifactDownloadUrls(finalId, targetBotId)
    const record = {
      id: finalId,
      artifactId: finalId,
      kind: gwRecord?.kind || kind,
      title: gwRecord?.title || title,
      type: gwRecord?.artifact_type || type,
      filename: gwRecord?.filename || filename,
      mimeType: gwRecord?.mime_type || mimeType,
      size: gwRecord?.size ?? buffer.byteLength,
      sha256: gwRecord?.sha256 || sha256,
      botId: targetBotId,
      botName: bot?.name || '',
      roomId,
      roomName: stringOr(payload.roomName || payload.room_name).trim() || room?.name || '',
      messageId: stringOr(payload.messageId || payload.message_id).trim(),
      sourcePath,
      preview: gwRecord?.preview ?? preview,
      gatewaySynced,
      at: now,
      ...urls,
    }
    await this.#recordArtifactMeta(record)
    return {
      artifact: record,
      gatewaySynced,
      gatewayError,
      endpoints: this.#artifactEndpoints(),
    }
  }

  async #ensureArtifactOnGateway(artifactId, botId = '') {
    const local = await this.#resolveLocalArtifact(artifactId, botId)
    if (!local) return null
    const targetBotId = local.botId || botId || this.store.state.bots[0]?.id || 'default'
    if (this.screen) {
      try {
        await this.screen.publishArtifact(targetBotId, {
          artifactId: local.id,
          title: local.title,
          filename: local.filename,
          kind: local.kind,
          type: local.type,
          mimeType: local.mimeType,
          buffer: local.buffer,
          roomId: local.roomId || '',
          roomName: local.roomName || '',
          messageId: local.messageId || '',
          sourcePath: local.sourcePath || '',
        })
        await this.#recordArtifactMeta({
          id: local.id,
          kind: local.kind,
          title: local.title,
          type: local.type,
          filename: local.filename,
          mimeType: local.mimeType,
          size: local.size,
          botId: targetBotId,
          botName: local.botName || '',
          roomId: local.roomId || '',
          roomName: local.roomName || '',
          messageId: local.messageId || '',
          sourcePath: local.sourcePath || '',
          preview: local.preview || '',
          gatewaySynced: true,
          at: local.at,
        })
        return { ...local, botId: targetBotId, synced: true }
      } catch (_error) {
        return { ...local, botId: targetBotId, synced: false }
      }
    }
    return { ...local, botId: targetBotId, synced: false }
  }

  async #streamArtifactDownload({ artifactId, botId = '', inline = false, filename = '' }, res, signal) {
    let upstream = null
    if (this.screen) {
      try {
        upstream = await this.screen.openArtifactDownloadStream(artifactId, { botId, inline, filename, signal })
      } catch (error) {
        if (error?.status === 404) {
          const synced = await this.#ensureArtifactOnGateway(artifactId, botId)
          if (synced?.synced) {
            upstream = await this.screen.openArtifactDownloadStream(synced.id, {
              botId: synced.botId,
              inline,
              filename,
              signal,
            })
          } else if (synced?.buffer) {
            const dlName = filename ? sanitizeArtifactFilename(filename) : synced.filename
            res.statusCode = 200
            res.setHeader('content-type', synced.mimeType || 'application/octet-stream')
            res.setHeader('content-disposition', buildContentDisposition(dlName, inline))
            res.setHeader('content-length', String(synced.buffer.byteLength))
            res.setHeader('x-content-type-options', 'nosniff')
            res.setHeader('x-artifact-id', synced.id)
            res.setHeader('x-bot-id', synced.botId || '')
            res.setHeader('x-artifact-sha256', createHash('sha256').update(synced.buffer).digest('hex'))
            res.setHeader('x-artifact-source', 'host-fallback')
            res.end(synced.buffer)
            return
          } else {
            const notFound = new Error(`Artifact not found: ${artifactId}`)
            notFound.status = 404
            throw notFound
          }
        } else {
          // Gateway unreachable: try local fallback before failing
          const local = await this.#resolveLocalArtifact(artifactId, botId).catch(() => null)
          if (local?.buffer) {
            const dlName = filename ? sanitizeArtifactFilename(filename) : local.filename
            res.statusCode = 200
            res.setHeader('content-type', local.mimeType || 'application/octet-stream')
            res.setHeader('content-disposition', buildContentDisposition(dlName, inline))
            res.setHeader('content-length', String(local.buffer.byteLength))
            res.setHeader('x-content-type-options', 'nosniff')
            res.setHeader('x-artifact-id', local.id)
            res.setHeader('x-bot-id', local.botId || '')
            res.setHeader('x-artifact-sha256', createHash('sha256').update(local.buffer).digest('hex'))
            res.setHeader('x-artifact-source', 'host-fallback')
            res.end(local.buffer)
            return
          }
          throw error
        }
      }
    } else {
      const local = await this.#resolveLocalArtifact(artifactId, botId)
      if (!local?.buffer) {
        const err = new Error(`Artifact not found: ${artifactId}`)
        err.status = 404
        throw err
      }
      const dlName = filename ? sanitizeArtifactFilename(filename) : local.filename
      res.statusCode = 200
      res.setHeader('content-type', local.mimeType || 'application/octet-stream')
      res.setHeader('content-disposition', buildContentDisposition(dlName, inline))
      res.setHeader('content-length', String(local.buffer.byteLength))
      res.setHeader('x-content-type-options', 'nosniff')
      res.setHeader('x-artifact-id', local.id)
      res.setHeader('x-bot-id', local.botId || '')
      res.setHeader('x-artifact-sha256', createHash('sha256').update(local.buffer).digest('hex'))
      res.setHeader('x-artifact-source', 'host-fallback')
      res.end(local.buffer)
      return
    }

    res.statusCode = 200
    const passHeaders = [
      'content-type',
      'content-disposition',
      'content-length',
      'etag',
      'last-modified',
      'x-artifact-id',
      'x-bot-id',
      'x-artifact-sha256',
      'x-artifact-kind',
      'x-artifact-type',
      'x-artifact-source',
    ]
    for (const hName of passHeaders) {
      const val = upstream.headers.get(hName)
      if (val) res.setHeader(hName, val)
    }
    res.setHeader('x-content-type-options', 'nosniff')
    res.flushHeaders?.()
    if (upstream.body) {
      for await (const chunk of upstream.body) {
        if (signal?.aborted || res.writableEnded) break
        res.write(Buffer.from(chunk))
      }
      if (!res.writableEnded) res.end()
    } else {
      res.end(Buffer.from(await upstream.arrayBuffer()))
    }
  }

  async #streamArtifactsBundle(payload = {}, res, signal) {
    const screen = this.#requireScreen()
    const rawIds = Array.isArray(payload.ids)
      ? payload.ids
      : (Array.isArray(payload.artifactIds) ? payload.artifactIds : (Array.isArray(payload.artifact_ids) ? payload.artifact_ids : []))
    const botId = stringOr(payload.botId || payload.bot_id).trim()
    const roomId = stringOr(payload.roomId || payload.room_id).trim()
    const filename = stringOr(payload.filename).trim() || 'agent-artifacts.zip'

    // Lazily ensure local reply artifacts / deliverables exist on gateway before bundling
    const idsToSync = rawIds.length > 0
      ? rawIds.map(v => String(v ?? '').trim()).filter(Boolean)
      : this.#artifactsSummary(this.store.state)
        .filter(item => (!botId || item.botId === botId) && (!roomId || item.roomId === roomId))
        .map(item => item.id)

    for (const aid of idsToSync.slice(0, 60)) {
      await this.#ensureArtifactOnGateway(aid, botId).catch(() => undefined)
    }

    const upstream = await screen.openArtifactsBundleStream({
      artifactIds: rawIds.map(v => String(v ?? '').trim()).filter(Boolean),
      botId,
      roomId,
      filename,
      signal,
    })
    res.statusCode = 200
    for (const hName of ['content-type', 'content-disposition', 'content-length', 'x-artifact-count', 'x-artifact-source']) {
      const val = upstream.headers.get(hName)
      if (val) res.setHeader(hName, val)
    }
    res.setHeader('x-content-type-options', 'nosniff')
    res.flushHeaders?.()
    if (upstream.body) {
      for await (const chunk of upstream.body) {
        if (signal?.aborted || res.writableEnded) break
        res.write(Buffer.from(chunk))
      }
      if (!res.writableEnded) res.end()
    } else {
      res.end(Buffer.from(await upstream.arrayBuffer()))
    }
  }

  async downloadArtifact({ artifactId, botId = '', inline = false, filename = '' } = {}) {
    if (!artifactId) throw new Error('artifactId is required.')
    if (this.screen) {
      try {
        return await this.screen.downloadArtifact(artifactId, { botId, inline, filename })
      } catch (error) {
        if (error?.status === 404) {
          const synced = await this.#ensureArtifactOnGateway(artifactId, botId)
          if (synced?.synced) {
            return this.screen.downloadArtifact(synced.id, { botId: synced.botId, inline, filename })
          }
          if (synced?.buffer) {
            return {
              buffer: synced.buffer,
              mimeType: synced.mimeType,
              filename: filename || synced.filename,
              artifactId: synced.id,
              botId: synced.botId || '',
              sha256: createHash('sha256').update(synced.buffer).digest('hex'),
              size: synced.buffer.byteLength,
              source: 'host-fallback',
            }
          }
        }
        throw error
      }
    }
    const local = await this.#resolveLocalArtifact(artifactId, botId)
    if (!local?.buffer) throw new Error(`Artifact not found: ${artifactId}`)
    return {
      buffer: local.buffer,
      mimeType: local.mimeType,
      filename: filename || local.filename,
      artifactId: local.id,
      botId: local.botId || '',
      sha256: createHash('sha256').update(local.buffer).digest('hex'),
      size: local.buffer.byteLength,
      source: 'host-fallback',
    }
  }

  async deleteArtifact({ artifactId, botId = '' } = {}) {
    if (!artifactId) throw new Error('artifactId is required.')
    let gatewayDeleted = false
    if (this.screen) {
      try {
        const res = await this.screen.deleteArtifact(artifactId, { botId })
        gatewayDeleted = Boolean(res?.deleted)
      } catch (_error) {
        gatewayDeleted = false
      }
    }
    let stateRemoved = false
    await this.store.mutate((state) => {
      if (!Array.isArray(state.artifacts)) return
      const before = state.artifacts.length
      state.artifacts = state.artifacts.filter(item => item && item.id !== artifactId)
      stateRemoved = state.artifacts.length !== before
    })
    return {
      artifactId,
      botId,
      deleted: gatewayDeleted || stateRemoved,
      gatewayDeleted,
      stateRemoved,
    }
  }

  async syncReplyArtifacts({ bot, text, roomId = '', messageId = '', at = '' } = {}) {
    if (!bot || typeof text !== 'string' || !text.includes('<artifact')) return []
    const room = roomId ? this.store.room(roomId) : null
    const extracted = extractXmlArtifacts(text, {
      botId: bot.id,
      botName: bot.name,
      roomId,
      roomName: room?.name || '',
      messageId,
      at: at || new Date().toISOString(),
    })
    const results = []
    for (const item of extracted) {
      try {
        const res = await this.publishArtifact({
          botId: bot.id,
          artifactId: item.id,
          title: item.title,
          filename: item.filename,
          kind: 'artifact',
          type: item.type,
          mimeType: item.mimeType,
          content: item.content,
          roomId,
          roomName: room?.name || '',
          messageId,
        })
        results.push(res.artifact)
      } catch (_error) {
        // non-blocking best-effort sync
      }
    }
    return results
  }

  async syncDeliverables({ room, bot, deliverables = [], messageId = '', at = '' } = {}) {
    if (!room || !Array.isArray(deliverables) || deliverables.length === 0) return []
    const results = []
    for (const filePath of deliverables) {
      const aid = makeDeliverableArtifactId(room.id, filePath)
      try {
        const res = await this.publishArtifact({
          botId: bot?.id || room.completion?.finishedBy || room.memberIds?.[0] || 'default',
          artifactId: aid,
          title: filePath,
          kind: 'deliverable',
          type: 'file',
          sourcePath: filePath,
          roomId: room.id,
          roomName: room.name,
          messageId,
        })
        results.push(res.artifact)
      } catch (_error) {
        // Deliverable may be conceptual or not on disk yet; keep metadata without failing room finish
      }
    }
    return results
  }

  async searchBotMemory(payload) {
    const memory = this.#requireMemory()
    const botId = stringOr(payload.botId)
    const bot = botId ? this.store.bot(botId) : this.store.state.bots[0]
    if (!bot) throw new Error('Select a Bot first.')
    const query = stringOr(payload.query).trim()
    if (query === '') throw new Error('Write a search query first.')
    return memory.searchMemoryForBot(bot, {
      query,
      limit: Number(payload.limit) || 8,
      typeFilter: stringOr(payload.typeFilter),
    })
  }

  async saveSettings(payload) {
    const patch = payload?.settings && typeof payload.settings === 'object' ? payload.settings : payload
    const rf = patch?.responseFormat && typeof patch.responseFormat === 'object' ? patch.responseFormat : null
    const gc = patch?.groupChat && typeof patch.groupChat === 'object' ? patch.groupChat : null
    const sys = patch?.system && typeof patch.system === 'object' ? patch.system : null
    let updated
    await this.store.mutate((state) => {
      state.settings = state.settings ?? defaultSettingsState()
      if (rf) {
        state.settings.responseFormat = {
          ...state.settings.responseFormat,
          ...(rf.enabled !== undefined ? { enabled: rf.enabled === true } : {}),
          ...(rf.extendedMarkdown !== undefined ? { extendedMarkdown: rf.extendedMarkdown === true } : {}),
          ...(rf.diagramsAndMath !== undefined ? { diagramsAndMath: rf.diagramsAndMath === true } : {}),
          ...(rf.artifacts !== undefined ? { artifacts: rf.artifacts === true } : {}),
          ...(rf.structuredCards !== undefined ? { structuredCards: rf.structuredCards === true } : {}),
          ...(rf.multimodal !== undefined ? { multimodal: rf.multimodal === true } : {}),
        }
      }
      if (gc) {
        state.settings.groupChat = {
          ...state.settings.groupChat,
          ...(gc.defaultTokenLimit !== undefined
            ? { defaultTokenLimit: clampInt(gc.defaultTokenLimit, 0, 1_000_000_000, 0) }
            : {}),
          ...(gc.defaultIdleRoundLimit !== undefined
            ? { defaultIdleRoundLimit: clampInt(gc.defaultIdleRoundLimit, 1, 100, 5) }
            : {}),
          ...(gc.enableSoftLock !== undefined ? { enableSoftLock: gc.enableSoftLock === true } : {}),
          ...(gc.enableErrorProbe !== undefined ? { enableErrorProbe: gc.enableErrorProbe === true } : {}),
          ...(gc.autoProgressReview !== undefined ? { autoProgressReview: gc.autoProgressReview === true } : {}),
          ...(gc.showActivityStrip !== undefined ? { showActivityStrip: gc.showActivityStrip === true } : {}),
        }
      }
      if (sys) {
        const currentSys = normalizeSystemSettings(state.settings.system, defaultSettingsState().system)
        state.settings.system = normalizeSystemSettings(sys, currentSys)
      }
      if (patch.routines && typeof patch.routines === 'object') {
        state.settings.routines = normalizeRoutineSettings({
          ...state.settings.routines,
          ...patch.routines,
        })
      }
      if (patch.governance && typeof patch.governance === 'object') {
        const gov = patch.governance
        const curGov = state.settings.governance ?? defaultSettingsState().governance
        state.settings.governance = {
          requireApprovalForBotCrud: gov.requireApprovalForBotCrud !== undefined
            ? gov.requireApprovalForBotCrud === true
            : curGov.requireApprovalForBotCrud !== false,
          defaultDailyTokenLimit: gov.defaultDailyTokenLimit !== undefined
            ? clampInt(gov.defaultDailyTokenLimit, 0, 1_000_000_000, 0)
            : (Number(curGov.defaultDailyTokenLimit) || 0),
          protectExternalWrites: gov.protectExternalWrites !== undefined
            ? gov.protectExternalWrites === true
            : curGov.protectExternalWrites === true,
        }
      }
      if (patch.notifications && typeof patch.notifications === 'object') {
        state.settings.notifications = normalizeNotificationsSettings(
          patch.notifications,
          state.settings.notifications ?? defaultSettingsState().notifications,
        )
      }
      updated = state.settings
    })
    if (sys && this.screen && updated?.system) {
      this.screen.configure({
        gatewayUrl: updated.system.gatewayUrl,
        adminToken: updated.system.adminToken,
      })
      void this.screen.updateSystemConfig(updated.system).catch(() => undefined)
    }
    return { settings: updated }
  }

  async readBotFiles(payload) {
    const botId = stringOr(payload.botId)
    const bot = this.store.bot(botId)
    if (!bot) throw new Error('Unknown Bot.')
    await this.store.ensureBotDir(bot)
    const [soul, memoryMd] = await Promise.all([
      readTextFile(join(bot.dir, 'SOUL.md'), ''),
      readTextFile(join(bot.dir, 'MEMORY.md'), ''),
    ])
    return { botId: bot.id, dir: bot.dir, soul, memoryMd }
  }

  async saveBotFiles(payload) {
    const botId = stringOr(payload.botId)
    const bot = this.store.bot(botId)
    if (!bot) throw new Error('Unknown Bot.')
    await this.store.ensureBotDir(bot)
    if (typeof payload.soul === 'string') {
      await writeTextFile(join(bot.dir, 'SOUL.md'), payload.soul)
    }
    if (typeof payload.memoryMd === 'string') {
      await writeTextFile(join(bot.dir, 'MEMORY.md'), payload.memoryMd)
    }
    if (typeof payload.instructions === 'string') {
      await this.store.mutate((state) => {
        const stored = state.bots.find(item => item.id === bot.id)
        if (stored) {
          stored.instructions = payload.instructions
          stored.updatedAt = new Date().toISOString()
        }
      })
    }
    return { ok: true, botId: bot.id }
  }

  /**
   * Deterministic prompt audit for the Settings panel: what this Bot's persona is
   * missing before it ever runs a turn (role, audience, stop line, answer shape).
   * Audits the on-screen draft when one is supplied, so the panel reacts while typing.
   */
  async auditPrompt(payload) {
    const botId = stringOr(payload?.botId)
    const bot = this.store.bot(botId)
    if (!bot) throw new Error('Unknown Bot.')
    const draft = payload?.draft && typeof payload.draft === 'object' ? payload.draft : {}
    const spec = botPromptSpec({ ...bot, ...draft }, { workspace: bot.dir })
    return { botId: bot.id, audit: auditBotPrompt(spec) }
  }

  /** The exact persona assembly a live Agent receives (Settings preview, no side effects). */
  async previewPrompt(payload) {
    const botId = stringOr(payload?.botId)
    const bot = this.store.bot(botId)
    if (!bot) throw new Error('Unknown Bot.')
    const roomId = stringOr(payload?.roomId)
    return personaPreview(this.store, bot, this.store.state, {
      kind: roomId === '' ? 'primary' : 'room',
      roomId,
    })
  }

  /** Routine prompt audit: is this unattended instruction self-contained and bounded? */
  async auditRoutine(payload) {
    const routineId = stringOr(payload?.routineId)
    const stored = routineId === '' ? undefined : this.store.routine(routineId)
    const draft = payload?.draft && typeof payload.draft === 'object' ? payload.draft : {}
    const routine = stored ? { ...stored, ...draft } : draft
    return { routineId, audit: auditRoutinePrompt(routine) }
  }

  async readLogs(payload) {
    const limit = clampInt(payload?.limit, 10, 200, 60)
    const roomId = stringOr(payload?.roomId)
    const rooms = roomId
      ? [this.store.room(roomId)].filter(Boolean)
      : (this.store.state.rooms ?? [])
    const entries = []
    for (const room of rooms) {
      for (const act of (room.activity ?? []).slice(-limit)) {
        entries.push({
          roomId: room.id,
          roomName: room.name,
          ...act,
        })
      }
    }
    entries.sort((a, b) => Date.parse(b.at || 0) - Date.parse(a.at || 0))
    return { entries: entries.slice(0, limit) }
  }

  async saveBot(payload) {
    const draft = payload?.draft ?? {}
    const botId = stringOr(payload.botId)
    const existing = botId === '' ? undefined : this.store.bot(botId)
    if (botId !== '' && !existing) throw new Error('Unknown Bot.')
    const name = typeof draft.name === 'string'
      ? draft.name.trim()
      : (existing?.name ?? '').trim()
    if (name === '') throw new Error('Give the Bot a name.')
    const requestedSection = typeof draft.sectionId === 'string' && draft.sectionId.trim() !== ''
      ? draft.sectionId.trim()
      : (existing?.sectionId || 'general')
    const sectionId = this.store.section(requestedSection) ? requestedSection : 'general'
    // Every newly created Bot starts on the DSH default model; subsequent edits
    // (including switching from the chat composer) can pin or clear its model.
    let model = { provider: '', model: '', reasoningEffort: '' }
    if (existing) {
      const draftModel = draft?.model && typeof draft.model === 'object' ? draft.model : undefined
      const nextProvider = stringOr(draftModel?.provider, existing?.model?.provider ?? '').trim()
      const nextModelId = stringOr(draftModel?.model, existing?.model?.model ?? '').trim()
      const modelChanged = Boolean(
        draftModel && (
          nextProvider !== (existing?.model?.provider ?? '').trim()
          || nextModelId !== (existing?.model?.model ?? '').trim()
        ),
      )
      const nextEffort = typeof draftModel?.reasoningEffort === 'string'
        ? draftModel.reasoningEffort.trim()
        : (modelChanged ? '' : (existing?.model?.reasoningEffort ?? '').trim())
      model = {
        provider: nextProvider,
        model: nextModelId,
        reasoningEffort: nextProvider === '' && nextModelId === '' ? '' : nextEffort,
      }
      if ((model.provider === '') !== (model.model === '')) {
        throw new Error('Choose both a provider and a model, or leave both empty for the DSH default.')
      }
    }
    let resolvedApproval
    if (draft.permissionPreset !== undefined && draft.permissionPreset !== '') {
      const presetKey = String(draft.permissionPreset).trim()
      if (!PERMISSION_PRESETS.includes(presetKey)) {
        throw new Error(`Unknown permission preset "${presetKey}".`)
      }
      resolvedApproval = APPROVAL_FOR_PRESET[presetKey]
    } else if (APPROVAL_POLICIES.includes(draft.approvalPolicy)) {
      resolvedApproval = draft.approvalPolicy
    }
    const prevApproval = existing?.approvalPolicy ?? 'ask'
    const tools = {
      allow: Array.isArray(draft?.tools?.allow)
        ? [...new Set(draft.tools.allow.filter(item => typeof item === 'string' && item !== ''))]
        : (existing?.tools.allow ?? []),
      deny: Array.isArray(draft?.tools?.deny)
        ? [...new Set(draft.tools.deny.filter(item => typeof item === 'string' && item !== ''))]
        : (existing?.tools.deny ?? []),
    }

    let created
    await this.store.mutate((state) => {
      const now = new Date().toISOString()
      if (existing) {
        if (state.bots.some(bot => bot.id !== existing.id && bot.name.toLowerCase() === name.toLowerCase())) {
          throw new Error(`A Bot named "${name}" already exists.`)
        }
        const prevColor = existing.color
        const prevAvatar = existing.avatar && typeof existing.avatar === 'object'
          ? existing.avatar
          : deterministicAvatar(existing.id, prevColor)
        existing.name = name
        existing.role = stringOr(draft.role, existing.role)
        existing.instructions = stringOr(draft.instructions, existing.instructions)
        existing.audience = stringOr(draft.audience, existing.audience ?? '')
        existing.outputContract = stringOr(draft.outputContract, existing.outputContract ?? '')
        existing.escalation = stringOr(draft.escalation, existing.escalation ?? '')
        existing.handoff = stringOr(draft.handoff, existing.handoff ?? '')
        const nextColorInput = typeof draft.color === 'string' && draft.color.trim() !== ''
          ? draft.color.trim()
          : existing.color
        if (draft.avatarRandom === true || draft?.avatar?.mode === 'random' || draft?.avatar?.random === true) {
          const picked = randomAvatar({
            existingBots: state.bots.filter(item => item.id !== existing.id),
          })
          existing.avatar = picked
          existing.color = picked.color
        } else if (hasExplicitAvatar(draft.avatar)) {
          const fallbackForEdit = {
            ...prevAvatar,
            ...(normalizeHex(nextColorInput) ? { color: normalizeHex(nextColorInput) } : {}),
          }
          existing.avatar = normalizeAvatar(draft.avatar, { fallback: fallbackForEdit, strict: true })
          existing.color = existing.avatar.color
        } else {
          existing.color = nextColorInput
          if (nextColorInput !== prevColor && normalizeHex(nextColorInput)) {
            existing.avatar = normalizeAvatar(
              { ...prevAvatar, color: nextColorInput },
              { fallback: prevAvatar, strict: false },
            )
          } else {
            existing.avatar = prevAvatar
          }
        }
        existing.sectionId = sectionId
        if (typeof draft.hidden === 'boolean') existing.hidden = draft.hidden
        if (typeof draft.pinned === 'boolean') existing.pinned = draft.pinned
        if (typeof draft.unread === 'boolean') existing.unread = draft.unread
        existing.order = Number.isFinite(draft.order) ? draft.order : existing.order
        existing.model = model
        existing.tools = tools
        existing.approvalPolicy = resolvedApproval ?? existing.approvalPolicy
        if (draft.permissionRole === 'admin' || draft.permissionRole === 'worker') {
          existing.permissionRole = draft.permissionRole
        }
        if (draft.dailyTokenLimit !== undefined) {
          existing.dailyTokenLimit = clampInt(draft.dailyTokenLimit, 0, 1_000_000_000, 0)
        }
        if (Array.isArray(draft.disabledSkills)) {
          existing.disabledSkills = [...new Set(draft.disabledSkills.filter(s => typeof s === 'string' && s.trim() !== '').map(s => s.trim()))].sort()
        }
        existing.updatedAt = now
        return
      }
      if (state.bots.some(bot => bot.name.toLowerCase() === name.toLowerCase())) {
        throw new Error(`A Bot named "${name}" already exists.`)
      }
      const draftColorHex = typeof draft.color === 'string' ? normalizeHex(draft.color) : null
      let avatar
      if (hasExplicitAvatar(draft.avatar)) {
        const randBase = randomAvatar({
          existingBots: state.bots,
          preferredColor: draftColorHex || '',
        })
        avatar = normalizeAvatar(draft.avatar, { fallback: randBase, strict: true })
      } else {
        const preferredColor = draft.avatarRandom === true ? '' : (draftColorHex || '')
        avatar = randomAvatar({
          existingBots: state.bots,
          preferredColor,
        })
      }
      created = {
        id: newId('bot'),
        name,
        role: stringOr(draft.role),
        instructions: stringOr(draft.instructions),
        audience: stringOr(draft.audience),
        outputContract: stringOr(draft.outputContract),
        escalation: stringOr(draft.escalation),
        handoff: stringOr(draft.handoff),
        color: avatar.color,
        avatar,
        sectionId,
        hidden: draft.hidden === true,
        pinned: draft.pinned === true,
        unread: draft.unread === true,
        builtin: draft.builtin === CHIEF_BUILTIN ? CHIEF_BUILTIN : '',
        order: Number.isFinite(draft.order) ? draft.order : state.bots.length,
        dir: '',
        sessionId: '',
        model,
        tools,
        approvalPolicy: resolvedApproval ?? 'ask',
        permissionRole: draft.permissionRole === 'admin' ? 'admin' : 'worker',
        dailyTokenLimit: clampInt(draft.dailyTokenLimit, 0, 1_000_000_000, 0),
        tokenUsage: { day: '', tokens: 0, history: [] },
        disabledSkills: Array.isArray(draft.disabledSkills)
          ? [...new Set(draft.disabledSkills.filter(s => typeof s === 'string' && s.trim() !== '').map(s => s.trim()))].sort()
          : [],
        skills: [],
        createdAt: now,
      }
      state.bots.push(created)
    })
    const bot = existing ?? created
    const dir = await this.store.ensureBotDir(bot)
    await this.store.mutate((state) => {
      const target = state.bots.find(item => item.id === bot.id)
      if (target && !target.dir) target.dir = dir
    })
    const liveBot = this.store.bot(bot.id) ?? bot
    if (liveBot.sessionId === '') {
      try {
        await this.dispatcher.ensureSession(liveBot)
      } catch (error) {
        this.logger?.warn?.(`botmode: could not open a Session for ${liveBot.name}: ${String(error)}`)
      }
    }
    await this.syncAll()
    const finalBot = this.store.bot(bot.id) ?? liveBot
    // Hot-sync the resolved model & permission sandbox mode onto an already live primary
    // Session so UI/RPC reads and sandbox confinement match the saved Bot immediately.
    if (finalBot.sessionId) {
      try {
        const controller = this.ctx?.get?.('sessionController')
        const resolved = await controller?.resolveAgent?.(finalBot.sessionId)
        const selection = resolveBotSelection(this.ctx, finalBot)
        if (resolved?.agent?.model && selection) {
          const cur = resolved.agent.model.current?.()
          const same = cur
            && cur.provider === selection.provider
            && cur.model === selection.model
            && (cur.reasoningEffort ?? '') === (selection.reasoningEffort ?? '')
          if (!same) resolved.agent.model.select(selection)
        }
        const permissionChanged = !existing || finalBot.approvalPolicy !== prevApproval
        if (permissionChanged && resolved?.agent?.session && typeof resolved.agent.session.append === 'function') {
          const targetSandbox = SANDBOX_FOR_APPROVAL[finalBot.approvalPolicy] || 'workspace-write'
          try {
            resolved.agent.session.append('sandbox/mode', { mode: targetSandbox })
          } catch (_err) { /* session log may not be writable in tests */ }
        }
      } catch (_error) { /* best effort; Dispatcher.#applyModel enforces on next turn */ }
    }
    await seedInitialMemoryHub(this.memory, this.store, finalBot).catch(() => undefined)
    void this.screen?.syncAvatar?.(finalBot.id, finalBot.avatar).catch(() => undefined)
    return { botId: finalBot.id, bot: finalBot }
  }

  async saveBotAvatar(payload) {
    const botId = stringOr(payload?.botId).trim()
    const bot = this.store.bot(botId)
    if (!bot) throw new Error('Unknown Bot.')
    const rawAvatar = payload?.avatar && typeof payload.avatar === 'object' ? payload.avatar : payload
    if (!rawAvatar || typeof rawAvatar !== 'object') {
      throw new Error('Provide an avatar object.')
    }
    let updatedAvatar
    await this.store.mutate((state) => {
      const target = state.bots.find(item => item.id === botId)
      if (!target) throw new Error('Unknown Bot.')
      const base = target.avatar && typeof target.avatar === 'object'
        ? target.avatar
        : deterministicAvatar(target.id, target.color)
      updatedAvatar = normalizeAvatar(rawAvatar, { fallback: base, strict: true })
      target.avatar = updatedAvatar
      target.color = updatedAvatar.color
      target.updatedAt = new Date().toISOString()
    })
    const refreshed = this.store.bot(botId)
    await this.syncAll()
    void this.screen?.syncAvatar?.(botId, updatedAvatar).catch(() => undefined)
    return { botId, avatar: updatedAvatar, bot: refreshed }
  }

  async randomizeBotAvatar(payload) {
    const botId = stringOr(payload?.botId).trim()
    const bot = this.store.bot(botId)
    if (!bot) throw new Error('Unknown Bot.')
    let nextAvatar
    await this.store.mutate((state) => {
      const target = state.bots.find(item => item.id === botId)
      if (!target) throw new Error('Unknown Bot.')
      nextAvatar = randomAvatar({
        existingBots: state.bots.filter(item => item.id !== botId),
      })
      target.avatar = nextAvatar
      target.color = nextAvatar.color
      target.updatedAt = new Date().toISOString()
    })
    const refreshed = this.store.bot(botId)
    await this.syncAll()
    void this.screen?.syncAvatar?.(botId, nextAvatar).catch(() => undefined)
    return { botId, avatar: nextAvatar, bot: refreshed }
  }

  async deleteBot(payload) {
    const botId = stringOr(payload.botId)
    const bot = this.store.bot(botId)
    if (!bot) throw new Error('Unknown Bot.')
    const dismissingChief = bot.builtin === CHIEF_BUILTIN
    this.dispatcher.cancel(botId)
    // Also cancel any live hidden Group Room sessions & pending approvals owned by this Bot.
    for (const room of this.store.state.rooms) {
      const sid = room.memberSessions?.[botId]
      if (sid) this.dispatcher.cancelSession?.(sid)
    }
    this.approvals?.cancelForBot?.(botId)
    await this.routines?.removeForBot?.(botId).catch(() => undefined)
    await this.store.mutate((state) => {
      state.bots = state.bots.filter(item => item.id !== botId)
      state.routines = state.routines.filter(routine => routine.botId !== botId)
      if (Array.isArray(state.routineNotices)) {
        state.routineNotices = state.routineNotices.filter(item => item.botId !== botId)
      }
      for (const room of state.rooms) {
        room.memberIds = room.memberIds.filter(id => id !== botId)
        if (room.memberSessions) delete room.memberSessions[botId]
        if (room.watermarks) delete room.watermarks[botId]
        for (const task of room.subtasks ?? []) {
          if (task.ownerBotId === botId && task.status === 'in_progress') {
            task.status = 'released'
            task.updatedAt = new Date().toISOString()
          }
        }
      }
    })
    await this.store.removeBotDir(bot)
    await this.memory?.purgeBot?.(botId)
    await this.screen?.purge?.(botId)
    if (dismissingChief) {
      await this.store.mutate((state) => {
        state.settings = { ...(state.settings || {}), builtinChiefDismissed: true }
      })
    }
    await this.syncAll()
    return { botId }
  }

  async dispatchBot(payload) {
    const botId = stringOr(payload.botId)
    const text = stringOr(payload.text).trim()
    const chatId = stringOr(payload.chatId).trim()
    const rawMode = stringOr(payload.mode || payload.deliveryMode).trim().toLowerCase()
    const mode = rawMode === 'steer' ? 'steer' : 'queue'
    const requestId = stringOr(payload.requestId || payload.rpcId).trim()
    const requestedSource = stringOr(payload.source || payload.origin).trim().toLowerCase()
    // Default to `chat` for interactive UI / companion app chat messages, while preserving
    // explicit non-interactive sources (e.g. `webapp`, `web_app`, `background`, `proactive`,
    // `webhook`, `routine`, `service`) so Rules 2 & 3 enforce takeover boundaries accurately.
    const source = requestedSource || 'chat'
    const images = Array.isArray(payload.images)
      ? payload.images.filter(image => image && typeof image === 'object'
        && typeof image.attachmentId === 'string' && image.attachmentId !== ''
        && typeof image.mediaType === 'string' && IMAGE_TYPES.has(image.mediaType)).slice(0, 20)
      : []
    const files = Array.isArray(payload.files)
      ? payload.files.filter(file => file && typeof file === 'object'
        && typeof file.attachmentId === 'string' && file.attachmentId !== ''
        && typeof file.name === 'string' && file.name.trim() !== ''
        && Number.isFinite(Number(file.bytes))).slice(0, 20).map(file => ({
        attachmentId: file.attachmentId,
        name: file.name.trim(),
        bytes: Number(file.bytes) || 0,
      }))
      : []
    if (text === '' && images.length === 0 && files.length === 0) throw new Error('Write a message or attach a file first.')
    // Older clients send only { attachmentId, mediaType }. The DSH attachment store
    // verifies every reference field, so a partial reference reads as
    // ATTACHMENT_CORRUPT and poisons the Session for good — recover the missing
    // fields from the content-addressed object before the message is written.
    const attachments = this.ctx.get('attachments')
    const ready = []
    for (const image of images) {
      const completed = await completeImageRef(attachments, image)
      if (!isCompleteImageRef(completed)) {
        throw new Error('The image reference is incomplete. Upload the image again.')
      }
      ready.push(completed)
    }
    const deliver = typeof this.dispatcher.deliverLive === 'function'
      ? await this.dispatcher.deliverLive(botId, text, {
        source,
        mode,
        ...(requestId ? { requestId } : {}),
        images: ready,
        files,
        ...(chatId ? { chatId } : {}),
      })
      : this.dispatcher.dispatch(botId, text, {
        source,
        mode,
        ...(requestId ? { requestId } : {}),
        images: ready,
        files,
        ...(chatId ? { chatId } : {}),
      })
    if (!deliver.ok) throw new Error(deliver.error ?? 'dispatch failed')
    return deliver
  }

  /** Create a child chat slot for a Bot. Its Session is created lazily on first message. */
  async createChat(payload) {
    const botId = stringOr(payload.botId).trim()
    const title = stringOr(payload.title).trim().slice(0, 120)
    const bot = this.store.bot(botId)
    if (!bot) throw new Error('unknown bot')
    const chatId = newId('chat')
    const at = new Date().toISOString()
    await this.store.mutate((state) => {
      const stored = state.bots.find(item => item.id === botId)
      if (!stored) return
      stored.chats = Array.isArray(stored.chats) ? stored.chats : []
      stored.chats.push({
        id: chatId, kind: 'child', title, sessionId: '',
        createdAt: at, updatedAt: at, archived: false,
      })
    })
    return { ok: true, chatId, chat: { id: chatId, kind: 'child', title, sessionId: '', createdAt: at } }
  }

  async #resolveChat(botId, chatId) {
    const bot = this.store.bot(botId)
    if (!bot) throw new Error('unknown bot')
    if (chatId === 'primary') {
      return { chat: { id: 'primary', kind: 'primary', title: bot.name, sessionId: bot.sessionId }, bot }
    }
    const slot = this.store.chat(botId, chatId)
    if (!slot || slot.kind !== 'child') throw new Error('unknown chat')
    return { chat: slot, bot }
  }

  async renameChat(payload) {
    const botId = stringOr(payload.botId).trim()
    const chatId = stringOr(payload.chatId).trim()
    const title = stringOr(payload.title).trim().slice(0, 120)
    if (chatId === 'primary') throw new Error('The primary chat cannot be renamed here.')
    const { chat } = await this.#resolveChat(botId, chatId)
    await this.store.mutate((state) => {
      const stored = state.bots.find(item => item.id === botId)
      const slot = stored?.chats?.find(c => c && c.id === chatId)
      if (slot) { slot.title = title; slot.updatedAt = new Date().toISOString() }
    })
    return { ok: true, chat: { ...chat, title } }
  }

  /**
   * Archive (or delete) a chat's transcript and rotate its slot to a fresh
   * Session id. Bot memory, SOUL.md and MEMORY.md are never touched.
   */
  async #clearChat(payload, mode) {
    const botId = stringOr(payload.botId).trim()
    const chatId = stringOr(payload.chatId).trim() || 'primary'
    const { chat } = await this.#resolveChat(botId, chatId)
    const sessionId = chat.sessionId
    const archiveRoot = this.store.archivesRoot
    const act = mode === 'archive' ? archiveChatContent : deleteChatContent
    const result = await act({
      archiveRoot, botId, chatId, sessionId,
      title: chat.title || '',
    })
    // Cancel any live turn writing into the old Session before rotating.
    if (sessionId) {
      try { this.dispatcher.cancelSession?.(sessionId) } catch (_error) { /* best effort */ }
    }
    await this.store.mutate((state) => {
      const stored = state.bots.find(item => item.id === botId)
      if (!stored) return
      const at = new Date().toISOString()
      if (chatId === 'primary') {
        stored.sessionId = '' // next dispatch lazily creates a fresh Session
        const primary = stored.chats?.find(c => c && c.kind === 'primary')
        if (primary) { primary.sessionId = ''; primary.updatedAt = at }
      } else {
        const slot = stored.chats?.find(c => c && c.id === chatId)
        if (slot) { slot.sessionId = ''; slot.updatedAt = at }
      }
    })
    return {
      ok: true, botId, chatId, mode,
      clearedSessionId: sessionId,
      archivedCount: result.count,
      archivePath: result.archivePath,
      ...(result.removedDirs ? { removedDirs: result.removedDirs } : {}),
    }
  }

  async archiveChat(payload) { return this.#clearChat(payload, 'archive') }

  async deleteChat(payload) { return this.#clearChat(payload, 'delete') }

  async removeChatArchive(payload) {
    const botId = stringOr(payload.botId).trim()
    const chatId = stringOr(payload.chatId).trim() || 'primary'
    const stamp = stringOr(payload.stamp).trim()
    await deleteChatArchive({ archiveRoot: this.store.archivesRoot, botId, chatId, stamp })
    return { ok: true }
  }

  async stopBot(payload) {
    const result = this.dispatcher.cancel(stringOr(payload.botId))
    if (!result.ok) throw new Error(result.error ?? 'nothing to stop')
    return result
  }

  async syncAll() {
    await this.store.load()
    for (const bot of this.store.state.bots) {
      await syncBotFiles(this.store, bot, this.store.state).catch((error) => {
        this.logger?.warn?.(`botmode: identity files for ${bot.name} failed: ${String(error)}`)
      })
    }
    await syncTeamFiles(this.store, this.store.state)
  }

  async saveSection(payload) {
    const name = stringOr(payload?.name).trim()
    if (name === '') throw new Error('Give the Section a name.')
    const sectionId = stringOr(payload?.sectionId).trim()
    let saved
    await this.store.mutate((state) => {
      if (!Array.isArray(state.sections) || state.sections.length === 0) {
        state.sections = [{ id: 'general', name: 'General', nameZh: '常规', order: 0 }]
      }
      if (sectionId !== '') {
        if (sectionId === 'general') throw new Error('The General Section cannot be renamed.')
        const section = state.sections.find(item => item.id === sectionId)
        if (!section) throw new Error('Unknown Section.')
        section.name = name
        section.nameZh = stringOr(payload?.nameZh, name).trim() || name
        saved = { ...section }
        return
      }
      const id = newId('sec')
      saved = {
        id,
        name,
        nameZh: stringOr(payload?.nameZh, name).trim() || name,
        order: state.sections.length,
      }
      state.sections.push(saved)
    })
    return saved
  }

  async deleteSection(payload) {
    const sectionId = stringOr(payload.sectionId)
    if (sectionId === 'general') throw new Error('The General Section cannot be removed.')
    await this.store.mutate((state) => {
      state.sections = state.sections.filter(section => section.id !== sectionId)
      for (const bot of state.bots) {
        if (bot.sectionId === sectionId) bot.sectionId = 'general'
      }
    })
    return { sectionId }
  }

  previewCron(expression) {
    const next = nextCronTime(expression, new Date())
    return next ? next.toISOString() : undefined
  }
}

export { PREFIX }
