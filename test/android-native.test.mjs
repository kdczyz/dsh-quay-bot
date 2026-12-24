/**
 * Unit & integration tests for Android Track A1 (android-native) virtual screen backend.
 */
import assert from 'node:assert/strict'
import http from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { BotStore } from '../modules/settings/store.js'
import { Approvals } from '../modules/bot-core/security/approvals.js'
import { BotApi } from '../modules/api/index.js'
import { ScreenBridge } from '../modules/virtual-screen/host/screen.js'
import {
  ANDROID_NATIVE_BACKEND,
  detectAndroidNativeSupport,
  isAndroidAppRuntime,
} from '../modules/virtual-screen/host/android-native.js'
import { personaBlock, renderInitialMemory } from '../modules/bot-core/persona/persona.js'
import { discoverBotSkills, loadBotSkill } from '../modules/bot-core/persona/isolation.js'
import { BotMcpRegistry } from '../modules/bot-core/mcp/mcp.js'
import { isBrowserOrScreenToolCall, isSelfSolveAttemptToolCall } from '../modules/virtual-screen/host/intervention-policy.js'

const tinyJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xd9])

// 1. Platform detection rules
{
  const nonAndroid = detectAndroidNativeSupport({ env: {}, gatewayUrl: 'http://127.0.0.1:6200' })
  assert.equal(nonAndroid.isAndroidNative, false)

  const explicit = detectAndroidNativeSupport({
    env: { BOTSCREEN_PLATFORM: 'android-native', BOTSCREEN_GATEWAY: 'http://127.0.0.1:18200' },
  })
  assert.equal(explicit.isAndroidNative, true)
  assert.equal(explicit.supported, true)
  assert.equal(explicit.backend, ANDROID_NATIVE_BACKEND)
  assert.equal(explicit.status, 'ready')

  const inferred = detectAndroidNativeSupport({
    env: {
      QUAYBOT_DEVICE_BRIDGE_URL: 'http://127.0.0.1:41234',
      BOTSCREEN_GATEWAY: 'http://127.0.0.1:41235',
    },
  })
  assert.equal(inferred.isAndroidNative, true)
  assert.equal(inferred.supported, true)

  const missingGw = detectAndroidNativeSupport({
    env: { BOTSCREEN_PLATFORM: 'android-native' },
    gatewayUrl: '',
  })
  assert.equal(missingGw.isAndroidNative, true)
  assert.equal(missingGw.supported, false)
  assert.equal(missingGw.status, 'missing-gateway')
}

// 2. Mock Android native BotScreen v4 gateway
function startMockAndroidGateway() {
  const bots = new Map()
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1')
    const chunks = []
    for await (const c of req) chunks.push(c)
    const send = (status, data, headers = {}) => {
      res.statusCode = status
      res.setHeader('content-type', 'application/json')
      for (const [k, v] of Object.entries(headers)) res.setHeader(k, v)
      res.end(JSON.stringify(data))
    }

    if (req.headers['x-admin-token'] && req.headers['x-admin-token'] !== 'android-secret') {
      return send(401, { detail: 'invalid admin token' })
    }

    if (url.pathname === '/healthz') {
      return send(200, {
        ok: true,
        api_version: 4,
        backend: ANDROID_NATIVE_BACKEND,
        pid: 999999,
        capabilities: ['ensure', 'tile_stream', 'system_info', 'host_system', 'android_native'],
        bots: bots.size,
      })
    }

    const hostTelemetry = {
      ok: true,
      available: true,
      source: 'gateway',
      backend: ANDROID_NATIVE_BACKEND,
      hostname: 'Pixel-9-Pro',
      os: 'Android',
      arch: 'arm64',
      kernel: 'Android 15',
      platform: 'android-arm64',
      cgroup: false,
      available_mb: 3420,
      limit_mb: 8192,
      min_free_mb: 512,
      blocker: null,
      cpu: { usage_percent: 14.5, cores: 8, load_avg: { '1m': 0.9, '5m': 0.8, '15m': 0.7 } },
      memory: { total_mb: 8192, used_mb: 4772, available_mb: 3420, usage_percent: 58.3 },
      disk: { path: '/data', total_gb: 256, used_gb: 112, free_gb: 144, usage_percent: 43.8, mounts: [] },
      uptime: { seconds: 7200, days: 0, hours: 2, minutes: 0, secs: 0, formatted: '2小时 0分', formatted_en: '2h 0m' },
    }

    if (url.pathname === '/api/screens') {
      return send(200, { screens: [...bots.values()], host: hostTelemetry, backend: ANDROID_NATIVE_BACKEND })
    }
    if (url.pathname === '/api/system' || url.pathname === '/api/host/system') {
      return send(200, hostTelemetry)
    }

    const ensureM = /^\/api\/screens\/([^/]+)\/ensure$/.exec(url.pathname)
    if (ensureM && req.method === 'POST') {
      const botId = decodeURIComponent(ensureM[1])
      if (!bots.has(botId)) {
        bots.set(botId, {
          bot_id: botId,
          backend: ANDROID_NATIVE_BACKEND,
          state: 'STOPPED',
          healthy: false,
          epoch: 1,
          width: 960,
          height: 540,
          memory_bytes: 0,
        })
      }
      return send(200, { ...bots.get(botId), agent_token: `atok_${botId}` })
    }

    const startM = /^\/api\/screens\/([^/]+)\/start$/.exec(url.pathname)
    if (startM && req.method === 'POST') {
      const botId = decodeURIComponent(startM[1])
      const cur = bots.get(botId) || { bot_id: botId, epoch: 1 }
      cur.state = 'AGENT_ACTIVE'
      cur.healthy = true
      cur.memory_bytes = 52 * 1024 * 1024
      bots.set(botId, cur)
      return send(200, cur)
    }

    const shotM = /^\/api\/agent\/([^/]+)\/screenshot$/.exec(url.pathname)
    if (shotM) {
      res.statusCode = 200
      res.setHeader('content-type', 'image/jpeg')
      res.setHeader('x-screen-width', '960')
      res.setHeader('x-screen-height', '540')
      res.setHeader('x-screen-state', 'AGENT_ACTIVE')
      res.setHeader('x-lease-epoch', '1')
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
        close: () => new Promise(r => server.close(r)),
      })
    })
  })
}

