/**
 * Bot mode for DeepSeek Harness — Host half.
 *
 * Adds a Bot roster with real identity isolation, a loop-guarded teammate
 * messaging tool, Hermes-style Group Rooms (deterministic state machine +
 * isolated per-member hidden sessions + watermarks + (pass) convergence +
 * epoch supersession), Host-level persistent Routines, and a pluggable global
 * Memory Hub (built-in `memory_tencentdb`, `local_sqlite`, `builtin`, plus
 * downloadable third-party memory plugins).
 *
 * State lives under `$DSH_HOME/botmode/`:
 *   state.json                 roster, Sections, Rooms, Routines, Memory Hub config
 *   rooms/<roomId>.jsonl       append-only Group Room event logs
 *   memory-plugins/<id>/       downloaded external memory provider plugins
 *   memory-data/               local SQLite memory databases
 *   bots/<slug>-<id>/          one directory per Bot
 *     bot.json  SOUL.md  MEMORY.md  .dsh/skills/team/SKILL.md
 */
import { homedir } from 'node:os'
import { isAbsolute, join, relative, resolve } from 'node:path'
import net from 'node:net'
import { randomBytes } from 'node:crypto'
import { BotStore } from './modules/settings/store.js'
import { Dispatcher } from './modules/bot-core/runtime/dispatch.js'
import { Rooms } from './modules/bot-core/rooms/rooms.js'
import { Routines } from './modules/scheduler/routines.js'
import { BotApi, PREFIX } from './modules/api/index.js'
import { listHomeDirectory, resolveHomeRoot } from './modules/bot-core/runtime/home-files.js'
import { Approvals } from './modules/bot-core/security/approvals.js'
import { MemoryManager } from './modules/bot-core/memory/manager.js'
import { MemoryReflector } from './modules/bot-core/memory/reflection.js'
import { BotMcpRegistry } from './modules/bot-core/mcp/mcp.js'
import { ensureBuiltinCuaMcp } from './modules/bot-core/mcp/cua.js'
import { ConnectorManager } from './modules/bot-core/connectors/manager.js'
import { NotificationHub, WebhookManager } from './modules/settings/channels.js'
import { personaBlock, seedInitialMemoryHub, syncBotFiles, syncTeamFiles } from './modules/bot-core/persona/persona.js'
import { botModelCatalog, modelAcceptsImages, resolveBotSelection } from './modules/bot-core/persona/models.js'
import { checkRoomWriteSoftLock, extractMutatedPathsFromTool } from './modules/bot-core/rooms/room-locks.js'
import { ScreenBridge } from './modules/virtual-screen/host/screen.js'
import { HostScreenBridge } from './modules/host-screen/host/bridge.js'
import { isAndroidAppRuntime } from './modules/virtual-screen/host/android-native.js'
import { BotTerminalManager } from './modules/terminal/host.js'
import {
  InterventionTracker,
  evaluateTakeoverRequest,
  formatTakeoverCard,
  isBrowserOrScreenToolCall,
  isCaptchaOrChallengeQuestion,
} from './modules/virtual-screen/host/intervention-policy.js'
import { buildVaultTools } from './modules/bot-core/security/vault-card.js'
import {
  createBotScopedSkillTool,
  installPurgeHungGuard,
  installSessionAndWorkspaceIsolation,
  isBotSession,
  isNormalModeOnlyTool,
  isolateBotPreStepMessages,
  registerBotSkillsForNormalMode,
  sanitizeBotAssembly,
  wrapBotAgentStep,
} from './modules/bot-core/persona/isolation.js'

export const name = 'botmode'
export const inject = ['commands', 'tools']

const MEMORY_TOOLS = [
  'memory_search',
  'memory_conversation_search',
  'memory_read_scene',
  'memory_save',
  'memory_tencentdb_memory_search',
  'memory_tencentdb_conversation_search',
  'memory_tencentdb_read_scene',
]
const SCREEN_TOOLS = [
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
]
const SYSTEM_TOOLS = ['system_info']
const ARTIFACT_TOOLS = ['publish_artifact', 'home_file_download']
const CONNECTOR_TOOLS = ['connector_list', 'connector_call']
const ORCHESTRATION_TOOLS = ['bot_manage', 'room_manage']
const ROOM_COORDINATION_TOOLS = ['claim_subtask', 'room_task_progress', 'room_finish_task']
const DEFAULT_PRIMARY_TOOLS = ['message_agent', 'bot_team', 'scheduled_tasks', ...ORCHESTRATION_TOOLS, ...MEMORY_TOOLS, ...SCREEN_TOOLS, ...SYSTEM_TOOLS, ...ARTIFACT_TOOLS, ...CONNECTOR_TOOLS]
const DEFAULT_ROOM_TOOLS = ['bot_team', ...ROOM_COORDINATION_TOOLS, ...MEMORY_TOOLS, ...SCREEN_TOOLS, ...SYSTEM_TOOLS, ...ARTIFACT_TOOLS, ...CONNECTOR_TOOLS]
export const ALL_BOT_SCOPED_TOOLS = [
  'message_agent',
  'bot_team',
  'scheduled_tasks',
  ...ORCHESTRATION_TOOLS,
  ...ROOM_COORDINATION_TOOLS,
  ...MEMORY_TOOLS,
  ...SCREEN_TOOLS,
  ...SYSTEM_TOOLS,
  ...ARTIFACT_TOOLS,
  ...CONNECTOR_TOOLS,
]
const BOT_SCOPED_TOOL_SET = new Set(ALL_BOT_SCOPED_TOOLS)

const sessionIdOf = (agent) => {
  try {
    return agent?.session?.id ?? agent?.session?.header?.id
  } catch (_error) {
    return undefined
  }
}

const sessionCwdOf = (agent) => {
  try {
    return agent?.cwd ?? agent?.session?.header?.cwd ?? ''
  } catch (_error) {
    return ''
  }
}

/**
 * 虚拟屏 WebSocket 反向代理：浏览器/远程 App → DSH webServer(/botmode/api/screen/ws)
 * → BotScreen Python 网关(/ws/screens/<bot>/stream)。
 *
 * 设计要点：
 * - 复用 DSH connection 的 Host/Origin + signed-cookie 鉴权（与 HTTP API 同一道 fence）；
 * - 上游用 ScreenBridge 持有的 adminToken 以 admin 身份订阅，无需客户端另拿 human token；
 * - 拿到 upgrade 请求后手写 WS 握手，随后 socket 双向 pipe，插件不解析帧、零拷贝转发；
 * - 上游不可达时回 502，不半开悬挂。
 */
