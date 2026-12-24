/**
 * Comprehensive unit & integration tests for the 6 Bot human-intervention &
 * browser-takeover governance rules:
 *  1. Self-solve first (CAPTCHA / human challenge) & no mid-solve questions
 *  2. Interactive-chat-only takeover & resume in place
 *  3. No takeover from routines / background / proactive / webhook / web-app tasks
 *  4. Takeover !== authorization (one-shot confirmation cards; no blind replay)
 *  5. Exclusive human control during takeover (block L2/L3/MCP/vault concurrency)
 *  6. Unsupported personal auth factors (passkey / MFA / biometric / QR) go straight to human
 */
import assert from 'node:assert/strict'
import http from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  InterventionTracker,
  classifyHelpRequest,
  evaluateTakeoverRequest,
  formatTakeoverCard,
  isBrowserOrScreenToolCall,
  isCaptchaOrChallengeQuestion,
  isSelfSolveAttemptToolCall,
  isTakeoverAllowedForSource,
} from '../modules/virtual-screen/host/intervention-policy.js'
import { BotStore } from '../modules/settings/store.js'
import { Approvals } from '../modules/bot-core/security/approvals.js'
import { ScreenBridge } from '../modules/virtual-screen/host/screen.js'
import { apply as applyBotMode } from '../index.js'

const tinyJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xd9])

function startMockGateway() {
  let locked423 = false
  let clickCount = 0
  let helpCount = 0
  let releaseCount = 0
  const stateByBot = new Map()

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1')
    const chunks = []
    for await (const c of req) chunks.push(c)
    const send = (status, data) => {
      res.statusCode = status
      res.setHeader('content-type', 'application/json')
      res.end(JSON.stringify(data))
    }

    if (url.pathname === '/healthz') {
      return send(200, { ok: true, api_version: 4, capabilities: ['ensure', 'system_info'], bots: stateByBot.size })
    }
    const ensureMatch = /^\/api\/screens\/([^/]+)\/ensure$/.exec(url.pathname)
    if (ensureMatch && req.method === 'POST') {
      const botId = decodeURIComponent(ensureMatch[1])
      if (!stateByBot.has(botId)) {
        stateByBot.set(botId, { bot_id: botId, state: 'AGENT_ACTIVE', healthy: true, epoch: 1 })
      }
      return send(200, { ...stateByBot.get(botId), agent_token: `tok_${botId}` })
    }
    const takeoverMatch = /^\/api\/screens\/([^/]+)\/takeover$/.exec(url.pathname)
    if (takeoverMatch && req.method === 'POST') {
      const botId = decodeURIComponent(takeoverMatch[1])
      locked423 = true
      stateByBot.set(botId, { bot_id: botId, state: 'HUMAN_TAKEOVER', healthy: true, epoch: 2 })
      return send(200, { bot_id: botId, state: 'HUMAN_TAKEOVER', token: 'htok_1', stream_url: `/vnc/${botId}/vnc.html` })
    }
    const releaseMatch = /^\/api\/screens\/([^/]+)\/release$/.exec(url.pathname)
    if (releaseMatch && req.method === 'POST') {
      const botId = decodeURIComponent(releaseMatch[1])
      locked423 = false
      releaseCount += 1
      stateByBot.set(botId, { bot_id: botId, state: 'AGENT_ACTIVE', healthy: true, epoch: 3 })
      return send(200, { bot_id: botId, state: 'AGENT_ACTIVE' })
    }
    if (/^\/api\/screens\/([^/]+)\/preview$/.test(url.pathname)) {
      res.statusCode = 200
      res.setHeader('content-type', 'image/jpeg')
      res.end(tinyJpeg)
      return
    }
    if (/^\/api\/agent\/([^/]+)\/request_help$/.test(url.pathname) && req.method === 'POST') {
      helpCount += 1
      return send(200, { ok: true, state: 'NEED_HUMAN' })
    }
    if (/^\/api\/agent\/([^/]+)\/click$/.test(url.pathname) && req.method === 'POST') {
      if (locked423) {
        return send(423, { detail: 'Human in control', state: 'HUMAN_TAKEOVER', hint: '人类正在接管虚拟屏' })
      }
      clickCount += 1
      return send(200, { ok: true, state: 'AGENT_ACTIVE', epoch: 2 })
    }
    if (/^\/api\/agent\/([^/]+)\/screenshot$/.test(url.pathname)) {
      res.statusCode = 200
      res.setHeader('content-type', 'image/jpeg')
      res.setHeader('x-screen-width', '1280')
      res.setHeader('x-screen-height', '720')
      res.setHeader('x-screen-state', 'AGENT_ACTIVE')
      res.setHeader('x-lease-epoch', '2')
      res.end(tinyJpeg)
      return
    }
    send(404, { detail: 'not found' })
  })

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address()
      resolve({
        url: `http://127.0.0.1:${addr.port}`,
        setLocked: (v) => { locked423 = v },
        stats: () => ({ clickCount, helpCount, releaseCount }),
        close: () => new Promise(r => server.close(r)),
      })
    })
  })
}