const dir = await mkdtemp(join(tmpdir(), 'botmode-android-native-test-'))
const gw = await startMockAndroidGateway()

try {
  const androidInfo = detectAndroidNativeSupport({
    env: { BOTSCREEN_PLATFORM: 'android-native', BOTSCREEN_GATEWAY: gw.url },
  })
  const store = new BotStore(dir)
  await store.load()
  const bot = { id: 'bot_android_01', name: '移动研究助手', role: 'Research' }
  await store.mutate((s) => { s.bots.push(bot) })
  const approvals = new Approvals(store, console)

  const bridge = new ScreenBridge({
    approvals,
    logger: console,
    gatewayUrl: gw.url,
    adminToken: 'android-secret',
    autoSpawn: true, // even if true, android-native must NEVER attempt python/apt spawn
    androidPlatformInfo: androidInfo,
  })

  assert.equal(bridge.managedVmBackend(), ANDROID_NATIVE_BACKEND)
  assert.equal(bridge.isAndroidNativeLocal(), true)
  assert.equal(bridge.isManagedVmLocal(), false)
  assert.equal(bridge.canAutoStart(), false)
  assert.equal(bridge.diagnostics().backend, ANDROID_NATIVE_BACKEND)
  assert.equal(bridge.diagnostics().platform, 'android')

  const ensuredGw = await bridge.ensureGateway()
  assert.equal(ensuredGw.available, true)
  assert.equal(ensuredGw.spawned, false)
  assert.equal(ensuredGw.backend, ANDROID_NATIVE_BACKEND)

  const setup = await bridge.setupManagedVm()
  assert.equal(setup.ok, true)
  assert.equal(setup.backend, ANDROID_NATIVE_BACKEND)

  const started = await bridge.start(bot.id)
  assert.equal(started.state, 'AGENT_ACTIVE')

  const shot = await bridge.screenshot(bot)
  assert.equal(shot.ok, true)
  assert.equal(shot.width, 960)
  assert.equal(shot.height, 540)

  // BotApi must surface Android native real telemetry from gateway (not PRoot fake /proc/stat)
  const api = new BotApi({
    ctx: { get: () => undefined },
    store,
    dispatcher: { status: () => ({ busy: {}, last: {} }), inRoom: () => false },
    rooms: { state: () => ({}) },
    routines: {},
    approvals,
    screen: bridge,
    logger: console,
  })
  const listed = await bridge.listScreens()
  assert.equal(listed.backend, ANDROID_NATIVE_BACKEND)
  assert.equal(listed.host.hostname, 'Pixel-9-Pro')

  const sysInfo = await api.getSystemInfo()
  assert.equal(sysInfo.system.available, true)
  assert.equal(sysInfo.system.source, 'gateway')
  assert.equal(sysInfo.system.hostname, 'Pixel-9-Pro')
  assert.equal(sysInfo.system.cpu.cores, 8)
  assert.equal(sysInfo.system.memory.available_mb, 3420)

  // Offline android-native gateway must fail cleanly without trying to spawn python/apt
  const offlineBridge = new ScreenBridge({
    approvals,
    logger: console,
    gatewayUrl: 'http://127.0.0.1:1',
    autoSpawn: true,
    androidPlatformInfo: detectAndroidNativeSupport({
      env: { BOTSCREEN_PLATFORM: 'android-native', BOTSCREEN_GATEWAY: 'http://127.0.0.1:1' },
    }),
  })
  const offRes = await offlineBridge.ensureGateway()
  assert.equal(offRes.available, false)
  assert.equal(offRes.spawned, false)
  assert.equal(offRes.backend, ANDROID_NATIVE_BACKEND)

  // --- Android-only prompt engineering, MCP index, and browser automation skill isolation ---
  assert.equal(isAndroidAppRuntime({ QUAYBOT_ANDROID_APP: '1' }), true)
  assert.equal(isAndroidAppRuntime({}), false)

  const mcpReg = new BotMcpRegistry({ get: () => undefined }, store, console)

  // 1) Desktop mode must remain 100% untouched (no Android browser skill or mobile runtime prompt)
  const desktopPersona = await personaBlock(store, bot, store.state, {
    androidMobile: false,
    mcpPromptBlock: mcpReg.systemPromptIndexBlock({ androidMobile: false }),
  })
  assert.match(desktopPersona, /1280×720 Linux virtual desktop/)
  assert.match(desktopPersona, /browser-desktop-automation/)
  assert.match(desktopPersona, /cua-driver/)
  assert.doesNotMatch(desktopPersona, /QuayBot Android on-device DSH/)
  assert.doesNotMatch(desktopPersona, /android-browser-automation/)

  const desktopSkills = await discoverBotSkills(store, bot, { includeNormalSkills: false, androidMobile: false })
  assert.equal(desktopSkills.some(s => s.name === 'browser-desktop-automation'), true)
  assert.equal(desktopSkills.some(s => s.name === 'cua-driver'), true)
  assert.equal(desktopSkills.some(s => s.name === 'android-browser-automation'), false)

  // 2) Mobile Android DSH mode gets tailored prompt engineering, MCP pointers, and android-browser-automation skill
  const mobilePersona = await personaBlock(store, bot, store.state, {
    androidMobile: true,
    mcpPromptBlock: mcpReg.systemPromptIndexBlock({ androidMobile: true }),
  })
  assert.match(mobilePersona, /QuayBot Android on-device DSH/)
  assert.match(mobilePersona, /Browser Bot ID: `bot_android_01`/)
  assert.match(mobilePersona, /mcp__browser__\*/)
  assert.match(mobilePersona, /mcp__android__\*/)
  assert.match(mobilePersona, /android-browser-automation/)
  assert.doesNotMatch(mobilePersona, /1280×720 Linux virtual desktop/)

  const mobileMemory = renderInitialMemory(bot, store, { androidMobile: true })
  assert.match(mobileMemory, /android-browser-automation/)
  assert.match(mobileMemory, /mcp__browser__\*/)
  assert.match(mobileMemory, /mcp__android__\*/)

  const mobileSkills = await discoverBotSkills(store, bot, { includeNormalSkills: false, androidMobile: true })
  assert.equal(mobileSkills.some(s => s.name === 'android-browser-automation'), true)
  assert.equal(mobileSkills.some(s => s.name === 'browser-desktop-automation'), false)
  assert.equal(mobileSkills.some(s => s.name === 'cua-driver'), false)

  const loadedMobileSkill = await loadBotSkill(store, bot, 'android-browser-automation', {
    includeNormalSkills: false,
    androidMobile: true,
  })
  assert.ok(loadedMobileSkill?.content.includes('mcp__browser__browser_snapshot'))
  assert.ok(loadedMobileSkill?.content.includes('mcp__browser__browser_fill'))

  // 3) mcp__browser__* tools automatically integrate with takeover governance (Rule 1 & Rule 5)
  assert.equal(isBrowserOrScreenToolCall('mcp__browser__browser_click', { bot_id: bot.id, ref: 'e1' }), true)
  assert.equal(isSelfSolveAttemptToolCall('mcp__browser__browser_click', { bot_id: bot.id, ref: 'e1' }), true)
  assert.equal(isBrowserOrScreenToolCall('mcp__browser__browser_snapshot', { bot_id: bot.id }), true)

  console.log('✓ android-native.test.mjs all assertions passed')
} finally {
  await gw.close()
  await rm(dir, { recursive: true, force: true })
}