async function handleScreenWsUpgrade({ req, socket, head, screen, connection, peer, logger }) {
  const refuse = (status, text) => {
    try {
      socket.write(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`)
      socket.destroy()
    } catch { /* socket already gone */ }
  }
  try {
    // 1) 同一道浏览器鉴权：DSH 0.3+ 由 WebServer 准入并传入 Peer；
    //    旧版或直接调用时回退到 connection 的 requestRejection / admit。
    if (peer === undefined && connection) {
      let rejection
      if (typeof connection.requestRejection === 'function') rejection = connection.requestRejection(req)
      else if (typeof connection.admit === 'function') {
        const admission = connection.admit(req)
        rejection = admission && typeof admission === 'object' ? admission.rejection : undefined
      }
      if (rejection !== undefined) { refuse(rejection === 401 ? 401 : 403, rejection === 401 ? 'Unauthorized' : 'Forbidden'); return }
    }
    if (!screen) { refuse(503, 'Service Unavailable'); return }

    const url = new URL(req.url || '/', 'http://localhost')
    const botId = String(url.searchParams.get('botId') || '')
    if (!botId) { refuse(400, 'Bad Request'); return }

    // 2) 确保网关与屏已就绪（复用现有 ensure；内部有去重与自动拉起）
    try { await screen.ensure(botId) } catch (err) {
      logger?.warn?.(`botmode: screen ws ensure failed: ${err?.message || err}`)
      refuse(503, 'Service Unavailable'); return
    }

    // 3) 解析上游 Python 网关地址（必须沿用客户端 Sec-WebSocket-Key，使上游 101 响应中的 Sec-WebSocket-Accept 与客户端校验一致；
    //    且不转发 Sec-WebSocket-Extensions，避免客户端与上游协商 permessage-deflate 状态不一致）
    const clientWsKey = String(req.headers?.['sec-websocket-key'] || '').trim()
    if (!clientWsKey) { refuse(400, 'Bad Request'); return }
    const gw = new URL(screen.gatewayUrl || 'http://127.0.0.1:6200')
    const upstreamHost = gw.hostname || '127.0.0.1'
    const upstreamPort = Number(gw.port || 6200)
    const fmt = url.searchParams.get('fmt') === 'jpeg' ? 'jpeg' : 'webp'
    const upstreamPath = `/ws/screens/${encodeURIComponent(botId)}/stream?fmt=${fmt}&bin=1`
    const auth = screen.adminToken ? `X-Admin-Token: ${screen.adminToken}\r\n` : ''
    const handshake =
      `GET ${upstreamPath} HTTP/1.1\r\n` +
      `Host: ${upstreamHost}:${upstreamPort}\r\n` +
      `Upgrade: websocket\r\nConnection: Upgrade\r\n` +
      `Sec-WebSocket-Key: ${clientWsKey}\r\nSec-WebSocket-Version: 13\r\n` +
      auth + '\r\n'

    // 4) 连上游；握手成功后把已读到的 head 与后续字节全部透传
    const upstream = net.connect(upstreamPort, upstreamHost)
    let handshaken = false
    let buf = Buffer.alloc(0)
    const finish = () => { try { socket.destroy() } catch {}; try { upstream.destroy() } catch {} }

    socket.setNoDelay?.(true)
    upstream.on('connect', () => {
      upstream.setNoDelay?.(true)
      upstream.write(handshake)
    })
    upstream.on('data', (chunk) => {
      if (!handshaken) {
        buf = Buffer.concat([buf, chunk])
        const idx = buf.indexOf('\r\n\r\n')
        if (idx < 0) return
        const header = buf.subarray(0, idx).toString('latin1')
        if (!/^HTTP\/1\.1 101/s.test(header)) {
          logger?.warn?.(`botmode: screen ws upstream handshake failed: ${header.split('\r\n')[0]}`)
          refuse(502, 'Bad Gateway'); upstream.destroy(); return
        }
        handshaken = true
        // 101 响应头原样回给客户端，随后是可能已随包到达的帧数据
        socket.write(buf.subarray(0, idx + 4))
        const rest = buf.subarray(idx + 4)
        buf = Buffer.alloc(0)
        if (rest.length) socket.write(rest)
        if (head && head.length) upstream.write(head)
        socket.pipe(upstream)
      } else {
        socket.write(chunk)
      }
    })
    upstream.on('error', (err) => { if (!handshaken) refuse(502, 'Bad Gateway'); logger?.warn?.(`botmode: screen ws upstream error: ${err?.message || err}`); finish() })
    upstream.on('close', () => { try { socket.end() } catch {} })
    socket.on('error', () => finish())
    socket.on('close', () => finish())
  } catch (err) {
    logger?.warn?.(`botmode: screen ws upgrade error: ${err?.message || err}`)
    refuse(500, 'Internal Server Error')
  }
}

export function apply(ctx) {
  const logger = ctx.logger
  const home = process.env.DSH_HOME && process.env.DSH_HOME !== ''
    ? process.env.DSH_HOME
    : join(homedir(), '.dsh')
  const store = new BotStore(join(home, 'botmode'))
  const memory = new MemoryManager(store, logger)
  const mcp = new BotMcpRegistry(ctx, store, logger)
  const connectors = new ConnectorManager({ store, logger })
  const dispatcher = new Dispatcher(
    ctx,
    store,
    logger,
    (agent, bot, meta) => configureAgent(agent, bot, meta),
    memory,
  )
  const memoryReflector = new MemoryReflector({ ctx, store, memory, logger })
  dispatcher.setMemoryReflector(memoryReflector)
  memory.setReflectionStatusProvider(() => memoryReflector.publicSummary())
  const approvals = new Approvals(store, logger)
  const interventionTracker = new InterventionTracker()
  dispatcher.setInterventionTracker(interventionTracker)
  const screen = new ScreenBridge({ approvals, interventionTracker, logger, logDir: store.root })
  let apiRef = null
  const hostScreen = new HostScreenBridge({
    store,
    logger,
    getSettings: () => store.state?.settings?.system || {},
    saveSettings: async (patch) => apiRef?.saveSystemConfig(patch),
  })
  // Bot workspace terminal: one real PTY per Bot, streamed to the Web UI over WS.
  const terminals = new BotTerminalManager({ store, logger })
  const rooms = new Rooms(store, dispatcher, logger, approvals)
  const notifications = new NotificationHub({ store, logger })
  const routines = new Routines(ctx, store, dispatcher, logger, { rooms, notifications })
  const webhooks = new WebhookManager({ store, dispatcher, rooms, logger })
  const api = new BotApi({
    ctx,
    store,
    dispatcher,
    rooms,
    routines,
    approvals,
    memory,
    mcp,
    connectors,
    screen,
    hostScreen,
    terminals,
    notifications,
    webhooks,
    logger,
  })
  apiRef = api
  dispatcher.setArtifactHandler(event => api.syncReplyArtifacts(event))
  dispatcher.setBudgetExceededHandler((info) => {
    void notifications.notify({
      kind: 'budget_exceeded',
      title: `Token budget exceeded: ${info?.bot?.name || info?.bot?.id || 'Bot'}`,
      summary: `Used ${info?.used ?? 0} / ${info?.limit ?? 0} tokens on ${info?.day || 'today'}.`,
      botName: info?.bot?.name || '',
      meta: {
        botId: info?.bot?.id || '',
        used: info?.used ?? 0,
        limit: info?.limit ?? 0,
        day: info?.day || '',
      },
    })
  })
  rooms.setArtifactHandler(event => api.syncDeliverables(event))
  rooms.setCompletionHandler((event) => {
    const room = event?.room
    const comp = event?.completion
    void notifications.notify({
      kind: 'room_complete',
      title: `Group Room completed: ${room?.name || room?.id || 'Room'}`,
      summary: comp?.summary || 'Task marked completed.',
      botName: comp?.finishedByName || event?.bot?.name || '',
      roomName: room?.name || '',
      meta: {
        roomId: room?.id || '',
        deliverables: Array.isArray(comp?.deliverables) ? comp.deliverables : [],
      },
    })
  })
  const offApprovalNotify = approvals.onChange((ev) => {
    if (!ev || typeof ev !== 'object') return
    if (ev.kind === 'approval_pending' && ev.approval) {
      void notifications.notify({
        kind: 'approval',
        title: `Approval needed: ${ev.approval.botName || 'Bot'} → ${ev.approval.toolName || 'tool'}`,
        summary: ev.approval.reason || 'Awaiting human approval.',
        botName: ev.approval.botName || '',
        meta: { approvalId: ev.approval.id, toolName: ev.approval.toolName },
      })
    } else if (ev.kind === 'question_pending' && ev.question) {
      void notifications.notify({
        kind: 'question',
        title: `Question from ${ev.question.botName || 'Bot'}`,
        summary: ev.question.prompt || 'Awaiting your answer.',
        botName: ev.question.botName || '',
        meta: { questionId: ev.question.id },
      })
    } else if (ev.kind === 'screen_help_pending' && ev.help) {
      const reasonTag = ev.help.reasonLabel ? `【${ev.help.reasonLabel}】` : ''
      void notifications.notify({
        kind: 'screen_help',
        title: `Human screen takeover requested: ${ev.help.botName || 'Bot'} ${reasonTag}`.trim(),
        summary: ev.help.reasonSummary || ev.help.reason || 'CAPTCHA / login / manual verification required.',
        botName: ev.help.botName || '',
        meta: {
          helpId: ev.help.id,
          category: ev.help.category || '',
          reasonLabel: ev.help.reasonLabel || '',
        },
      })
    }
  })
  ctx.effect(() => offApprovalNotify, 'botmode: outbound notification bridge')

  const ready = store.load()
    .then(async () => {
      await memory.ensureReady()
      await mcp.load().catch(() => undefined)
      await ensureBuiltinCuaMcp({ mcp, store, logger, install: false }).catch((error) => {
        logger?.warn?.(`botmode: cua-driver MCP seed failed: ${String(error)}`)
      })
      mcp.syncToHostManager()
      void ensureBuiltinCuaMcp({ mcp, store, logger, install: true })
        .then(() => mcp.syncToHostManager())
        .catch((error) => {
          logger?.warn?.(`botmode: cua-driver computer-use setup failed: ${String(error)}`)
        })
      await api.ensureDefaultChiefBot().catch((error) => {
        logger?.warn?.(`botmode: default chief Bot seed failed: ${String(error)}`)
      })
      // Apply saved gateway / system monitoring settings before warming up the gateway.
      const sysCfg = store.state?.settings?.system
      if (sysCfg && typeof sysCfg === 'object') {
        screen.configure({
          gatewayUrl: sysCfg.gatewayUrl || '',
          adminToken: sysCfg.adminToken || '',
        })
      }
      // Ensure existing Bot workspaces pick up built-in skills, initial MEMORY.md & Memory Hub bootstrap seed.
      for (const bot of store.state.bots) {
        if (bot.dir) await syncBotFiles(store, bot, store.state).catch(() => undefined)
        await seedInitialMemoryHub(memory, store, bot).catch(() => undefined)
      }
      // Best-effort non-blocking warm-up so local BotScreen gateway starts automatically on plugin load.
      void screen.warmUp()
        .then((res) => {
          if (res?.available && sysCfg && typeof sysCfg === 'object') {
            return screen.updateSystemConfig(sysCfg).catch(() => undefined)
          }
          return undefined
        })
        .catch(() => undefined)
      // Pre-provision native host-screen daemon in background when enabled so first remote WS connect is instant.
      if (hostScreen.isEnabled()) {
        void hostScreen.warmUp().catch(() => undefined)
      }
    })
    .catch((error) => {
      logger?.warn?.(`botmode: startup initialization warning: ${String(error)}`)
    })

  ctx.effect(() => routines.start(), 'botmode: persistent routines')
  ctx.effect(() => () => { approvals.clear(); interventionTracker.clear() }, 'botmode: approval cleanup')
  ctx.effect(() => async () => { await memoryReflector.shutdown() }, 'botmode: memory reflection shutdown')
  ctx.effect(() => () => { void memory.shutdown() }, 'botmode: memory hub shutdown')
  ctx.effect(() => () => mcp.dispose(), 'botmode: mcp registry shutdown')
  ctx.effect(() => async () => { await api.remote?.dispose?.() }, 'botmode: remote gateway shutdown')
  ctx.effect(() => async () => { await hostScreen.shutdown() }, 'botmode: host-screen shutdown')
  // 远程模块跟随 DSH 网关启停：网关启动/重启自动拉起（除非用户手动关闭滑动开关），网关关闭自动停止
  ctx.effect(() => {
    const startTimer = setTimeout(() => {
      void api.remote?.syncWithHostStart?.().catch(() => {})
    }, 1500)
    startTimer.unref?.()
    return () => { clearTimeout(startTimer) }
  }, 'botmode: remote gateway auto-follow host lifecycle')
  ctx.effect(() => installPurgeHungGuard(), 'botmode: purge hung-prompt isolation')
  ctx.effect(() => installSessionAndWorkspaceIsolation(ctx, store, ready, logger), 'botmode: session & workspace sidebar isolation')

  // Share Bot skills & Bot MCP with normal DSH mode at LOWER precedence than normal-mode assets
  // (Normal mode: Normal > Bot; Bot mode: Bot > Normal).
  if (typeof ctx.inject === 'function') {
    ctx.inject(['skills'], (scope) => {
      scope.effect(() => registerBotSkillsForNormalMode(scope, store), 'botmode: shared skills provider for normal mode')
    })
    ctx.inject(['mcpManager'], (scope) => {
      void ready.then(() => mcp.syncToHostManager(scope.mcpManager)).catch(() => undefined)
    })
  } else if (ctx.get?.('skills')) {
    ctx.effect(() => registerBotSkillsForNormalMode(ctx, store), 'botmode: shared skills provider for normal mode')
  }

  // Helper to resolve whether an Agent belongs to Bot Mode (primary chat or hidden room session).
  const resolveBotForAgent = (agent) => {
    const sessionId = sessionIdOf(agent)
    const resolved = sessionId ? store.botByAnySession(sessionId) : undefined
    if (resolved) return { ...resolved, sessionId }
    return undefined
  }

  // Prompt isolation (layer 1): strip normal-mode sections/tools during system-prompt/assemble for Bot sessions.
  const assembleOff = ctx.on('system-prompt/assemble', async (assembly, context, next) => {
    const assembled = typeof next === 'function' ? await next() : assembly
    const agent = context?.agent ?? context?.scope
    const sessionId = sessionIdOf(agent)
    const cwd = sessionCwdOf(agent)
    if (!isBotSession(store, sessionId, cwd)) return assembled
    return sanitizeBotAssembly(assembled)
  }, { global: true })
  ctx.effect(() => assembleOff, 'botmode: prompt isolation assemble hook')

  // Pre-step isolation: remove normal-mode `agent-instructions`, normal `skill-catalog`/`skill-invocation`,
  // and `dsh-purge` message injections for Bot sessions, then attach Bot-only skill catalog & `/skill` gestures.
  const preStepOff = ctx.on('agent/pre-step', async (payload, next) => {
    const decision = await next()
    if (!decision || decision.kind === 'reject') return decision
    const agent = payload?.agent
    const resolved = resolveBotForAgent(agent)
    const sessionId = sessionIdOf(agent)
    const cwd = sessionCwdOf(agent)
    if (!resolved && !isBotSession(store, sessionId, cwd)) return decision
    const messages = await isolateBotPreStepMessages({
      store,
      bot: resolved?.bot ?? (cwd ? { dir: cwd } : null),
      agent,
      hostSkills: ctx.get?.('skills') ?? null,
      incomingMessages: payload?.messages,
      decisionMessages: decision.messages,
    })
    return { ...decision, messages }
  }, { global: true })
  ctx.effect(() => preStepOff, 'botmode: skill & instruction pre-step isolation')

  // Bridge approvals & interactive questions for BOTH primary Bot sessions and isolated Group Room sessions.
  const approvalOff = ctx.on('approval/request', async (request, next) => {
    const sessionId = sessionIdOf(request?.agent)
    const resolved = sessionId ? store.botByAnySession(sessionId) : undefined
    if (!resolved) return next()
    const toolName = String(request?.toolName ?? '')
    if (resolved.kind === 'routine' && resolved.routineId && routines.allowsTool(resolved.routineId, toolName)) {
      return 'allowed-once'
    }
    const decision = await approvals.ask(resolved.bot, request, { roomId: resolved.roomId || '', sessionId })
    if (decision === 'rejected' && resolved.kind === 'routine' && resolved.runId) {
      routines.noteApprovalDenied(resolved.runId, toolName)
    }
    return decision
  })
  ctx.effect(() => approvalOff, 'botmode: approval bridge')

  const questionOff = ctx.on('user-questions/request', (request, next) => {
    const sessionId = sessionIdOf(request?.agent)
    const resolved = sessionId ? store.botByAnySession(sessionId) : undefined
    if (!resolved) return next()
    const activeTurn = dispatcher.getActiveTurn(sessionId)
    const interactiveAllowed = activeTurn
      ? activeTurn.takeoverAllowed !== false
      : resolved.kind !== 'routine'
    // Rule 3: unattended / scheduled / background / web-app turns must not stall waiting for human answers.
    if (!interactiveAllowed) {
      const err = new Error(
        'Unattended or non-chat task cannot ask interactive questions (Rules 2 & 3). '
        + 'Finish the turn and report clearly what needs the user\'s attention.',
      )
      err.name = 'UserQuestionError'
      err.code = 'ASK_ABORTED'
      return Promise.reject(err)
    }
    // Rule 1: never interrupt the user mid-solve about CAPTCHAs or human-verification challenges.
    if (isCaptchaOrChallengeQuestion(request?.questions) && (activeTurn?.selfSolveAttempts ?? 0) < 2) {
      const err = new Error(
        'Do not interrupt the user about CAPTCHAs or human-verification challenges (Rule 1: self-solve first). '
        + 'Let the browser solve the challenge autonomously first; only escalate via `screen_request_help` if all viable paths fail or the site explicitly blocks automation.',
      )
      err.name = 'UserQuestionError'
      err.code = 'ASK_ABORTED'
      return Promise.reject(err)
    }
    return approvals.askQuestion(resolved.bot, request, { roomId: resolved.roomId || '' })
  })
  ctx.effect(() => questionOff, 'botmode: user-questions bridge')

  // Path Soft-Lock + Bidirectional Tool/MCP isolation interceptor:
  //   1. Bot sessions can NEVER invoke normal-mode-only tools or normal-mode MCP tools.
  //   2. Normal sessions can NEVER invoke Bot-only tools.
  //   3. Concurrent Group Room Bots cannot overwrite files leased by a teammate via `claim_subtask`.
  const evaluateToolGuard = (exec) => {
    const sessionId = sessionIdOf(exec?.agent)
    const cwd = sessionCwdOf(exec?.agent)
    const toolName = String(exec?.name ?? '')
    const botSession = isBotSession(store, sessionId, cwd)
    if (botSession && isNormalModeOnlyTool(toolName)) {
      return `Tool "${toolName}" belongs to normal DSH mode and is isolated from Bot Mode.`
    }
    if (!botSession && BOT_SCOPED_TOOL_SET.has(toolName)) {
      return `Tool "${toolName}" is only available inside Bot Mode sessions.`
    }
    if (!sessionId) return undefined
    const resolved = store.botByAnySession(sessionId)
    if (!resolved) return undefined

    // Rule 5 (Exclusive human control during takeover): while the human holds control
    // of this Bot's browser/screen, block ALL concurrent Bot browser, GUI, and vault_fill calls.
    if (screen.isHumanControlling(resolved.bot.id) && isBrowserOrScreenToolCall(toolName, exec?.arguments)) {
      return 'Human is currently taking over this Bot\'s browser/screen (Rule 5: exclusive human control). Step aside completely — do NOT open or operate any browser, virtual screen, or vault injection until the human hands control back.'
    }

    // Optional workspace write boundary guard for non-admin Bots in 1:1 sessions.
    if (
      resolved.kind !== 'room'
      && store.state?.settings?.governance?.protectExternalWrites === true
      && resolved.bot?.permissionRole !== 'admin'
      && resolved.bot?.dir
    ) {
      const mutated = extractMutatedPathsFromTool(toolName, exec?.arguments, resolved.bot.dir)
      const rootDir = resolve(resolved.bot.dir)
      for (const candidate of mutated) {
        const target = resolve(candidate)
        const rel = relative(rootDir, target)
        const inside = target === rootDir || (rel !== '' && !rel.startsWith('..') && !isAbsolute(rel))
        if (!inside) {
          return `Write blocked by Bot workspace boundary (protectExternalWrites): "${candidate}" is outside "${rootDir}". Grant admin role or disable protectExternalWrites to allow external writes.`
        }
      }
    }

    if (store.state?.settings?.groupChat?.enableSoftLock === false) return undefined
    if (resolved.kind !== 'room' || !resolved.roomId) return undefined
    const room = store.room(resolved.roomId)
    if (!room) return undefined
    return checkRoomWriteSoftLock({
      room,
      callerBotId: resolved.bot.id,
      toolName: exec?.name,
      args: exec?.arguments,
      baseDir: room.workDir || resolved.bot.dir,
    })
  }

  // 把 Agent 的 shell 类工具调用（命令 + 真实结果）实时镜像到该 Bot 的可视终端窗口。
  // 只在终端工具被调用时写入；其他工具走正常工具 UI。用 tools/result（结果已产出），
  // 避免重复执行命令或产生副作用。
  const TERMINAL_TOOL_NAMES = new Set(['bash', 'shell', 'exec', 'run_command', 'pwsh', 'terminal_send'])
  const mirrorAgentTerminal = (exec, result) => {
    try {
      if (!terminals || !exec || !TERMINAL_TOOL_NAMES.has(String(exec.name || ''))) return
      const sessionId = sessionIdOf(exec.agent)
      if (!sessionId) return
      const resolved = store.botByAnySession(sessionId)
      if (!resolved || !resolved.bot) return
      const args = exec.arguments || {}
      const command = typeof args === 'string' ? args : (args.command || args.cmd || args.input || '')
      if (!command || typeof command !== 'string' || !command.trim()) return
      // 从工具结果中提取文本输出
      let output = ''
      try {
        const value = result && result.value
        if (typeof value === 'string') output = value
        else if (value && typeof value === 'object') {
          output = value.output || value.stdout || value.text || value.result || ''
          if (!output && Array.isArray(value.content)) {
            output = value.content.map(c => (c && typeof c.text === 'string') ? c.text : '').join('')
          }
        }
      } catch (_e) { /* ignore */ }
      terminals.writeAgentResult(resolved.bot.id, command, { tool: exec.name, output: String(output || '') })
    } catch (_e) { /* 镜像为尽力而为，绝不影响工具调用本身 */ }
  }
  const offToolResult = ctx.on('tools/result', (exec, result) => mirrorAgentTerminal(exec, result))
  ctx.effect(() => offToolResult, 'botmode: agent terminal mirror')

  const preExecuteOff = ctx.on('tools/pre-execute', (exec, next) => {
    const denyReason = evaluateToolGuard(exec)
    if (denyReason) return { kind: 'deny', reason: denyReason }
    const sessionId = sessionIdOf(exec?.agent)
    if (sessionId) {
      interventionTracker.recordToolAttempt(sessionId, exec?.name, exec?.arguments)
    }
    return next()
  })
  ctx.effect(() => preExecuteOff, 'botmode: isolation & room soft-lock pre-execute')

  if (typeof ctx.tools?.guard === 'function') {
    ctx.effect(() => ctx.tools.guard((exec) => evaluateToolGuard(exec)), 'botmode: isolation & room soft-lock guard')
  }

  // Public Host service: other plugins and the CLI can drive the same roster.
  const botsService = {
    state: () => store.state,
    list: () => store.state.bots.slice(),
    get: (id) => store.bot(id),
    sectionList: () => store.state.sections.slice(),
    roomList: () => store.state.rooms.slice(),
    routineList: () => store.state.routines.slice(),
    async create(draft) {
      await ready
      const response = await api.command({ type: 'bot.save', draft })
      return response.bot
    },
    async update(id, draft) {
      await ready
      const response = await api.command({ type: 'bot.save', botId: id, draft })
      return response.bot
    },
    async remove(id) {
      await ready
      return api.command({ type: 'bot.delete', botId: id })
    },
    dispatchToBot(botId, text, options = {}) {
      return dispatcher.dispatch(botId, text, { source: options.source ?? 'service' })
    },
    async messageAgent(botId, target, message, expectReply = false) {
      return dispatcher.messageAgent(botId, target, message, expectReply)
    },
    isBusy: (botId) => dispatcher.isBusy(botId),
    status: () => dispatcher.status(),
    saveRoom: (roomId, draft) => rooms.save(roomId, draft),
    sendToRoom: (roomId, text) => rooms.send(roomId, text),
    controlRoom: (roomId, action) => rooms.control(roomId, action),
    saveRoutine: (routineId, draft) => routines.save(routineId, draft),
    modelCatalog: (options) => botModelCatalog(ctx, options),
    memoryStatus: () => memory.status(),
    selectMemoryProvider: (providerId) => memory.select(providerId),
    configureMemory: (patch) => memory.configure(patch),
    installMemoryPlugin: (source, options) => memory.install(source, options),
    uninstallMemoryPlugin: (providerId) => memory.uninstall(providerId),
    systemInfo: async (options) => {
      await ready
      return api.getSystemInfo(options)
    },
    getSystemConfig: async () => {
      await ready
      return api.getSystemConfig()
    },
    configureSystem: async (patch) => {
      await ready
      return api.saveSystemConfig(patch)
    },
    pushSystemInfo: async (options) => {
      await ready
      return api.pushSystemInfo(options)
    },
    listArtifacts: async (options) => {
      await ready
      return api.listArtifacts(options)
    },
    publishArtifact: async (payload) => {
      await ready
      return api.publishArtifact(payload)
    },
    downloadArtifact: async (options) => {
      await ready
      return api.downloadArtifact(options)
    },
    deleteArtifact: async (options) => {
      await ready
      return api.deleteArtifact(options)
    },
  }
  ctx.effect(() => ctx.reflect.provide('bots', botsService), 'botmode: ctx.bots service')

  // Persona, isolation step guard, scoped Bot tools & skills, memory block, model binding,
  // tool policy, permanent-chat commands and approval policy are applied once per live Bot Agent
  // (both primary & room). Uses a WeakMap of Promises so concurrent callers (`agent/created` +
  // `dispatcher.#announce`) both await full completion before the first turn starts.
  const configurePromises = new WeakMap()
  function configureAgent(agent, bot, meta = { kind: 'primary', roomId: '' }) {
    if (!agent || !bot) return Promise.resolve()
    const inflight = configurePromises.get(agent)
    if (inflight) return inflight
    const task = configureAgentOnce(agent, bot, meta)
    configurePromises.set(agent, task)
    return task
  }

  async function configureAgentOnce(agent, bot, meta = { kind: 'primary', roomId: '' }) {
    const isRoom = meta?.kind === 'room'

    // Prompt & MCP/tool final-stage isolation on this Bot Agent's `step()` method.
    try {
      const unwrapStep = wrapBotAgentStep(agent)
      if (typeof agent.ctx?.effect === 'function') {
        agent.ctx.effect(() => unwrapStep, `botmode: step isolation for ${bot.name}`)
      }
    } catch (error) {
      logger?.warn?.(`botmode: step isolation for ${bot.name} failed: ${String(error)}`)
    }

    try {
      await memory.ensureReady().catch(() => undefined)
      const memoryPromptBlock = memory.systemPromptBlockForBot(bot)
      const mcpPromptBlock = mcp.systemPromptIndexBlock()
      // Capability inventory for the identity sheet: what this Bot can actually call,
      // minus the tools Bot Mode denies upstream (normal-mode-only) and its own denies.
      const toolNames = (() => {
        try {
          const tools = agent.ctx.get('tools')
          const view = tools && typeof tools.view === 'function' ? tools.view(agent) : undefined
          const names = new Set(view?.restrictableNames ?? [])
          for (const denied of (Array.isArray(bot.tools?.deny) ? bot.tools.deny : [])) names.delete(denied)
          return [...names].filter(name => !isNormalModeOnlyTool(name)).sort()
        } catch (_error) {
          return []
        }
      })()
      const persona = await personaBlock(store, bot, store.state, {
        kind: isRoom ? 'room' : 'primary',
        roomId: meta?.roomId || '',
        memoryPromptBlock,
        mcpPromptBlock,
        toolNames,
        model: resolveBotSelection(ctx, bot),
      })
      agent.ctx.effect(() => {
        const prompt = agent.ctx.get('systemPrompt')
        if (!prompt) return
        return prompt.section({ name: `botmode:persona:${bot.id}`, order: 500, text: persona })
      }, `botmode: persona for ${bot.name}`)
    } catch (error) {
      logger?.warn?.(`botmode: persona for ${bot.name} failed: ${String(error)}`)
    }

    // Bidirectional Tool isolation & Shared Skill/MCP priority:
    //   1. Restrict inherited/global tools to deny normal-mode-only non-MCP tools.
    //   2. Register Bot-only tools + Bot-priority `skill` tool strictly into `agent.ctx` (own scope layer),
    //      so normal-mode sessions NEVER see Bot tools, while Bot skills take top precedence in Bot Mode.
    try {
      const tools = agent.ctx.get('tools')
      if (tools) {
        const restrictable = tools.view && typeof tools.view === 'function'
          ? new Set(tools.view(agent)?.restrictableNames ?? [])
          : new Set((tools.definitions?.() ?? []).map(entry => entry.name))
        const normalModeDenies = [...restrictable].filter(toolName => isNormalModeOnlyTool(toolName))
        const explicitDenies = (Array.isArray(bot.tools?.deny) ? bot.tools.deny : [])
          .filter(toolName => restrictable.has(toolName))
        const deny = [...new Set([...normalModeDenies, ...explicitDenies])]
        const denySet = new Set(deny)
        const allow = Array.isArray(bot.tools?.allow) && bot.tools.allow.length > 0
          ? [...new Set(bot.tools.allow)].filter(toolName => restrictable.has(toolName) && !denySet.has(toolName))
          : undefined
        if ((allow !== undefined && allow.length > 0) || deny.length > 0) {
          agent.ctx.effect(() => tools.restrict({
            ...(allow !== undefined && allow.length > 0 ? { allow } : {}),
            ...(deny.length > 0 ? { deny } : {}),
          }), `botmode: tool isolation for ${bot.name}`)
        }

        // Register Bot-only tools & Bot-priority `skill` loader strictly on this Bot's scope.
        if (typeof tools.register === 'function') {
          const explicitBotDenies = new Set(Array.isArray(bot.tools?.deny) ? bot.tools.deny : [])
          const scopedDefs = [
            createBotScopedSkillTool(store, bot, { hostSkills: ctx.get?.('skills') ?? null, agent }),
            ...buildBotToolDefinitions(isRoom),
          ]
          for (const def of scopedDefs) {
            if (explicitBotDenies.has(def.name)) continue
            agent.ctx.effect(() => tools.register(def), `botmode: scoped tool ${def.name} for ${bot.name}`)
          }
        }
      }
    } catch (error) {
      logger?.warn?.(`botmode: tool policy for ${bot.name} failed: ${String(error)}`)
    }

    // Mount Bot-priority MCP override clients onto this Bot's scoped `agent.ctx`
    // whenever a Bot MCP server collides by name with a normal-mode MCP server.
    try {
      await mcp.mountBotOverrides(agent.ctx)
    } catch (error) {
      logger?.warn?.(`botmode: MCP override mount for ${bot.name} failed: ${String(error)}`)
    }

    // Permanent chat compaction with Hermes-style `onPreCompress` memory checkpoint.
    try {
      const commands = agent.ctx.get('commands')
      const compaction = agent.ctx.get('compaction')
      if (commands && compaction && typeof compaction.compactNow === 'function') {
        for (const commandName of ['new', 'reset']) {
          agent.ctx.effect(() => commands.register({
            name: commandName,
            description: `Compact this Bot chat instead of starting a new Session (/${commandName}).`,
            recordInput: false,
            input: { hint: '(no arguments)' },
            handler: async (invocation) => {
              try {
                const sid = sessionIdOf(invocation.agent) || ''
                await memory.onPreCompressForBot(bot, `Session ${sid} compacted via /${commandName}.`, { sessionId: sid })
                const outcome = await compaction.compactNow(invocation.agent, invocation.signal, invocation.commandId)
                return {
                  kind: 'success',
                  text: outcome === null
                    ? 'No compactable history yet; this permanent Bot chat is unchanged.'
                    : `Compacted this permanent Bot chat through seq ${String(outcome.endSeq ?? '')}. The Session is unchanged.`,
                }
              } catch (error) {
                return { kind: 'error', text: `Compaction failed: ${error instanceof Error ? error.message : String(error)}` }
              }
            },
          }), `botmode: /${commandName} for ${bot.name}`)
        }
      }
    } catch (error) {
      logger?.warn?.(`botmode: permanent-chat commands for ${bot.name} failed: ${String(error)}`)
    }
    try {
      const approval = agent.ctx.get('approval')
      if (approval && typeof approval.setPolicy === 'function') {
        // Always delegate to Bot Mode's `approval/request` handler (`approvals.ask`) so
        // `always` / `ask` / `never` (deny) work consistently and hot updates take effect.
        approval.setPolicy(agent, 'ask')
      }
      if (agent.session && typeof agent.session.append === 'function') {
        const sandboxMode = bot.approvalPolicy === 'always'
          ? 'danger-full-access'
          : bot.approvalPolicy === 'never'
            ? 'read-only'
            : 'workspace-write'
        try { agent.session.append('sandbox/mode', { mode: sandboxMode }) } catch (_err) { /* ignore in mock sessions */ }
      }
    } catch (error) {
      logger?.warn?.(`botmode: approval policy for ${bot.name} failed: ${String(error)}`)
    }
    const selection = resolveBotSelection(ctx, bot)
    if (selection) {
      try {
        agent.model.select(selection)
      } catch (error) {
        logger?.warn?.(`botmode: model for ${bot.name} failed: ${String(error)}`)
      }
    }
  }

  const agentOff = ctx.on('agent/created', async ({ agent }) => {
    await ready
    const sessionId = sessionIdOf(agent)
    if (!sessionId) return
    const resolved = store.botByAnySession(sessionId)
    if (!resolved) return
    await configureAgent(agent, resolved.bot, { kind: resolved.kind, roomId: resolved.roomId })
  })
  ctx.effect(() => agentOff, 'botmode: agent bootstrap listener')

  // Helper to resolve the calling Bot across both primary and hidden room sessions.
  const resolveCallerBot = async (exec) => {
    await ready
    await store.load()
    const sessionId = sessionIdOf(exec?.agent)
    if (!sessionId) return undefined
    const resolved = store.botByAnySession(sessionId)
    if (!resolved) return undefined
    const activeTurn = dispatcher.getActiveTurn(sessionId)
    const fallbackSource = resolved.kind === 'routine'
      ? 'routine'
      : (resolved.kind === 'room' ? 'room' : 'chat')
    const source = activeTurn?.source || fallbackSource
    const takeoverAllowed = activeTurn
      ? activeTurn.takeoverAllowed !== false
      : resolved.kind !== 'routine'
    return {
      ...resolved,
      sessionId,
      source,
      takeoverAllowed,
      selfSolveAttempts: activeTurn?.selfSolveAttempts ?? 0,
      activeTurn,
    }
  }

  // Governance approval gate for high-impact Bot/Room lifecycle mutations (`bot_manage`, `room_manage`).
  const requireGovernanceApproval = async (caller, toolName, reason) => {
    const gov = store.state?.settings?.governance
    if (gov?.requireApprovalForBotCrud === false) return { allowed: true }
    if (caller.bot.permissionRole === 'admin' || caller.bot.approvalPolicy === 'always') {
      return { allowed: true }
    }
    const decision = await approvals.ask(caller.bot, {
      toolName,
      reason,
    }, { roomId: caller.roomId || '', sessionId: caller.sessionId })
    if (decision === 'allowed-once' || decision === 'allowed-session') {
      return { allowed: true }
    }
    return { allowed: false, decision }
  }

  // ---- Per-Bot Virtual Screen helpers (auto-scoped to caller Bot) ----------
  const encodeShotResult = async (caller, meta, shot) => {
    let attachment
    let visionNote = ''
    if (shot?.buffer && shot?.mimeType) {
      const accepts = await modelAcceptsImages(ctx, resolveBotSelection(ctx, caller.bot)).catch(() => undefined)
      if (accepts === false) {
        visionNote = 'Current Bot model does not accept image inputs; switch to a vision-capable model to view screenshots.'
      } else {
        const attachments = ctx.get('attachments')
        if (attachments && typeof attachments.saveImages === 'function') {
          try {
            const [saved] = await attachments.saveImages([{
              data: shot.buffer,
              mediaType: shot.mimeType,
              name: `${caller.bot.id}-screen.jpg`,
            }])
            if (saved) attachment = saved
          } catch (error) {
            logger?.warn?.(`botmode: saveImages for screen failed: ${String(error)}`)
          }
        }
      }
    }
    const payload = { ...meta, ...(visionNote ? { visionNote } : {}) }
    return {
      text: JSON.stringify(payload),
      ...(attachment ? { attachment } : {}),
    }
  }

  const renderShotOutput = (_args, value) => {
    if (value && typeof value === 'object') {
      const blocks = [{ type: 'text', text: String(value.text ?? JSON.stringify(value)) }]
      if (value.attachment) blocks.push({ type: 'image', attachment: value.attachment })
      return blocks
    }
    return [{ type: 'text', text: String(value ?? '') }]
  }

  const SHOT_OUTPUT_SCHEMA = {
    type: 'object',
    properties: {
      text: { type: 'string' },
      attachment: { type: 'object' },
    },
  }

  const makeMemorySearchTool = (toolName) => ({
    name: toolName,
    description: 'Search structured long-term memories (L1 facts/preferences) in the active Memory Hub for this Bot.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Semantic or keyword search query.' },
        limit: { type: 'integer', description: 'Maximum items to return (1-20, default 5).' },
        type: { type: 'string', description: 'Optional memory type filter (e.g. fact, preference, decision).' },
      },
      required: ['query'],
      additionalProperties: false,
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: String(value) }],
    },
    async execute(args, exec) {
      const caller = await resolveCallerBot(exec)
      if (!caller) return 'This Session is not a Bot.'
      const res = await memory.searchMemoryForBot(caller.bot, {
        query: String(args?.query ?? ''),
        limit: args?.limit,
        typeFilter: String(args?.type ?? ''),
      })
      return res.ok ? (res.text || 'No memories found.') : JSON.stringify(res)
    },
  })

  const makeConversationSearchTool = (toolName) => ({
    name: toolName,
    description: 'Search raw historical conversation logs (L0) in the active Memory Hub for this Bot.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search query.' },
        limit: { type: 'integer', description: 'Maximum items to return (1-20, default 5).' },
      },
      required: ['query'],
      additionalProperties: false,
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: String(value) }],
    },
    async execute(args, exec) {
      const caller = await resolveCallerBot(exec)
      if (!caller) return 'This Session is not a Bot.'
      const res = await memory.searchConversationsForBot(caller.bot, {
        query: String(args?.query ?? ''),
        limit: args?.limit,
      })
      return res.ok ? (res.text || 'No conversations found.') : JSON.stringify(res)
    },
  })

  const makeReadSceneTool = (toolName) => ({
    name: toolName,
    description: 'List or read L2 scene blocks from the active Memory Hub for this Bot. Omit scene_id to list available scenes.',
    parameters: {
      type: 'object',
      properties: {
        scene_id: { type: 'string', description: 'Scene identifier (or empty to list scenes).' },
      },
      additionalProperties: false,
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: String(value) }],
    },
    async execute(args, exec) {
      const caller = await resolveCallerBot(exec)
      if (!caller) return 'This Session is not a Bot.'
      const res = await memory.readSceneForBot(caller.bot, { sceneId: String(args?.scene_id ?? '') })
      return res.ok ? (res.text || 'No scene content.') : JSON.stringify(res)
    },
  })

  // Build Bot-only tool definitions registered strictly inside each Bot's `agent.ctx`
  // (NEVER into global `ctx.tools`, guaranteeing zero leakage into normal DSH mode).
  function buildBotToolDefinitions(isRoom) {
    const defs = []
    if (!isRoom) {
      defs.push({
        name: 'scheduled_tasks',
        description: 'Manage your own scheduled tasks (routines): list, get, create, update, pause, resume, run, remove, history. Always scoped to you. Schedules accept shorthands like "every 30m", "daily 09:00", "weekdays 09:00", "weekly mon 10:00", "at 2026-12-01 09:00", or a five-field cron expression.',
        parameters: {
          type: 'object',
          properties: {
            action: {
              type: 'string',
              enum: ['list', 'get', 'create', 'update', 'pause', 'resume', 'run', 'remove', 'history'],
              description: 'Operation to perform.',
            },
            id: { type: 'string', description: 'Task id (for get, update, pause, resume, run, remove, history).' },
            name: { type: 'string', description: 'Short task name.' },
            prompt: { type: 'string', description: 'Instruction to execute when triggered.' },
            schedule: {
              description: 'Schedule shorthand string (e.g. "daily 09:00", "every 30m", "at 2026-12-01 09:00") or object { kind: "cron"|"every"|"at", cron?, everyMs?, at?, tz?, exact? }.',
            },
            tz: { type: 'string', description: 'Optional IANA time zone (e.g. "Asia/Shanghai").' },
            policy: {
              type: 'object',
              description: 'Optional execution policy: { session?: "fresh"|"named", overlap?: "skip"|"queue"|"terminate", misfire?: "run_once"|"skip", deliver?: "announce"|"none"|"room:<id>", repeat?: number, deleteAfterRun?: boolean }.',
            },
            limit: { type: 'integer', description: 'Max history entries for action="history" (default 10, max 50).' },
          },
          required: ['action'],
          additionalProperties: false,
        },
        output: {
          schema: { type: 'string' },
          render: (_args, value) => [{ type: 'text', text: String(value) }],
        },
        async execute(args, exec) {
          const caller = await resolveCallerBot(exec)
          if (!caller) return JSON.stringify({ ok: false, error: 'This Session is not a Bot.' })
          if (caller.kind === 'room') {
            return JSON.stringify({ ok: false, code: 'unavailable_in_room', error: 'scheduled_tasks is unavailable inside a Group Room.' })
          }
          const res = await routines.toolCall(caller, args)
          return JSON.stringify(res)
        },
      })
      defs.push({
        name: 'message_agent',
        description: 'Send an asynchronous message to another Bot\'s permanent chat. Returns a dispatched receipt immediately; with expectReply the answer arrives later in your own chat. Unavailable inside a Group Room.',
        parameters: {
          type: 'object',
          properties: {
            target: { type: 'string', description: 'Teammate name or Bot id.' },
            message: { type: 'string', description: 'Self-contained message, including the context the teammate cannot see.' },
            expectReply: { type: 'boolean', description: 'Ask the dispatcher to deliver the teammate\'s reply back into this chat.' },
          },
          required: ['target', 'message'],
          additionalProperties: false,
        },
        output: {
          schema: { type: 'string' },
          render: (_args, value) => [{ type: 'text', text: String(value) }],
        },
        async execute(args, exec) {
          const caller = await resolveCallerBot(exec)
          if (!caller) return 'This Session is not a Bot.'
          const result = await dispatcher.messageAgent(
            caller.bot.id,
            String(args?.target ?? ''),
            String(args?.message ?? ''),
            args?.expectReply === true,
            caller.sessionId,
          )
          return JSON.stringify(result)
        },
      })
      defs.push({
        name: 'bot_manage',
        description: 'Control Bot roster capacity (CRUD): list, get, create, update, or delete Bots. Self-deletion is disallowed; follow the `bot-team-control` skill before mutating the team.',
        parameters: {
          type: 'object',
          properties: {
            action: { type: 'string', enum: ['list', 'get', 'create', 'update', 'delete'], description: 'Operation to perform.' },
            botId: { type: 'string', description: 'Target Bot id or exact name (required for get, update, delete).' },
            name: { type: 'string', description: 'Bot display name (required for create; optional for update).' },
            role: { type: 'string', description: 'Concise role or specialty description.' },
            instructions: { type: 'string', description: 'Standing instructions written into SOUL.md.' },
            approvalPolicy: { type: 'string', enum: ['ask', 'always', 'never'], description: 'Approval policy for the Bot.' },
            model: {
              type: 'object',
              description: 'Optional model override { provider, model, reasoningEffort }.',
              properties: {
                provider: { type: 'string' },
                model: { type: 'string' },
                reasoningEffort: { type: 'string' },
              },
              additionalProperties: false,
            },
            tools: {
              type: 'object',
              description: 'Optional tool policy { allow: string[], deny: string[] }.',
              properties: {
                allow: { type: 'array', items: { type: 'string' } },
                deny: { type: 'array', items: { type: 'string' } },
              },
              additionalProperties: false,
            },
          },
          required: ['action'],
          additionalProperties: false,
        },
        output: {
          schema: { type: 'string' },
          render: (_args, value) => [{ type: 'text', text: String(value) }],
        },
        async execute(args, exec) {
          const caller = await resolveCallerBot(exec)
          if (!caller) return JSON.stringify({ ok: false, error: 'This Session is not a Bot.' })
          if (caller.kind === 'room') {
            return JSON.stringify({ ok: false, code: 'unavailable_in_room', error: 'bot_manage is unavailable inside a Group Room.' })
          }
          const action = String(args?.action ?? 'list')
          const resolveTarget = (token) => {
            const key = String(token ?? '').trim()
            if (!key) return undefined
            return store.bot(key) ?? store.state.bots.find(b => b.name.toLowerCase() === key.toLowerCase())
          }
          try {
            if (action === 'list') {
              return JSON.stringify({
                ok: true,
                count: store.state.bots.length,
                bots: store.state.bots.map(b => ({
                  id: b.id,
                  name: b.name,
                  role: b.role,
                  approvalPolicy: b.approvalPolicy,
                  dir: b.dir,
                  running: dispatcher.isRunning(b.id),
                  inRoom: dispatcher.inRoom(b.id),
                  me: b.id === caller.bot.id,
                })),
              })
            }
            if (action === 'get') {
              const target = resolveTarget(args?.botId ?? args?.name)
              if (!target) return JSON.stringify({ ok: false, error: 'Unknown Bot.' })
              return JSON.stringify({ ok: true, bot: target })
            }
            if (action === 'create') {
              const gate = await requireGovernanceApproval(
                caller,
                'bot_manage',
                `Create new Bot "${String(args?.name ?? '').trim() || '(unnamed)'}" (role: ${String(args?.role ?? 'general')})`,
              )
              if (!gate.allowed) {
                return JSON.stringify({
                  ok: false,
                  code: 'approval_denied',
                  error: `Creating Bot "${String(args?.name ?? '')}" was denied by human approval (${gate.decision}).`,
                })
              }
              const res = await api.command({
                type: 'bot.save',
                draft: {
                  name: args?.name,
                  role: args?.role,
                  instructions: args?.instructions,
                  approvalPolicy: args?.approvalPolicy,
                  model: args?.model,
                  tools: args?.tools,
                },
              })
              return JSON.stringify({ ok: true, bot: res.bot })
            }
            if (action === 'update') {
              const target = resolveTarget(args?.botId)
              if (!target) return JSON.stringify({ ok: false, error: 'Unknown Bot.' })
              const res = await api.command({
                type: 'bot.save',
                botId: target.id,
                draft: {
                  ...(args?.name !== undefined ? { name: args.name } : {}),
                  ...(args?.role !== undefined ? { role: args.role } : {}),
                  ...(args?.instructions !== undefined ? { instructions: args.instructions } : {}),
                  ...(args?.approvalPolicy !== undefined ? { approvalPolicy: args.approvalPolicy } : {}),
                  ...(args?.model !== undefined ? { model: args.model } : {}),
                  ...(args?.tools !== undefined ? { tools: args.tools } : {}),
                },
              })
              return JSON.stringify({ ok: true, bot: res.bot })
            }
            if (action === 'delete') {
              const target = resolveTarget(args?.botId)
              if (!target) return JSON.stringify({ ok: false, error: 'Unknown Bot.' })
              if (target.id === caller.bot.id) {
                return JSON.stringify({ ok: false, code: 'self_delete_forbidden', error: 'Cannot delete the calling Bot itself.' })
              }
              if (dispatcher.isRunning(target.id)) {
                return JSON.stringify({ ok: false, code: 'bot_busy', error: `Bot "${target.name}" is currently running; wait for it to finish before deleting.` })
              }
              const gate = await requireGovernanceApproval(
                caller,
                'bot_manage',
                `Delete Bot "${target.name}" (${target.id}) and purge its workspace`,
              )
              if (!gate.allowed) {
                return JSON.stringify({
                  ok: false,
                  code: 'approval_denied',
                  error: `Deleting Bot "${target.name}" was denied by human approval (${gate.decision}).`,
                })
              }
              await api.command({ type: 'bot.delete', botId: target.id })
              return JSON.stringify({ ok: true, deleted: { id: target.id, name: target.name } })
            }
            return JSON.stringify({ ok: false, error: `Unknown action "${action}".` })
          } catch (error) {
            return JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) })
          }
        },
      })
      defs.push({
        name: 'room_manage',
        description: 'Create and orchestrate multi-Bot Group Rooms: list, get, create, update, delete, send (kick off or continue a room task), or control (pause/resume/stop). Member references accept Bot ids or names.',
        parameters: {
          type: 'object',
          properties: {
            action: { type: 'string', enum: ['list', 'get', 'create', 'update', 'delete', 'send', 'control'], description: 'Operation to perform.' },
            roomId: { type: 'string', description: 'Target Group Room id (required for get, update, delete, send, control).' },
            name: { type: 'string', description: 'Group Room name (required for create).' },
            purpose: { type: 'string', description: 'Concise room goal or mission.' },
            notes: { type: 'string', description: 'Optional shared notes.' },
            workDir: { type: 'string', description: 'Optional shared working directory for all room members.' },
            memberIds: {
              type: 'array',
              items: { type: 'string' },
              description: 'List of 1-6 member Bot ids or exact Bot names.',
            },
            mode: { type: 'string', enum: ['auto', 'lead', 'everyone'], description: 'Routing mode (default "auto").' },
            leadBotId: { type: 'string', description: 'Optional Lead Bot id or name (used by "lead" / "auto" modes).' },
            text: { type: 'string', description: 'Message text to send when action="send".' },
            controlAction: { type: 'string', enum: ['pause', 'resume', 'stop'], description: 'Control action when action="control".' },
          },
          required: ['action'],
          additionalProperties: false,
        },
        output: {
          schema: { type: 'string' },
          render: (_args, value) => [{ type: 'text', text: String(value) }],
        },
        async execute(args, exec) {
          const caller = await resolveCallerBot(exec)
          if (!caller) return JSON.stringify({ ok: false, error: 'This Session is not a Bot.' })
          if (caller.kind === 'room') {
            return JSON.stringify({ ok: false, code: 'unavailable_in_room', error: 'room_manage is unavailable inside a Group Room.' })
          }
          const action = String(args?.action ?? 'list')
          const resolveBotId = (token) => {
            const key = String(token ?? '').trim()
            if (!key) return ''
            const found = store.bot(key) ?? store.state.bots.find(b => b.name.toLowerCase() === key.toLowerCase())
            return found ? found.id : ''
          }
          try {
            if (action === 'list') {
              return JSON.stringify({
                ok: true,
                rooms: store.state.rooms.map(r => ({
                  id: r.id,
                  name: r.name,
                  purpose: r.purpose,
                  mode: r.mode,
                  status: r.status,
                  workDir: r.workDir,
                  leadBotId: r.leadBotId,
                  memberIds: r.memberIds,
                })),
              })
            }
            if (action === 'get') {
              const room = store.room(String(args?.roomId ?? ''))
              if (!room) return JSON.stringify({ ok: false, error: 'Unknown Group Room.' })
              return JSON.stringify({ ok: true, room })
            }
            if (action === 'create' || action === 'update') {
              const targetRoomId = action === 'update' ? String(args?.roomId ?? '') : ''
              if (action === 'update' && !store.room(targetRoomId)) {
                return JSON.stringify({ ok: false, error: 'Unknown Group Room.' })
              }
              const draft = {}
              if (args?.name !== undefined) draft.name = String(args.name)
              if (args?.purpose !== undefined) draft.purpose = String(args.purpose)
              if (args?.notes !== undefined) draft.notes = String(args.notes)
              if (args?.workDir !== undefined) draft.workDir = String(args.workDir)
              if (args?.mode !== undefined) draft.mode = String(args.mode)
              if (Array.isArray(args?.memberIds)) {
                draft.memberIds = [...new Set(args.memberIds.map(resolveBotId).filter(Boolean))]
              }
              if (args?.leadBotId !== undefined) {
                draft.leadBotId = resolveBotId(args.leadBotId)
              }
              const saved = await rooms.save(targetRoomId, draft)
              return JSON.stringify({
                ok: true,
                room: {
                  id: saved.id,
                  name: saved.name,
                  purpose: saved.purpose,
                  mode: saved.mode,
                  status: saved.status,
                  workDir: saved.workDir,
                  leadBotId: saved.leadBotId,
                  memberIds: saved.memberIds,
                },
              })
            }
            if (action === 'delete') {
              const roomId = String(args?.roomId ?? '')
              const targetRoom = store.room(roomId)
              if (!targetRoom) return JSON.stringify({ ok: false, error: 'Unknown Group Room.' })
              const gate = await requireGovernanceApproval(
                caller,
                'room_manage',
                `Delete Group Room "${targetRoom.name}" (${roomId})`,
              )
              if (!gate.allowed) {
                return JSON.stringify({
                  ok: false,
                  code: 'approval_denied',
                  error: `Deleting Group Room "${targetRoom.name}" was denied by human approval (${gate.decision}).`,
                })
              }
              await rooms.remove(roomId)
              return JSON.stringify({ ok: true, deleted: roomId })
            }
            if (action === 'send') {
              const roomId = String(args?.roomId ?? '')
              const text = String(args?.text ?? '').trim()
              if (!roomId || !text) return JSON.stringify({ ok: false, error: 'roomId and text are required for action="send".' })
              await rooms.send(roomId, text, { source: caller.takeoverAllowed ? 'room' : (caller.source || 'agent') })
              return JSON.stringify({ ok: true, roomId, dispatched: true })
            }
            if (action === 'control') {
              const roomId = String(args?.roomId ?? '')
              const ctrl = String(args?.controlAction ?? '')
              if (!roomId || !ctrl) return JSON.stringify({ ok: false, error: 'roomId and controlAction are required.' })
              await rooms.control(roomId, ctrl)
              return JSON.stringify({ ok: true, roomId, controlAction: ctrl })
            }
            return JSON.stringify({ ok: false, error: `Unknown action "${action}".` })
          } catch (error) {
            return JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) })
          }
        },
      })
    }

    defs.push({
      name: 'bot_team',
      description: 'Read the Bot roster, your own identity, Sections and Group Room membership.',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['roster', 'me', 'rooms'], description: 'Which view to return.' },
        },
        additionalProperties: false,
      },
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: String(value) }],
      },
      async execute(args, exec) {
        const caller = await resolveCallerBot(exec)
        const me = caller?.bot
        const action = String(args?.action ?? 'roster')
        if (action === 'me') {
          return JSON.stringify(me
            ? {
              id: me.id,
              name: me.name,
              role: me.role,
              dir: me.dir,
              sectionId: me.sectionId,
              sessionKind: caller.kind,
              roomId: caller.roomId || '',
              inRoom: dispatcher.inRoom(me.id),
              tools: me.tools,
            }
            : { error: 'This Session is not a Bot.' })
        }
        if (action === 'rooms') {
          const mine = store.state.rooms.filter(room => me && room.memberIds.includes(me.id))
          return JSON.stringify(mine.map(room => ({
            id: room.id,
            name: room.name,
            mode: room.mode,
            status: room.status,
            members: room.memberIds,
          })))
        }
        return JSON.stringify(store.state.bots.map(bot => ({
          id: bot.id,
          name: bot.name,
          role: bot.role,
          sectionId: bot.sectionId,
          inRoom: dispatcher.inRoom(bot.id),
          running: dispatcher.isRunning(bot.id),
          queued: dispatcher.queueDepth(bot.id),
          me: me?.id === bot.id,
        })))
      },
    })

    if (isRoom) {
      defs.push(
        {
          name: 'claim_subtask',
          description: 'Claim, update, complete or release a subtask and its file/directory path leases on the shared Group Room task board so concurrent Bots never overwrite the same files.',
          parameters: {
            type: 'object',
            properties: {
              action: { type: 'string', enum: ['claim', 'list'], description: 'Optional: pass "list" to inspect all subtasks in the room.' },
              taskId: { type: 'string', description: 'Short deterministic subtask identifier, e.g. "auth-api" or "ui-login".' },
              title: { type: 'string', description: 'Brief human-readable description of what this subtask covers.' },
              paths: {
                type: 'array',
                items: { type: 'string' },
                description: 'File or directory paths (relative to workspace or absolute) leased exclusively while status is "in_progress".',
              },
              status: {
                type: 'string',
                enum: ['in_progress', 'completed', 'released'],
                description: 'Subtask lifecycle state. Set to "completed" when finished to release file locks.',
              },
            },
            additionalProperties: false,
          },
          output: {
            schema: { type: 'string' },
            render: (_args, value) => [{ type: 'text', text: String(value) }],
          },
          async execute(args, exec) {
            const caller = await resolveCallerBot(exec)
            if (!caller) return JSON.stringify({ ok: false, error: 'This Session is not a Bot.' })
            if (caller.kind !== 'room' || !caller.roomId) {
              return JSON.stringify({ ok: false, code: 'room_only', error: 'claim_subtask is only available inside a Group Room session.' })
            }
            const res = await rooms.claimSubtask(caller.roomId, caller.bot, {
              action: args?.action,
              taskId: args?.taskId,
              title: args?.title,
              paths: args?.paths,
              status: args?.status,
            })
            return JSON.stringify(res)
          },
        },
        {
          name: 'room_task_progress',
          description: 'Read or update the shared Group Room task progress checklist (used by the room-completion skill to verify milestones autonomously before calling room_finish_task).',
          parameters: {
            type: 'object',
            properties: {
              action: { type: 'string', enum: ['get', 'update'], description: '"get" returns current checklist and readyToFinish status; "update" upserts checklist items.' },
              goal: { type: 'string', description: 'Optional concise goal statement for this room task.' },
              items: {
                type: 'array',
                description: 'Checklist items to create or update when action="update".',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string', description: 'Short stable milestone id.' },
                    title: { type: 'string', description: 'Milestone description.' },
                    owner: { type: 'string', description: 'Responsible Bot name.' },
                    done: { type: 'boolean', description: 'Whether this milestone is verified done.' },
                    note: { type: 'string', description: 'Optional verification note or artifact path.' },
                  },
                  required: ['id'],
                  additionalProperties: false,
                },
              },
            },
            additionalProperties: false,
          },
          output: {
            schema: { type: 'string' },
            render: (_args, value) => [{ type: 'text', text: String(value) }],
          },
          async execute(args, exec) {
            const caller = await resolveCallerBot(exec)
            if (!caller) return JSON.stringify({ ok: false, error: 'This Session is not a Bot.' })
            if (caller.kind !== 'room' || !caller.roomId) {
              return JSON.stringify({ ok: false, code: 'room_only', error: 'room_task_progress is only available inside a Group Room session.' })
            }
            const res = await rooms.updateTaskProgress(caller.roomId, caller.bot, {
              action: args?.action,
              goal: args?.goal,
              items: args?.items,
            })
            return JSON.stringify(res)
          },
        },
        {
          name: 'room_finish_task',
          description: 'Formally mark the Group Room task as completed once all deliverables and subtasks are verified. Writing "task completed" in chat text will NOT close the room.',
          parameters: {
            type: 'object',
            properties: {
              summary: { type: 'string', description: 'Concise final acceptance summary of what the team accomplished and verified.' },
              deliverables: {
                type: 'array',
                items: { type: 'string' },
                description: 'Optional list of modified files, artifacts, or verification outputs.',
              },
              verification: { type: 'string', description: 'Optional test or verification evidence.' },
              force: { type: 'boolean', description: 'Optional override when closing despite superseded subtasks.' },
            },
            required: ['summary'],
            additionalProperties: false,
          },
          output: {
            schema: { type: 'string' },
            render: (_args, value) => [{ type: 'text', text: String(value) }],
          },
          async execute(args, exec) {
            const caller = await resolveCallerBot(exec)
            if (!caller) return JSON.stringify({ ok: false, error: 'This Session is not a Bot.' })
            if (caller.kind !== 'room' || !caller.roomId) {
              return JSON.stringify({ ok: false, code: 'room_only', error: 'room_finish_task is only available inside a Group Room session.' })
            }
            const res = await rooms.finishTask(caller.roomId, caller.bot, {
              summary: args?.summary,
              deliverables: args?.deliverables,
              verification: args?.verification,
              force: args?.force === true,
            })
            return JSON.stringify(res)
          },
        },
      )
    }

    defs.push(
      makeMemorySearchTool('memory_search'),
      makeMemorySearchTool('memory_tencentdb_memory_search'),
      makeConversationSearchTool('memory_conversation_search'),
      makeConversationSearchTool('memory_tencentdb_conversation_search'),
      makeReadSceneTool('memory_read_scene'),
      makeReadSceneTool('memory_tencentdb_read_scene'),
      {
        name: 'memory_save',
        description: 'Explicitly persist an important fact, decision, or preference into the active Memory Hub for this Bot.',
        parameters: {
          type: 'object',
          properties: {
            content: { type: 'string', description: 'Durable fact or preference to remember.' },
            type: { type: 'string', description: 'Category such as fact, preference, decision, workflow.' },
            scene: { type: 'string', description: 'Optional scene name to file this memory under.' },
          },
          required: ['content'],
          additionalProperties: false,
        },
        output: {
          schema: { type: 'string' },
          render: (_args, value) => [{ type: 'text', text: String(value) }],
        },
        async execute(args, exec) {
          const caller = await resolveCallerBot(exec)
          if (!caller) return 'This Session is not a Bot.'
          const res = await memory.saveMemoryForBot(caller.bot, {
            content: String(args?.content ?? ''),
            type: String(args?.type ?? 'fact'),
            scene: String(args?.scene ?? ''),
          })
          return JSON.stringify(res)
        },
      },
      {
        name: 'screen_screenshot',
        description: 'Capture a 1280x720 screenshot of this Bot\'s dedicated Linux virtual screen (automatically wakes frozen screens).',
        parameters: {
          type: 'object',
          properties: {
            format: { type: 'string', enum: ['jpeg', 'webp', 'png'], description: 'Image format (default jpeg).' },
            include_focus: { type: 'boolean', description: 'Include active window title & geometry.' },
          },
          additionalProperties: false,
        },
        output: { schema: SHOT_OUTPUT_SCHEMA, render: renderShotOutput },
        async execute(args, exec) {
          const caller = await resolveCallerBot(exec)
          if (!caller) return { text: JSON.stringify({ ok: false, error: 'This Session is not a Bot.' }) }
          const shot = await screen.screenshot(caller.bot, {
            format: String(args?.format || 'jpeg'),
            includeFocus: args?.include_focus === true,
            takeoverAllowed: caller.takeoverAllowed,
            roomId: caller.roomId || '',
            signal: exec?.signal,
          })
          if (shot?.abortedByHuman || shot?.blockedByHuman) return { text: JSON.stringify(shot) }
          const meta = {
            ok: true,
            width: shot.width,
            height: shot.height,
            state: shot.state,
            resumedFromLongFreeze: shot.resumedFromLongFreeze,
            focusedWindow: shot.focusedWindow,
            ...(shot.resumedFromLongFreeze
              ? { hint: 'Screen resumed from a long freeze; refresh pages if WebSockets or sessions expired.' }
              : {}),
          }
          return encodeShotResult(caller, meta, shot)
        },
      },
      {
        name: 'screen_click',
        description: 'Click at (x, y) on this Bot\'s 1280x720 virtual screen. Optionally set observe=true to return an updated screenshot.',
        parameters: {
          type: 'object',
          properties: {
            x: { type: 'integer', description: 'X coordinate (0..1279).' },
            y: { type: 'integer', description: 'Y coordinate (0..719).' },
            button: { type: 'integer', description: 'Mouse button: 1=left, 2=middle, 3=right.' },
            double: { type: 'boolean', description: 'Double-click when true.' },
            observe: { type: 'boolean', description: 'Capture and return updated screenshot after clicking.' },
          },
          required: ['x', 'y'],
          additionalProperties: false,
        },
        output: { schema: SHOT_OUTPUT_SCHEMA, render: renderShotOutput },
        async execute(args, exec) {
          const caller = await resolveCallerBot(exec)
          if (!caller) return { text: JSON.stringify({ ok: false, error: 'This Session is not a Bot.' }) }
          const res = await screen.click(caller.bot, {
            x: Number(args?.x ?? 0),
            y: Number(args?.y ?? 0),
            button: Number(args?.button ?? 1),
            double: args?.double === true,
            observe: args?.observe === true,
            takeoverAllowed: caller.takeoverAllowed,
            roomId: caller.roomId || '',
            signal: exec?.signal,
          })
          const shot = res?.screenshot
          if (res && typeof res === 'object' && 'screenshot' in res) delete res.screenshot
          return encodeShotResult(caller, res, shot)
        },
      },
      {
        name: 'screen_type',
        description: 'Type text into the focused element on this Bot\'s virtual screen via clipboard paste (best for Chinese & emoji). AVOID for ASCII text such as English / email / password / URL / code — use L2 agent-browser keyboard inserttext / fill instead; if an L3 GUI field is unavoidable, switch the IME to ASCII first. Use paste_key="shift+Insert" inside terminals.',
        parameters: {
          type: 'object',
          properties: {
            text: { type: 'string', description: 'Text to input.' },
            press_enter: { type: 'boolean', description: 'Press Enter after pasting.' },
            paste_key: { type: 'string', description: 'Paste shortcut: "ctrl+v" (default, browsers/GUI) or "shift+Insert" (terminals).' },
            observe: { type: 'boolean', description: 'Capture updated screenshot after typing.' },
          },
          required: ['text'],
          additionalProperties: false,
        },
        output: { schema: SHOT_OUTPUT_SCHEMA, render: renderShotOutput },
        async execute(args, exec) {
          const caller = await resolveCallerBot(exec)
          if (!caller) return { text: JSON.stringify({ ok: false, error: 'This Session is not a Bot.' }) }
          const res = await screen.type(caller.bot, {
            text: String(args?.text ?? ''),
            press_enter: args?.press_enter === true,
            paste_key: String(args?.paste_key || 'ctrl+v'),
            observe: args?.observe === true,
            takeoverAllowed: caller.takeoverAllowed,
            roomId: caller.roomId || '',
            signal: exec?.signal,
          })
          const shot = res?.screenshot
          if (res && typeof res === 'object' && 'screenshot' in res) delete res.screenshot
          return encodeShotResult(caller, res, shot)
        },
      },
      {
        name: 'screen_key',
        description: 'Send a key or shortcut combination (e.g. "Return", "Escape", "ctrl+l", "alt+F4", "Page_Down") on this Bot\'s virtual screen.',
        parameters: {
          type: 'object',
          properties: {
            combo: { type: 'string', description: 'xdotool key combo.' },
            observe: { type: 'boolean', description: 'Capture updated screenshot afterwards.' },
          },
          required: ['combo'],
          additionalProperties: false,
        },
        output: { schema: SHOT_OUTPUT_SCHEMA, render: renderShotOutput },
        async execute(args, exec) {
          const caller = await resolveCallerBot(exec)
          if (!caller) return { text: JSON.stringify({ ok: false, error: 'This Session is not a Bot.' }) }
          const res = await screen.key(caller.bot, {
            combo: String(args?.combo ?? ''),
            observe: args?.observe === true,
            takeoverAllowed: caller.takeoverAllowed,
            roomId: caller.roomId || '',
            signal: exec?.signal,
          })
          const shot = res?.screenshot
          if (res && typeof res === 'object' && 'screenshot' in res) delete res.screenshot
          return encodeShotResult(caller, res, shot)
        },
      },
      {
        name: 'screen_scroll',
        description: 'Scroll mouse wheel at (x, y) on this Bot\'s virtual screen. clicks > 0 scrolls down, clicks < 0 scrolls up.',
        parameters: {
          type: 'object',
          properties: {
            x: { type: 'integer', description: 'X coordinate (default 640).' },
            y: { type: 'integer', description: 'Y coordinate (default 360).' },
            clicks: { type: 'integer', description: 'Scroll clicks (+down / -up).' },
            observe: { type: 'boolean', description: 'Capture updated screenshot afterwards.' },
          },
          required: ['clicks'],
          additionalProperties: false,
        },
        output: { schema: SHOT_OUTPUT_SCHEMA, render: renderShotOutput },
        async execute(args, exec) {
          const caller = await resolveCallerBot(exec)
          if (!caller) return { text: JSON.stringify({ ok: false, error: 'This Session is not a Bot.' }) }
          const res = await screen.scroll(caller.bot, {
            x: Number(args?.x ?? 640),
            y: Number(args?.y ?? 360),
            clicks: Number(args?.clicks ?? 3),
            observe: args?.observe === true,
            takeoverAllowed: caller.takeoverAllowed,
            roomId: caller.roomId || '',
            signal: exec?.signal,
          })
          const shot = res?.screenshot
          if (res && typeof res === 'object' && 'screenshot' in res) delete res.screenshot
          return encodeShotResult(caller, res, shot)
        },
      },
      {
        name: 'screen_drag',
        description: 'Drag mouse from (x1, y1) to (x2, y2) on this Bot\'s virtual screen.',
        parameters: {
          type: 'object',
          properties: {
            x1: { type: 'integer' },
            y1: { type: 'integer' },
            x2: { type: 'integer' },
            y2: { type: 'integer' },
            button: { type: 'integer' },
            observe: { type: 'boolean' },
          },
          required: ['x1', 'y1', 'x2', 'y2'],
          additionalProperties: false,
        },
        output: { schema: SHOT_OUTPUT_SCHEMA, render: renderShotOutput },
        async execute(args, exec) {
          const caller = await resolveCallerBot(exec)
          if (!caller) return { text: JSON.stringify({ ok: false, error: 'This Session is not a Bot.' }) }
          const res = await screen.drag(caller.bot, {
            x1: Number(args?.x1 ?? 0),
            y1: Number(args?.y1 ?? 0),
            x2: Number(args?.x2 ?? 0),
            y2: Number(args?.y2 ?? 0),
            button: Number(args?.button ?? 1),
            observe: args?.observe === true,
            takeoverAllowed: caller.takeoverAllowed,
            roomId: caller.roomId || '',
            signal: exec?.signal,
          })
          const shot = res?.screenshot
          if (res && typeof res === 'object' && 'screenshot' in res) delete res.screenshot
          return encodeShotResult(caller, res, shot)
        },
      },
      {
        name: 'screen_open_app',
        description: isAndroidAppRuntime()
          ? 'Open or navigate this Bot\'s built-in Android Chromium browser to a URL (or search query) and observe the screen. For structured DOM clicking/filling prefer `mcp__browser__*`.'
          : 'Launch an application ("chrome", "terminal", or "files") inside this Bot\'s isolated virtual screen, optionally opening a URL in Chrome, and observe the screen.',
        parameters: {
          type: 'object',
          properties: {
            app: {
              type: 'string',
              enum: isAndroidAppRuntime() ? ['chrome'] : ['chrome', 'terminal', 'files'],
              description: isAndroidAppRuntime()
                ? 'Built-in Android Chromium browser ("chrome").'
                : 'Application to launch (default chrome).',
            },
            url: { type: 'string', description: 'Optional URL to open in Chrome.' },
          },
          additionalProperties: false,
        },
        output: { schema: SHOT_OUTPUT_SCHEMA, render: renderShotOutput },
        async execute(args, exec) {
          const caller = await resolveCallerBot(exec)
          if (!caller) return { text: JSON.stringify({ ok: false, error: 'This Session is not a Bot.' }) }
          const res = await screen.openApp(caller.bot, {
            app: String(args?.app || 'chrome'),
            url: args?.url ? String(args.url) : undefined,
            observe: true,
            takeoverAllowed: caller.takeoverAllowed,
            roomId: caller.roomId || '',
            signal: exec?.signal,
          })
          const shot = res?.screenshot
          if (res && typeof res === 'object' && 'screenshot' in res) delete res.screenshot
          return encodeShotResult(caller, res, shot)
        },
      },
      {
        name: 'screen_windows',
        description: 'List visible windows and the focused window inside this Bot\'s virtual screen.',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
        output: {
          schema: { type: 'string' },
          render: (_args, value) => [{ type: 'text', text: String(value) }],
        },
        async execute(_args, exec) {
          const caller = await resolveCallerBot(exec)
          if (!caller) return JSON.stringify({ ok: false, error: 'This Session is not a Bot.' })
          const res = await screen.windows(caller.bot, {
            takeoverAllowed: caller.takeoverAllowed,
            roomId: caller.roomId || '',
            signal: exec?.signal,
          })
          return JSON.stringify(res)
        },
      },
      {
        name: 'screen_request_help',
        description: 'Request live human browser/screen takeover ONLY when ALL rules hold: (1) CAPTCHAs & human-verification challenges MUST be attempted autonomously first without interrupting the user — call only after autonomous paths are exhausted or the site explicitly blocks automation (`automation_blocked: true`); (2) ONLY allowed for tasks initiated directly by the user in conversation (NEVER from scheduled routines, background/proactive jobs, webhooks, or web-app tasks — those must report "needs your attention"); (3) Unsupported personal login factors (passkey, biometric, QR login, personal MFA/2FA) go straight to the user without promising autonomous bypass; (4) NEVER use takeover to authorize purchases, sensitive disclosures, or ambiguous retries — use `request_action_confirmation` instead; (5) During takeover, step aside completely until control is handed back; (6) ALWAYS state clearly on the takeover card WHY takeover is needed (`reason` = specific site/page + blocker), WHAT exact step the user should do (`action_required`), and WHAT you already tried (`tried`). Vague reasons like "需要人工帮助" or "登录失败" are rejected.',
        parameters: {
          type: 'object',
          properties: {
            category: {
              type: 'string',
              enum: [
                'captcha',
                'challenge',
                'automation_blocked',
                'passkey',
                'mfa',
                'biometric',
                'qr_login',
                'sms_otp',
                'hardware_key',
                'login',
                'manual',
                'payment',
                'purchase',
                'confirm',
                'disclosure',
                'ambiguous_retry',
              ],
              description: 'Blocker category (rendered as the reason badge beside the takeover card). Use passkey/mfa/biometric/qr_login/sms_otp/hardware_key for unsupported personal auth factors; automation_blocked when the site explicitly blocks automation; captcha/challenge/manual ONLY after autonomous self-solve attempts failed. Payment/disclosure/ambiguous_retry/confirm will be rejected here (use request_action_confirmation).',
            },
            reason: {
              type: 'string',
              description: 'Concise, specific Chinese/human-readable reason WHY takeover is requested (shown directly on the takeover card): include site/page name + exact blocker observed (e.g. "iCloud 登录页要求输入受信任设备 6 位双重认证码"). Never write vague text like "需要帮助" or "请接管".',
            },
            action_required: {
              type: 'string',
              description: 'Exact single-sentence step the user needs to perform before clicking Hand Back (e.g. "请在虚拟屏输入手机收到的 6 位 Apple 验证码并点击信任后，点击「已完成交还」").',
            },
            tried: { type: 'string', description: 'Concrete autonomous L2/L3 self-solve steps already attempted and why they failed (required for captcha/challenge/manual; include exact anti-bot error for automation_blocked).' },
            automation_blocked: { type: 'boolean', description: 'Set true ONLY when the target site explicitly blocks automated browsers (e.g. WAF 403 / anti-bot deny page / environment attestation).' },
          },
          required: ['reason'],
          additionalProperties: false,
        },
        output: { schema: SHOT_OUTPUT_SCHEMA, render: renderShotOutput },
        async execute(args, exec) {
          const caller = await resolveCallerBot(exec)
          if (!caller) return { text: JSON.stringify({ ok: false, error: 'This Session is not a Bot.' }) }
          const reasonText = String(args?.reason || '').trim()
          const actionRequiredText = String(args?.action_required || '').trim()
          const category = String(args?.category || 'manual').trim() || 'manual'
          const triedText = String(args?.tried || '').trim()
          const evaluation = evaluateTakeoverRequest({
            category,
            reason: reasonText,
            tried: triedText,
            automationBlocked: args?.automation_blocked === true,
            source: caller.source,
            sessionKind: caller.kind,
            takeoverAllowed: caller.takeoverAllowed,
            selfSolveAttempts: caller.selfSolveAttempts,
          })
          if (!evaluation.allowed) {
            return {
              text: JSON.stringify({
                ok: false,
                code: evaluation.code,
                lane: evaluation.lane,
                fallback: evaluation.fallback,
                ...(evaluation.attemptsObserved !== undefined ? { attemptsObserved: evaluation.attemptsObserved } : {}),
                ...(evaluation.minAttemptsRequired !== undefined ? { minAttemptsRequired: evaluation.minAttemptsRequired } : {}),
                error: evaluation.message,
              }),
            }
          }
          const card = formatTakeoverCard({
            category: evaluation.normalizedCategory || category,
            lane: evaluation.lane,
            reason: reasonText,
            actionRequired: actionRequiredText,
            tried: triedText,
          })
          const res = await screen.requestHelp(caller.bot, {
            category: card.category,
            lane: evaluation.lane,
            source: caller.source,
            reasonLabel: card.reasonLabel,
            reasonSummary: card.reasonSummary,
            actionRequired: card.actionRequired,
            tried: card.tried,
            reason: card.displayReason,
            roomId: caller.roomId || '',
            signal: exec?.signal,
          })
          const shot = res?.screenshot
          if (res && typeof res === 'object' && 'screenshot' in res) delete res.screenshot
          return encodeShotResult(caller, res, shot)
        },
      },
      {
        name: 'request_action_confirmation',
        description: 'Send a mandatory one-shot confirmation card to the user BEFORE performing a high-risk action: purchasing/paying, disclosing sensitive/private information externally, retrying an operation whose previous outcome is unknown (risk of duplicate charge/submission), or irreversible external authorization. Returning screen takeover control NEVER counts as authorization — always call this tool for explicit card confirmation.',
        parameters: {
          type: 'object',
          properties: {
            action_kind: {
              type: 'string',
              enum: ['purchase', 'disclosure', 'ambiguous_retry', 'irreversible'],
              description: 'Type of high-risk action requiring explicit one-shot confirmation.',
            },
            summary: { type: 'string', description: 'Concise description of the exact action to confirm (e.g. amount/merchant, recipient & data fields, or previous uncertain action).' },
            details: { type: 'string', description: 'Optional risk/impact details (price, target recipient, duplicate-execution risk).' },
          },
          required: ['action_kind', 'summary'],
          additionalProperties: false,
        },
        output: {
          schema: { type: 'string' },
          render: (_args, value) => [{ type: 'text', text: String(value) }],
        },
        async execute(args, exec) {
          const caller = await resolveCallerBot(exec)
          if (!caller) return JSON.stringify({ ok: false, approved: false, error: 'This Session is not a Bot.' })
          const actionKind = String(args?.action_kind || 'irreversible').trim() || 'irreversible'
          const summary = String(args?.summary || '').trim()
          const details = String(args?.details || '').trim()
          if (summary.length < 4) {
            return JSON.stringify({ ok: false, approved: false, error: 'Provide a clear summary of the action to confirm.' })
          }
          // Rule 3: Unattended / scheduled / background / web-app tasks cannot stall for interactive cards;
          // they must never auto-approve either — report "needs your attention".
          if (caller.takeoverAllowed === false) {
            return JSON.stringify({
              ok: false,
              approved: false,
              code: 'confirmation_required_unattended',
              actionKind,
              fallback: 'report_needs_attention',
              error:
                `当前为非对话任务（source=${caller.source}），不能无人值守自动批准「${actionKind}」操作，也不可挂起等待确认。`
                + '请停止执行该高风险步骤，并在任务结果中清晰回报「需要你处理/确认」的详情。',
            })
          }
          const labels = {
            purchase: '购买/支付确认',
            disclosure: '敏感信息披露确认',
            ambiguous_retry: '结果未知操作重试确认',
            irreversible: '不可逆操作确认',
          }
          const label = labels[actionKind] || '高风险操作确认'
          const reason = details ? `[${label}] ${summary}\n详情：${details}` : `[${label}] ${summary}`
          const decision = await approvals.ask(caller.bot, {
            toolName: `confirm:${actionKind}`,
            reason,
            signal: exec?.signal,
          }, {
            roomId: caller.roomId || '',
            sessionId: caller.sessionId,
            forceCard: true,
            onceOnly: true,
            actionKind,
          })
          const approved = decision === 'allowed-once' || decision === 'allowed-session'
          return JSON.stringify({
            ok: true,
            approved,
            decision,
            actionKind,
            onceOnly: true,
            note: approved
              ? '用户已通过一次性确认卡片明确批准本次操作，请严格按确认范围执行一次。'
              : '用户拒绝或取消了该操作确认，严禁继续执行购买、披露或重试操作。',
          })
        },
      },
      {
        name: 'system_info',
        description: 'Fetch host system metrics (disk usage, memory usage, CPU usage, and system uptime) transmitted through the BotScreen gateway.',
        parameters: {
          type: 'object',
          properties: {
            disk_path: {
              type: 'string',
              description: 'Optional comma-separated disk mount path(s) to inspect (defaults to configured disk paths, e.g. "/").',
            },
          },
          additionalProperties: false,
        },
        output: {
          schema: { type: 'string' },
          render: (_args, value) => [{ type: 'text', text: String(value) }],
        },
        async execute(args) {
          await ready
          const diskPath = typeof args?.disk_path === 'string' && args.disk_path.trim() !== ''
            ? args.disk_path.trim()
            : undefined
          const res = await api.getSystemInfo({ diskPaths: diskPath })
          return JSON.stringify(res)
        },
      },
      {
        name: 'home_file_download',
        description: 'Browse folders under the local machine user\'s home directory and produce a gateway download URL for a file or an entire folder (zipped). Paths are relative to the user home and confined to it.',
        parameters: {
          type: 'object',
          properties: {
            path: { type: 'string', description: 'Path relative to the user home directory (e.g. "Documents", "Downloads/report.pdf"). Empty or "." means the home root.' },
            action: { type: 'string', enum: ['list', 'download'], description: 'list = show folder contents; download = generate a download URL (default download).' },
            inline: { type: 'boolean', description: 'For a single file, allow safe inline rendering instead of attachment (default false).' },
            filename: { type: 'string', description: 'Optional download filename override.' },
          },
          additionalProperties: false,
        },
        output: {
          schema: { type: 'string' },
          render: (_args, value) => [{ type: 'text', text: String(value) }],
        },
        async execute(args) {
          await ready
          const action = args?.action === 'list' ? 'list' : 'download'
          const relPath = typeof args?.path === 'string' ? args.path.trim() : ''
          if (action === 'list') {
            const root = await resolveHomeRoot()
            const listing = await listHomeDirectory(relPath || '.', root)
            if (!listing) return JSON.stringify({ ok: false, error: 'folder not found or outside the user home directory' })
            return JSON.stringify({
              ok: true,
              path: listing.path,
              items: listing.items.map(item => ({ name: item.name, kind: item.kind, size: item.size, path: item.path })),
              hint: 'Use home_file_download with action="download" and the item path to get a download URL.',
            })
          }
          if (relPath === '') return JSON.stringify({ ok: false, error: 'path is required for download' })
          const result = {
            ok: true,
            path: relPath,
            downloadUrl: api.homeFileDownloadUrl(relPath, {
              inline: args?.inline === true,
              filename: typeof args?.filename === 'string' ? args.filename : '',
            }),
            hint: 'Send this downloadUrl to the user; opening it through the gateway starts the file or folder (ZIP) download.',
          }
          return JSON.stringify(result)
        },
      },
      {
        name: 'publish_artifact',
        description: 'Publish an Agent reply artifact (a workspace file path or inline text/HTML/JSON/Markdown/Base64 content) to the BotScreen gateway and return downloadable URLs.',
        parameters: {
          type: 'object',
          properties: {
            title: { type: 'string', description: 'Human-readable artifact title.' },
            filename: { type: 'string', description: 'Optional download filename (e.g. report.html, output.csv).' },
            type: { type: 'string', description: 'Artifact type: html, markdown, json, code, text, file, etc.' },
            kind: { type: 'string', enum: ['artifact', 'deliverable', 'file', 'reply'], description: 'Artifact category.' },
            content: { type: 'string', description: 'Inline artifact content (UTF-8 text or base64 when encoding="base64").' },
            encoding: { type: 'string', enum: ['utf-8', 'base64'], description: 'Encoding for content (default utf-8).' },
            file_path: { type: 'string', description: 'Optional workspace file path (relative to Bot/Room workspace or absolute inside it) to upload.' },
            mime_type: { type: 'string', description: 'Optional explicit MIME type.' },
          },
          additionalProperties: false,
        },
        output: {
          schema: { type: 'string' },
          render: (_args, value) => [{ type: 'text', text: String(value) }],
        },
        async execute(args, exec) {
          await ready
          const caller = await resolveCallerBot(exec)
          const res = await api.publishArtifact({
            botId: caller?.bot?.id || '',
            roomId: caller?.roomId || '',
            title: args?.title,
            filename: args?.filename,
            type: args?.type,
            kind: args?.kind,
            content: args?.content,
            encoding: args?.encoding,
            filePath: args?.file_path,
            mimeType: args?.mime_type,
          })
          return JSON.stringify({
            ok: true,
            gatewaySynced: res.gatewaySynced,
            artifact: res.artifact,
          })
        },
      },
    )
    defs.push({
      name: 'connector_list',
      description: 'List account-level connectors (Email, Cloudflare, GitHub, Slack) and whether each one is connected. Secrets are never returned.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: String(value) }],
      },
      async execute(_args, exec) {
        const caller = await resolveCallerBot(exec)
        if (!caller) return JSON.stringify({ ok: false, error: 'This Session is not a Bot.' })
        return JSON.stringify(await connectors.listForBot())
      },
    })
    defs.push({
      name: 'connector_call',
      description: 'Call a connected account connector. Email: inbox/read/send. Cloudflare: verify/zones/dns_list/dns_upsert/dns_delete/purge. GitHub: me/repos/issues. Slack: me/channels/post. Mutating actions ask the user for approval. Never ask the user to paste secrets into chat.',
      parameters: {
        type: 'object',
        properties: {
          connector: { type: 'string', enum: ['email', 'cloudflare', 'github', 'slack'], description: 'Connector id.' },
          action: { type: 'string', description: 'Action name for that connector.' },
          params: { type: 'object', description: 'Action parameters, e.g. { to, subject, body } or { zoneId, type, name, content }.' },
        },
        required: ['connector', 'action'],
        additionalProperties: false,
      },
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: String(value) }],
      },
      async execute(args, exec) {
        const caller = await resolveCallerBot(exec)
        if (!caller) return JSON.stringify({ ok: false, error: 'This Session is not a Bot.' })
        const result = await connectors.call({
          connector: args?.connector,
          action: args?.action,
          params: args?.params && typeof args.params === 'object' ? args.params : {},
        }, { caller, approvals })
        return JSON.stringify(result)
      },
    })
    // Password vault tools: card create / fill / status. None can return a secret.
    defs.push(...buildVaultTools(resolveCallerBot))
    return defs
  }

  // Human command for headless use and troubleshooting.
  ctx.effect(() => ctx.commands.register({
    name: 'botmode',
    description: 'Inspect or drive Bot mode from a Session: status, roster, dispatch, room, routine, memory, system, artifacts.',
    input: { hint: 'status | roster | dispatch <bot> <text> | room <roomId> <text> | routine <id> | memory <status|list|use|test|install|uninstall> | system [info|config|push [url]] | artifacts [list|delete <id>]' },
    handler: async ({ rawInput }) => {
      await ready
      const input = String(rawInput ?? '').trim()
      const space = input.indexOf(' ')
      const action = (space === -1 ? input : input.slice(0, space)).toLowerCase()
      const rest = space === -1 ? '' : input.slice(space + 1).trim()
      if (action === '' || action === 'status') {
        return {
          kind: 'success',
          text: JSON.stringify({
            root: store.root,
            memory: {
              provider: memory.activeId,
              health: memory.publicSummary().health,
            },
            bots: store.state.bots.map(bot => ({
              id: bot.id,
              name: bot.name,
              sessionId: bot.sessionId,
              busy: dispatcher.isBusy(bot.id),
              inRoom: dispatcher.inRoom(bot.id),
            })),
            rooms: store.state.rooms.map(room => ({
              id: room.id,
              name: room.name,
              status: room.status,
              epoch: room.epoch,
              budget: room.budget,
            })),
            routines: store.state.routines.map(routine => ({ id: routine.id, botId: routine.botId, cron: routine.cron, nextAt: routine.nextAt })),
          }, null, 2),
        }
      }
      if (action === 'roster') {
        return {
          kind: 'success',
          text: store.state.bots.map(bot => `${bot.id}  ${bot.name}${bot.role ? ` — ${bot.role}` : ''}`).join('\n') || '(no Bots)',
        }
      }
      if (action === 'dispatch') {
        const split = rest.indexOf(' ')
        const target = split === -1 ? rest : rest.slice(0, split)
        const text = split === -1 ? '' : rest.slice(split + 1).trim()
        const bot = store.bot(target) ?? store.state.bots.find(item => item.name.toLowerCase() === target.toLowerCase())
        if (!bot || text === '') return { kind: 'error', text: 'Use: dispatch <bot> <text>' }
        dispatcher.dispatch(bot.id, text, { source: 'command' })
        return { kind: 'success', text: `Dispatched to ${bot.name}.` }
      }
      if (action === 'room') {
        const split = rest.indexOf(' ')
        const roomId = split === -1 ? rest : rest.slice(0, split)
        const text = split === -1 ? '' : rest.slice(split + 1).trim()
        if (text === '') return { kind: 'error', text: 'Use: room <roomId> <text>' }
        await rooms.send(roomId, text)
        return { kind: 'success', text: 'Room turn started.' }
      }
      if (action === 'routine') {
        if (rest === '') return { kind: 'error', text: 'Use: routine <routineId>' }
        await routines.runNow(rest)
        return { kind: 'success', text: 'Routine dispatched.' }
      }
      if (action === 'memory') {
        const parts = rest.split(/\s+/).filter(Boolean)
        const sub = (parts[0] || 'status').toLowerCase()
        const arg = parts.slice(1).join(' ').trim()
        if (sub === 'status' || sub === 'list') {
          return { kind: 'success', text: JSON.stringify(await memory.status(), null, 2) }
        }
        if (sub === 'use' || sub === 'select') {
          if (!arg) return { kind: 'error', text: 'Use: memory use <providerId>' }
          const next = await memory.select(arg)
          return { kind: 'success', text: `Active memory provider: ${next.provider} (${next.health?.detail || 'ok'})` }
        }
        if (sub === 'test') {
          const tested = await memory.test(arg)
          return { kind: 'success', text: JSON.stringify(tested, null, 2) }
        }
        if (sub === 'install') {
          if (!arg) return { kind: 'error', text: 'Use: memory install <catalog:id | npm:pkg | git-url | local-path>' }
          const installed = await memory.install(arg, { activate: true })
          return { kind: 'success', text: `Installed and activated memory plugin: ${installed.installed.id}` }
        }
        if (sub === 'uninstall') {
          if (!arg) return { kind: 'error', text: 'Use: memory uninstall <providerId>' }
          await memory.uninstall(arg)
          return { kind: 'success', text: `Uninstalled memory plugin: ${arg}` }
        }
        return { kind: 'error', text: 'Use: memory <status|list|use|test|install|uninstall>' }
      }
      if (action === 'system') {
        const parts = rest.split(/\s+/).filter(Boolean)
        const sub = (parts[0] || 'info').toLowerCase()
        const arg = parts.slice(1).join(' ').trim()
        if (sub === 'info' || sub === 'status') {
          const data = await api.getSystemInfo({ diskPaths: arg || undefined })
          return { kind: 'success', text: JSON.stringify(data, null, 2) }
        }
        if (sub === 'config') {
          const data = await api.getSystemConfig()
          return { kind: 'success', text: JSON.stringify(data, null, 2) }
        }
        if (sub === 'push') {
          const data = await api.pushSystemInfo(arg ? { url: arg } : {})
          return { kind: data?.ok !== false ? 'success' : 'error', text: JSON.stringify(data, null, 2) }
        }
        return { kind: 'error', text: 'Use: system <info [disk_path]|config|push [url]>' }
      }
      if (action === 'artifacts' || action === 'artifact') {
        const parts = rest.split(/\s+/).filter(Boolean)
        const sub = (parts[0] || 'list').toLowerCase()
        const arg = parts.slice(1).join(' ').trim()
        if (sub === 'list') {
          const data = await api.listArtifacts({ botId: arg || '' })
          return { kind: 'success', text: JSON.stringify(data, null, 2) }
        }
        if (sub === 'delete' || sub === 'rm') {
          if (!arg) return { kind: 'error', text: 'Use: artifacts delete <artifactId>' }
          const data = await api.deleteArtifact({ artifactId: arg })
          return { kind: 'success', text: JSON.stringify(data, null, 2) }
        }
        return { kind: 'error', text: 'Use: artifacts <list [botId]|delete <artifactId>>' }
      }
      if (action === 'scaffold') {
        await syncTeamFiles(store, store.state)
        for (const bot of store.state.bots) await syncBotFiles(store, bot, store.state)
        return { kind: 'success', text: 'Bot identity files rewritten.' }
      }
      return { kind: 'error', text: 'Unknown action.' }
    },
  }), 'botmode: command')

  ctx.inject(['webServer', 'connection'], (scope) => {
    // 宿主 webServer 就绪后主动把当前实时监听地址与签名 Cookie 写入 upstream-hint.json，
    // 确保 macOS/Windows Electron 桌面端每次随机换端口重启后，远程隧道无需手动打开弹窗即可直接绑定 upstream=true。
    scope.effect(() => {
      const syncHint = async () => {
        try {
          if (typeof scope.webServer?.getOrigin !== 'function') return
          const origin = scope.webServer.getOrigin()
          let authUrl = null
          try {
            const entries = []
            ctx.emit(scope.webServer, 'webserver/entry-url', origin, entries)
            const entry = entries.find((item) => item && item.open && item.url)
              || entries.find((item) => item && item.url)
            authUrl = entry?.url || null
          } catch {}
          if (!authUrl && typeof scope.connection?.authenticatedUrl === 'function') {
            authUrl = scope.connection.authenticatedUrl(origin)
          }
          await api.remote?.recordUpstreamHintFromHost?.({ origin, authUrl })
        } catch {}
      }
      const t1 = setTimeout(() => { void syncHint() }, 300)
      const t2 = setTimeout(() => { void syncHint() }, 2500)
      const t3 = setTimeout(() => { void syncHint() }, 8000)
      const periodic = setInterval(() => { void syncHint() }, 30 * 60 * 1000)
      t1.unref?.()
      t2.unref?.()
      t3.unref?.()
      periodic.unref?.()
      return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); clearInterval(periodic) }
    }, 'botmode: remote upstream host hint sync')

    scope.effect(() => scope.webServer.register({
      kind: 'prefix',
      path: PREFIX.replace(/\/$/, ''),
      handler: (req, res, peer) => api.handle(req, res, peer),
    }), 'botmode: api route')

    // Optional upgrade routes are registered defensively: a failure in one
    // (for example a missing/legacy `ws` build) must never abort this callback
    // and roll back the HTTP API route registered above.
    const registerOptional = (label, execute) => {
      try {
        scope.effect(execute, label)
      } catch (error) {
        logger?.warn?.(`botmode: ${label} skipped: ${error instanceof Error ? error.message : String(error)}`)
      }
    }

    // BotScreen 虚拟屏 WebSocket 双向流代理（画面下行 + 键鼠上行同一条连接）。
    // 浏览器直连网关可跑满 30fps；远程 App 走 SSH 隧道时 WS 升级经此代理透传，
    // 避免 HTTP 流多层转发的额外往返，输入与画面共用一条连接显著提升跟手度。
    registerOptional('botmode: screen ws upgrade route', () => scope.webServer.registerUpgrade({
      path: '/botmode/api/screen/ws',
      handler: (req, socket, head, peer) => {
        handleScreenWsUpgrade({ req, socket, head, screen, connection: scope.connection || ctx.get('connection'), peer, logger })
      },
    }))

    // Bot workspace terminal WS: same origin + DSH webServer admission, then a
    // per-Bot PTY. Keystrokes and Agent terminal operations share one stream.
    registerOptional('botmode: terminal ws upgrade route', () => terminals.registerUpgrade(scope.webServer))
    scope.effect(() => () => terminals.dispose(), 'botmode: terminal dispose')

    // Host physical screen WS streaming & control proxy (opt-in via settings.system.hostScreen.enabled).
    registerOptional('botmode: host-screen ws upgrade route', () => scope.webServer.registerUpgrade({
      path: '/botmode/api/host-screen/ws',
      handler: (req, socket, head, peer) => {
        const connection = scope.connection || ctx.get('connection')
        if (peer === undefined && connection) {
          let rejection
          if (typeof connection.requestRejection === 'function') rejection = connection.requestRejection(req)
          else if (typeof connection.admit === 'function') {
            const admission = connection.admit(req)
            rejection = admission && typeof admission === 'object' ? admission.rejection : undefined
          }
          if (rejection !== undefined) {
            try {
              socket.write(`HTTP/1.1 ${rejection === 401 ? 401 : 403} ${rejection === 401 ? 'Unauthorized' : 'Forbidden'}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`)
              socket.destroy()
            } catch {}
            return
          }
        }
        void hostScreen.handleWsUpgrade({ req, socket, head })
      },
    }))
  })

  logger?.info?.(`botmode: state at ${store.root}`)
}