// ---------------------------------------------------------------------------
// 1. Pure Policy Unit Tests (Rules 1 - 6)
// ---------------------------------------------------------------------------

// Rule 2 & 3: Task origin gating
for (const allowed of ['chat', 'room', 'room_chat', 'command', 'user', 'dm']) {
  assert.equal(isTakeoverAllowedForSource(allowed), true, `source=${allowed} should allow takeover`)
}
for (const forbidden of [
  'routine', 'cron', 'schedule', 'scheduled',
  'background', 'proactive', 'auto', 'daemon', 'reflection',
  'webapp', 'web_app', 'external_app', 'app', 'embed',
  'webhook', 'service', 'agent', 'unknown', '',
]) {
  assert.equal(isTakeoverAllowedForSource(forbidden), false, `source=${forbidden} must NEVER allow takeover`)
}
// Even if source looks like chat, session kind='routine' is hard-blocked.
assert.equal(isTakeoverAllowedForSource('chat', { kind: 'routine' }), false)

// Rule 1: CAPTCHA / human challenge must self-solve first (reject before >=2 attempts & tried)
{
  const early = evaluateTakeoverRequest({
    category: 'captcha',
    reason: '页面弹出 Cloudflare Turnstile 人机挑战和滑块验证码',
    tried: '',
    source: 'chat',
    selfSolveAttempts: 0,
  })
  assert.equal(early.allowed, false)
  assert.equal(early.code, 'self_solve_required')
  assert.equal(early.attemptsObserved, 0)

  const oneTry = evaluateTakeoverRequest({
    category: 'captcha',
    reason: '滑块验证码未能通过',
    tried: '已用 screen_drag 拖动一次滑块',
    source: 'chat',
    selfSolveAttempts: 1,
  })
  assert.equal(oneTry.allowed, false)
  assert.equal(oneTry.code, 'self_solve_required')
  assert.equal(oneTry.attemptsObserved, 1)

  const exhausted = evaluateTakeoverRequest({
    category: 'captcha',
    reason: '连续三次滑块验证码和刷新后的图形验证码均失败，需要人工过验证',
    tried: '已用 agent-browser 和 screen_drag 尝试拖动滑块 2 次并刷新更换验证码仍失败',
    source: 'chat',
    selfSolveAttempts: 2,
  })
  assert.equal(exhausted.allowed, true)
  assert.equal(exhausted.lane, 'self_solve_exhausted')

  // Site explicitly blocks automation -> allowed immediately with evidence
  const blocked = evaluateTakeoverRequest({
    category: 'automation_blocked',
    automationBlocked: true,
    reason: '网站返回 Access Denied 403，明确提示检测到自动化浏览器被 WAF 拦截',
    tried: '切换常规 Chrome 打开仍返回相同反爬拦截页',
    source: 'chat',
    selfSolveAttempts: 0,
  })
  assert.equal(blocked.allowed, true)
  assert.equal(blocked.lane, 'automation_blocked')
}

// Rule 1: Detect mid-solve CAPTCHA questions via ask_user_question
assert.equal(
  isCaptchaOrChallengeQuestion([{ header: '验证码', question: '请告诉我图里的验证码字符是多少？' }]),
  true,
)
assert.equal(
  isCaptchaOrChallengeQuestion([{ header: '偏好', question: '报告要导出成 PDF 还是 Markdown？' }]),
  false,
)

// Rule 3: Unattended / scheduled / background / web-app tasks NEVER allowed takeover
for (const src of ['routine', 'background', 'proactive', 'webapp', 'web_app', 'webhook', 'service', 'agent']) {
  // Even for passkey or automation_blocked, Rule 3 still forbids takeover!
  const res = evaluateTakeoverRequest({
    category: 'passkey',
    reason: '登录页面要求使用硬件 Passkey 验证本人身份',
    source: src,
    selfSolveAttempts: 5,
  })
  assert.equal(res.allowed, false, `source=${src} must reject takeover even on passkey`)
  assert.equal(res.code, 'takeover_not_allowed')
  assert.equal(res.fallback, 'report_needs_attention')
}

// Rule 4: Takeover !== authorization (purchase, disclosure, ambiguous_retry, confirm)
for (const cat of ['payment', 'purchase', 'confirm', 'disclosure', 'ambiguous_retry', 'irreversible']) {
  const res = evaluateTakeoverRequest({
    category: cat,
    reason: '请确认提交订单并付款 199 元',
    tried: '已进入结算页',
    source: 'chat',
    selfSolveAttempts: 4,
  })
  assert.equal(res.allowed, false, `category=${cat} must not use takeover for authorization`)
  assert.equal(res.code, 'authorization_requires_card')
  assert.equal(res.fallback, 'request_action_confirmation')
}
// Even disguised as category='manual', purchase/disclosure/ambiguous retry is intercepted.
{
  const disguised = evaluateTakeoverRequest({
    category: 'manual',
    reason: '上次提交付款请求超时结果未知，需要你接管确认是否重试付款',
    tried: '刷新两次页面不确定是否扣款成功',
    source: 'chat',
    selfSolveAttempts: 3,
  })
  assert.equal(disguised.allowed, false)
  assert.equal(disguised.code, 'authorization_requires_card')
}

  // Rule 6: Unsupported personal auth factors bypass self-solve retry gate in user chats
  const vagueRes = evaluateTakeoverRequest({
    category: 'passkey',
    reason: '需要人工接管一下',
    source: 'chat',
    selfSolveAttempts: 0,
  })
  assert.equal(vagueRes.allowed, false)
  assert.equal(vagueRes.code, 'reason_too_vague')

  // Structured card reason formatting (including sanitizing low-level 423 gateway hints)
  const card423 = formatTakeoverCard({
    category: 'human_takeover',
    lane: 'human_takeover',
    reason: '人类接管期间连截图都拒绝（人可能在输入凭据）；交还后再取图',
    failedAction: 'screenshot',
  })
  assert.equal(card423.reasonLabel, '屏幕正由你接管中')
  assert.ok(!card423.displayReason.includes('连截图都拒绝'), 'must not leak low-level 423 debug text onto user card')
  assert.match(card423.displayReason, /【接管原因：屏幕正由你接管中】/)
  assert.match(card423.displayReason, /查看当前画面/)

  const cardMfa = formatTakeoverCard({
    category: 'mfa',
    lane: 'human_only_auth',
    reason: 'iCloud 登录页要求输入受信任设备 6 位双重认证码',
    actionRequired: '请在虚拟屏输入手机收到的 6 位验证码后点击交还',
    tried: '已通过密码箱自动填入密码并提交',
  })
  assert.equal(cardMfa.reasonLabel, '二次验证 (MFA / 2FA)')
  assert.match(cardMfa.displayReason, /【接管原因：二次验证 \(MFA \/ 2FA\)】iCloud/)
  assert.match(cardMfa.displayReason, /需要你：请在虚拟屏输入/)
  assert.match(cardMfa.displayReason, /Bot 已尝试：已通过密码箱/)

  for (const cat of ['passkey', 'mfa', 'biometric', 'qr_login', 'sms_otp', 'hardware_key']) {
  const res = evaluateTakeoverRequest({
    category: cat,
    reason: `站点要求本人完成 ${cat} 验证`,
    source: 'chat',
    selfSolveAttempts: 0,
  })
  assert.equal(res.allowed, true, `personal auth factor ${cat} should go straight to user in chat`)
  assert.equal(res.lane, 'human_only_auth')
}
// Plain password login reminds to use password vault first
{
  const pwd = evaluateTakeoverRequest({
    category: 'login',
    reason: '当前页面需要输入密码完成登录',
    source: 'chat',
    selfSolveAttempts: 0,
  })
  assert.equal(pwd.allowed, false)
  assert.equal(pwd.code, 'vault_preferred')
  assert.equal(classifyHelpRequest({ category: 'login', reason: '页面弹出 WebAuthn Passkey 验证' }).lane, 'human_only_auth')
}

// Rule 5: Browser/screen tool detection & self-solve attempt detection
assert.equal(isBrowserOrScreenToolCall('screen_click', { x: 1, y: 2 }), true)
assert.equal(isBrowserOrScreenToolCall('screen_screenshot', {}), true)
assert.equal(isBrowserOrScreenToolCall('vault_fill', { origin: 'https://a.test' }), true)
assert.equal(isBrowserOrScreenToolCall('mcp__playwright__click', {}), true)
assert.equal(isBrowserOrScreenToolCall('mcp__cua-driver__computer', { view: 1, actions: [{ click: {} }] }), true)
assert.equal(isSelfSolveAttemptToolCall('mcp__cua-driver__apps', {}), false)
assert.equal(isSelfSolveAttemptToolCall('mcp__cua-driver__computer', { view: 1, actions: [{ click: {} }] }), true)
assert.equal(isBrowserOrScreenToolCall('bash', { command: 'agent-browser open https://example.com' }), true)
assert.equal(isBrowserOrScreenToolCall('bash', { command: 'google-chrome https://example.com' }), true)
assert.equal(isBrowserOrScreenToolCall('bash', { command: 'ls -la /tmp' }), false)
assert.equal(isBrowserOrScreenToolCall('read', { path: '/tmp/a.txt' }), false)

assert.equal(isSelfSolveAttemptToolCall('screen_screenshot', {}), false)
assert.equal(isSelfSolveAttemptToolCall('screen_windows', {}), false)
assert.equal(isSelfSolveAttemptToolCall('screen_click', { x: 10, y: 20 }), true)
assert.equal(isSelfSolveAttemptToolCall('screen_drag', { x1: 1, y1: 1, x2: 50, y2: 1 }), true)
assert.equal(isSelfSolveAttemptToolCall('bash', { command: 'agent-browser click @e5' }), true)
assert.equal(isSelfSolveAttemptToolCall('bash', { command: 'agent-browser --version' }), false)

// ---------------------------------------------------------------------------
// 2. Approvals & ScreenBridge Integration Tests (Rules 3, 4, 5)
// ---------------------------------------------------------------------------
const dir = await mkdtemp(join(tmpdir(), 'botmode-intervention-test-'))
const gw = await startMockGateway()

try {
  const store = new BotStore(dir)
  await store.load()
  const bot = { id: 'bot_gov_01', name: '办公助手', role: 'Ops', approvalPolicy: 'always', sessionId: 'sess_primary_1' }
  await store.mutate((s) => { s.bots.push(bot) })

  const approvals = new Approvals(store, console)
  const tracker = new InterventionTracker()
  const screen = new ScreenBridge({ approvals, interventionTracker: tracker, logger: console, gatewayUrl: gw.url })

  // Rule 4: forceCard + onceOnly ignores approvalPolicy='always' and rejects 'session'/'always' decisions
  const cardPromise = approvals.ask(bot, {
    toolName: 'confirm:purchase',
    reason: '[购买/支付确认] 下单办公用品 299 元',
  }, {
    sessionId: bot.sessionId,
    forceCard: true,
    onceOnly: true,
    actionKind: 'purchase',
  })
  await new Promise(r => setTimeout(r, 15))
  const pendingCards = approvals.list()
  assert.equal(pendingCards.length, 1)
  assert.equal(pendingCards[0].onceOnly, true)
  assert.equal(pendingCards[0].actionKind, 'purchase')
  await assert.rejects(
    () => approvals.decide(pendingCards[0].id, 'always'),
    /only allows "once" or "deny"/,
  )
  await assert.rejects(
    () => approvals.decide(pendingCards[0].id, 'session'),
    /only allows "once" or "deny"/,
  )
  await approvals.decide(pendingCards[0].id, 'once')
  assert.equal(await cardPromise, 'allowed-once')

  // Rule 5: Human takeover marks exclusive human control and release clears it
  assert.equal(screen.isHumanControlling(bot.id), false)
  await screen.takeover(bot.id, 'user manual check')
  assert.equal(screen.isHumanControlling(bot.id), true)

  // Rule 3: Unattended task hitting 423 NEVER creates a screenHelp card
  const blockedUnattended = await screen.click(bot, { x: 100, y: 100, takeoverAllowed: false })
  assert.equal(blockedUnattended.ok, false)
  assert.equal(blockedUnattended.blockedByHuman, true)
  assert.equal(blockedUnattended.takeoverNotAllowed, true)
  assert.equal(approvals.listScreenHelps().length, 0)

  // Rule 4 & 5: Interactive chat hitting 423 waits for human release and DOES NOT blindly replay stale click
  const clicksBefore = gw.stats().clickCount
  const chatClickPromise = screen.click(bot, { x: 100, y: 100, takeoverAllowed: true })
  await new Promise(r => setTimeout(r, 25))
  const helps423 = approvals.listScreenHelps()
  assert.equal(helps423.length, 1)
  gw.setLocked(false)
  await approvals.decideScreenHelp(helps423[0].id, 'release', '已手动点完')
  const chatClickRes = await chatClickPromise
  assert.equal(chatClickRes.ok, true)
  assert.equal(chatClickRes.resumedAfterTakeover, true)
  assert.equal(chatClickRes.actionSkipped, true)
  assert.equal(chatClickRes.authorizationGranted, false)
  assert.equal(gw.stats().clickCount, clicksBefore, 'stale mutating click must NOT be replayed blindly after takeover')
  assert.equal(screen.isHumanControlling(bot.id), false)

  // Rule 2 & 4: requestHelp returns authorizationGranted=false and clear post-takeover boundary notice
  const helpPromise = screen.requestHelp(bot, {
    category: 'passkey',
    lane: 'human_only_auth',
    source: 'chat',
    reason: '需要用户使用本机 Passkey 完成登录',
  })
  await new Promise(r => setTimeout(r, 25))
  assert.equal(screen.isHumanControlling(bot.id), true, 'Bot must step aside while human help is pending')
  const activeHelps = approvals.listScreenHelps()
  assert.equal(activeHelps.length, 1)
  assert.equal(activeHelps[0].lane, 'human_only_auth')
  assert.equal(activeHelps[0].source, 'chat')
  assert.equal(activeHelps[0].reasonLabel, 'Passkey / 本机密钥验证')
  assert.match(activeHelps[0].reason, /【接管原因：Passkey \/ 本机密钥验证】/)
  await approvals.decideScreenHelp(activeHelps[0].id, 'release', '已过 Passkey')
  const helpOut = await helpPromise
  assert.equal(helpOut.ok, true)
  assert.equal(helpOut.released, true)
  assert.equal(helpOut.authorizationGranted, false)
  assert.match(helpOut.postTakeoverNotice, /接管 ≠ 授权/)
  assert.equal(screen.isHumanControlling(bot.id), false)

  // -------------------------------------------------------------------------
  // 3. End-to-End Host Plugin Wiring Test (index.js hooks & tools)
  // -------------------------------------------------------------------------
  const dshHome = join(dir, 'dsh-home')
  const prevDshHome = process.env.DSH_HOME
  const prevGateway = process.env.BOTSCREEN_GATEWAY
  process.env.DSH_HOME = dshHome
  process.env.BOTSCREEN_GATEWAY = gw.url

  try {
    const handlers = new Map()
    const scopedTools = new Map()
    const effects = []
    const services = new Map()
    let registeredAgent = null

    const mockSession = {
      id: 'sess_e2e_bot',
      header: { id: 'sess_e2e_bot', cwd: join(dshHome, 'botmode', 'bots', 'e2e-bot') },
      ownEvents: () => [],
      append: () => {},
    }
    const mockAgent = {
      session: mockSession,
      cwd: mockSession.header.cwd,
      model: { current: () => null, select: () => {} },
      followup: () => {},
      ctx: {
        get: (k) => {
          if (k === 'tools') {
            return {
              definitions: () => [],
              restrict: () => () => {},
              register: (def) => {
                scopedTools.set(def.name, def)
                return () => { scopedTools.delete(def.name) }
              },
            }
          }
          if (k === 'systemPrompt') return { section: () => () => {} }
          if (k === 'approval') return { setPolicy: () => {} }
          return undefined
        },
        effect: (fn) => {
          const dispose = fn?.()
          if (typeof dispose === 'function') effects.push(dispose)
        },
      },
    }

    const mockCtx = {
      logger: { info: () => {}, warn: () => {}, error: () => {} },
      commands: { register: () => () => {} },
      tools: { guard: () => () => {} },
      sessions: { flush: async () => {} },
      on: (event, fn) => {
        handlers.set(event, fn)
        return () => { handlers.delete(event) }
      },
      effect: (fn) => {
        const dispose = fn?.()
        if (typeof dispose === 'function') effects.push(dispose)
      },
      provide: (name, svc) => { services.set(name, svc) },
      inject: () => {},
      reflect: {
        provide: (name, svc) => {
          services.set(name, svc)
          return () => { services.delete(name) }
        },
      },
      get: (k) => {
        if (k === 'sessionController') {
          return {
            resolveAgent: async () => ({ agent: mockAgent }),
            create: async () => ({ sessionId: mockSession.id }),
          }
        }
        return undefined
      },
    }

    applyBotMode(mockCtx)
    const botSvc = services.get('bots')
    assert.ok(botSvc, 'bots service should be registered')
    const created = await botSvc.create({ name: '测试办公Bot', role: 'Office', approvalPolicy: 'always' })
    // Attach our mock session id to the created bot and trigger agent/created
    const botStoreDirect = new BotStore(join(dshHome, 'botmode'))
    await botStoreDirect.load()
    await botStoreDirect.mutate((s) => {
      const target = s.bots.find(b => b.id === created.id)
      if (target) target.sessionId = mockSession.id
    })
    registeredAgent = mockAgent
    await handlers.get('agent/created')({ agent: registeredAgent })

    const helpTool = scopedTools.get('screen_request_help')
    const confirmTool = scopedTools.get('request_action_confirmation')
    assert.ok(helpTool, 'screen_request_help tool must be registered')
    assert.ok(confirmTool, 'request_action_confirmation tool must be registered')

    const execCtx = { agent: mockAgent }

    // 3a. Rule 1 via real screen_request_help tool: rejected before self-solve attempts
    const r1 = await helpTool.execute({
      category: 'captcha',
      reason: '登录页出现图形验证码和滑块挑战',
      tried: '刚开始看页面',
    }, execCtx)
    const r1Json = JSON.parse(r1.text)
    assert.equal(r1Json.ok, false)
    assert.equal(r1Json.code, 'self_solve_required')

    // 3b. Rule 1 via real user-questions/request hook: mid-solve CAPTCHA question is rejected
    await assert.rejects(
      () => handlers.get('user-questions/request')({
        agent: mockAgent,
        questions: [{ id: 'q1', header: '验证码', question: '请帮我识别一下页面上的图形验证码' }],
      }, () => {}),
      /Rule 1: self-solve first/,
    )

    // 3c. Rule 4 via real screen_request_help tool: payment rejected & redirected to confirmation card
    const r4 = await helpTool.execute({
      category: 'payment',
      reason: '需要确认付款 500 元购买机票',
      tried: '已填好乘机人信息进入支付页',
    }, execCtx)
    const r4Json = JSON.parse(r4.text)
    assert.equal(r4Json.ok, false)
    assert.equal(r4Json.code, 'authorization_requires_card')
    assert.equal(r4Json.fallback, 'request_action_confirmation')

    // 3d. Rule 5 via real tools/pre-execute hook: while human holds control, bash agent-browser & screen_click are denied
    // Trigger takeover via screen_request_help with passkey (Rule 6) so human control is active
    const passkeyPending = helpTool.execute({
      category: 'passkey',
      reason: '网站登录要求本机 Passkey 验证',
    }, execCtx)
    await new Promise(r => setTimeout(r, 30))

    const preExec = handlers.get('tools/pre-execute')
    const deniedBash = preExec({
      agent: mockAgent,
      name: 'bash',
      arguments: { command: 'agent-browser open https://example.com' },
    }, () => ({ kind: 'allow' }))
    assert.equal(deniedBash.kind, 'deny')
    assert.match(deniedBash.reason, /Rule 5/)

    const deniedScreen = preExec({
      agent: mockAgent,
      name: 'screen_click',
      arguments: { x: 100, y: 100 },
    }, () => ({ kind: 'allow' }))
    assert.equal(deniedScreen.kind, 'deny')

    const deniedVaultFill = preExec({
      agent: mockAgent,
      name: 'vault_fill',
      arguments: { origin: 'https://example.com' },
    }, () => ({ kind: 'allow' }))
    assert.equal(deniedVaultFill.kind, 'deny')

    // Non-browser read tool is still allowed while waiting
    const allowedRead = preExec({
      agent: mockAgent,
      name: 'read',
      arguments: { path: '/tmp/notes.md' },
    }, () => ({ kind: 'allow' }))
    assert.equal(allowedRead.kind, 'allow')

    // Clean up effects (cancels pending screen help)
    for (const dispose of effects) {
      try { dispose() } catch (_e) { /* ignore */ }
    }
    const cancelledPasskey = await passkeyPending
    assert.equal(JSON.parse(cancelledPasskey.text).cancelled, true)
  } finally {
    if (prevDshHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevDshHome
    if (prevGateway === undefined) delete process.env.BOTSCREEN_GATEWAY
    else process.env.BOTSCREEN_GATEWAY = prevGateway
  }

  // -------------------------------------------------------------------------
  // 4. Active Turn Context Tracking (Routine on Primary Session & WebApp)
  // -------------------------------------------------------------------------
  {
    const { Dispatcher } = await import('../modules/bot-core/runtime/dispatch.js')
    const turnTracker = new InterventionTracker()
    const observedTurns = []
    const events = []
    let onIdleCb = null

    const fakeSession = {
      id: 'sess_primary_shared',
      header: { id: 'sess_primary_shared', cwd: dir },
      ownEvents: () => events,
      append: () => {},
    }
    const fakeAgent = {
      session: fakeSession,
      cwd: dir,
      model: { current: () => null, select: () => {} },
      isIdle: () => true,
      followup: () => {
        const cur = turnTracker.getActiveTurn(fakeSession.id)
        observedTurns.push({
          source: cur?.source,
          takeoverAllowed: cur?.takeoverAllowed,
          kind: cur?.kind,
        })
        events.push({
          seq: events.length,
          type: 'assistant/message',
          data: { message: { role: 'assistant', content: [{ type: 'text', text: 'done' }] } },
        })
        if (onIdleCb) onIdleCb()
      },
      on: (ev, cb) => {
        if (ev === 'idle') onIdleCb = cb
        return () => { if (onIdleCb === cb) onIdleCb = null }
      },
    }

    const fakeCtx = {
      sessions: { flush: async () => {} },
      get: (k) => (k === 'sessionController'
        ? { resolveAgent: async () => ({ agent: fakeAgent }), create: async () => ({ sessionId: fakeSession.id }) }
        : undefined),
    }

    const dispStore = new BotStore(join(dir, 'disp-store'))
    await dispStore.load()
    const sharedBot = { id: 'bot_shared_turn', name: '共享Bot', dir, sessionId: fakeSession.id }
    await dispStore.mutate((s) => { s.bots.push(sharedBot) })

    const disp = new Dispatcher(fakeCtx, dispStore, console, async () => {})
    disp.setInterventionTracker(turnTracker)

    // 4a. User chat turn -> takeoverAllowed = true
    await disp.enqueue(sharedBot.id, '帮我登录一下网站', { source: 'chat' })
    // 4b. Routine running on PRIMARY session -> takeoverAllowed = false
    await disp.enqueue(sharedBot.id, '定时巡检后台', { source: 'routine', routineId: 'rt_1', sessionMode: 'primary' })
    // 4c. Web-app initiated turn -> takeoverAllowed = false
    await disp.enqueue(sharedBot.id, '网页应用发起的数据同步', { source: 'webapp' })
    // 4d. Background proactive turn -> takeoverAllowed = false
    await disp.enqueue(sharedBot.id, '后台主动检查', { source: 'proactive' })

    assert.equal(observedTurns.length, 4)
    assert.deepEqual(observedTurns[0], { source: 'chat', takeoverAllowed: true, kind: 'primary' })
    assert.deepEqual(observedTurns[1], { source: 'routine', takeoverAllowed: false, kind: 'routine' })
    assert.deepEqual(observedTurns[2], { source: 'webapp', takeoverAllowed: false, kind: 'primary' })
    assert.deepEqual(observedTurns[3], { source: 'proactive', takeoverAllowed: false, kind: 'primary' })
    assert.equal(turnTracker.getActiveTurn(fakeSession.id), null, 'active turn must be cleared after completion')
  }

  console.log('✓ intervention-policy.test.mjs all assertions passed')
} finally {
  await gw.close()
  await rm(dir, { recursive: true, force: true })
}
