/**
 * Bot mode live steer (`next-step`) & queue (`next-turn`) tests.
 *
 * Verifies that interactive user messages delivered while a Bot is busy bypass
 * the plugin's private JS Promise FIFO (`#chains`) and inject directly into DSH
 * native `agent.inbox` via `agent.steer()` / `agent.followup()` with `source.rpcId`,
 * including during the memory-prefetch race window before the initial turn starts.
 */
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { BotStore } from '../modules/settings/store.js'
import { Dispatcher } from '../modules/bot-core/runtime/dispatch.js'
import { BotApi } from '../modules/api/index.js'

const logger = { info() {}, warn() {}, error() {} }

const createDeferred = () => {
  let resolve
  let reject
  const promise = new Promise((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

const createFakeAgent = (sessionId) => {
  const events = []
  let seq = 0
  let running = false
  let idleGate = null
  const steered = []
  const followed = []
  const inbox = { nextStep: [], nextTurn: [] }

  const session = {
    id: sessionId,
    ownEvents: () => events,
    append(type, data) {
      events.push({ seq: ++seq, type, data })
    },
  }

  const agent = {
    session,
    inbox,
    steered,
    followed,
    get status() { return running ? 'running' : 'idle' },
    isIdle() { return !running },
    steer(message) {
      steered.push(message)
      inbox.nextStep.push(message)
      session.append('agent/inbox/spliced', { target: 'next-step', inserted: [message] })
    },
    followup(message) {
      followed.push(message)
      if (!running) {
        running = true
        idleGate = createDeferred()
        session.append('user/message', message)
      } else {
        inbox.nextTurn.push(message)
        session.append('agent/inbox/spliced', { target: 'next-turn', inserted: [message] })
      }
    },
    async whenIdle() {
      if (!running || !idleGate) return
      await idleGate.promise
    },
    finishAllTurns(replyText = 'done') {
      inbox.nextStep.length = 0
      inbox.nextTurn.length = 0
      session.append('assistant/message', {
        message: { role: 'assistant', content: [{ type: 'text', text: replyText }] },
      })
      running = false
      const gate = idleGate
      idleGate = null
      gate?.resolve()
    },
    model: {
      current: () => ({ provider: 'deepseek', model: 'deepseek-chat' }),
      select() {},
    },
  }

  return agent
}

const root = mkdtempSync(join(tmpdir(), 'botmode-steer-queue-'))
try {
  process.env.DSH_HOME = join(root, 'dsh')
  const store = new BotStore(join(root, 'dsh', 'botmode'))
  await store.load()

  const botDir = join(store.botsRoot, 'worker')
  mkdirSync(botDir, { recursive: true })
  await store.mutate((state) => {
    state.bots.push({
      id: 'bot1',
      name: 'Worker',
      dir: botDir,
      sessionId: 'sess-1',
      chats: [],
    })
  })

  const fakeAgent = createFakeAgent('sess-1')
  const agentsMap = new Map([['sess-1', fakeAgent]])
  let flushCount = 0
  const sessions = {
    async flush() { flushCount += 1 },
  }
  const ctx = {
    get(key) {
      if (key === 'agents') return agentsMap
      if (key === 'sessions') return sessions
      if (key === 'sessionController') {
        return {
          async resolveAgent(id) {
            const agent = agentsMap.get(id)
            return agent ? { agent } : { error: new Error(`not found: ${id}`) }
          },
          async create() { return { sessionId: 'sess-1' } },
        }
      }
      return undefined
    },
    on() { return () => {} },
  }

  // Case 1: Busy Bot receives `steer` and `queue` immediately into native agent.inbox.
  {
    const dispatcher = new Dispatcher(ctx, store, logger)
    const turn1 = dispatcher.enqueue('bot1', '第一个长任务', { source: 'chat', requestId: 'req-turn-1' })

    // Wait briefly for turn1 to call agent.followup and enter running state.
    for (let i = 0; i < 20 && fakeAgent.status !== 'running'; i += 1) {
      await new Promise((r) => setTimeout(r, 10))
    }
    assert.equal(fakeAgent.status, 'running', 'turn 1 should put agent into running state')
    assert.equal(fakeAgent.followed.length, 1)
    assert.equal(fakeAgent.followed[0].source?.rpcId, 'req-turn-1')

    // Send a `steer` message while running: must bypass #chains and hit agent.steer immediately.
    const steerRes = await dispatcher.deliverLive('bot1', '先看日志再改代码', {
      source: 'chat',
      mode: 'steer',
      requestId: 'req-steer-1',
    })
    assert.equal(steerRes.ok, true)
    assert.equal(steerRes.delivered, 'steer')
    assert.equal(steerRes.mode, 'steer')
    assert.equal(fakeAgent.steered.length, 1, 'steer should immediately invoke agent.steer')
    assert.equal(fakeAgent.steered[0].source?.rpcId, 'req-steer-1')
    assert.equal(fakeAgent.steered[0].content[0].text, '先看日志再改代码')

    // Send a `queue` message while running: must hit agent.followup into nextTurn immediately.
    const queueRes = await dispatcher.deliverLive('bot1', '顺便跑下单测', {
      source: 'chat',
      mode: 'queue',
      requestId: 'req-queue-1',
    })
    assert.equal(queueRes.ok, true)
    assert.equal(queueRes.delivered, 'queue')
    assert.equal(queueRes.mode, 'queue')
    assert.equal(fakeAgent.inbox.nextStep.length, 1)
    assert.equal(fakeAgent.inbox.nextTurn.length, 1)
    assert.equal(fakeAgent.inbox.nextTurn[0].source?.rpcId, 'req-queue-1')
    assert.equal(fakeAgent.inbox.nextTurn[0].content[0].text, '顺便跑下单测')
    assert.equal(dispatcher.queueDepth('bot1'), 2, 'queueDepth should reflect native inbox nextStep + nextTurn')
    assert.deepEqual(dispatcher.queueItems('bot1').map(item => [item.mode, item.text, item.chatId]), [
      ['steer', '先看日志再改代码', ''],
      ['queue', '顺便跑下单测', ''],
    ])
    assert.ok(flushCount >= 2, 'deliverLive should best-effort flush session')

    fakeAgent.finishAllTurns('已按插话和排队完成')
    const settled = await turn1
    assert.equal(settled.ok, true)
    assert.equal(dispatcher.queueDepth('bot1'), 0)
  }

  // Case 2: Steer/queue arriving during memory prefetch window (before agent.followup starts)
  // must be buffered and flushed straight into native agent.inbox right after turn 1 starts.
  {
    const prefetchGate = createDeferred()
    const fakeAgent2 = createFakeAgent('sess-1')
    agentsMap.set('sess-1', fakeAgent2)
    const memoryStub = {
      async prefetchForBot() {
        await prefetchGate.promise
        return { text: '<relevant-memories>memo</relevant-memories>' }
      },
      async syncTurnForBot() {},
    }
    const dispatcher = new Dispatcher(ctx, store, logger, null, memoryStub)
    const turn1 = dispatcher.enqueue('bot1', '启动任务', { source: 'chat', requestId: 'req-init' })

    // Wait until #runTurn is active in prefetch (agent still idle).
    for (let i = 0; i < 20 && !dispatcher.isRunning('bot1'); i += 1) {
      await new Promise((r) => setTimeout(r, 10))
    }
    assert.equal(dispatcher.isRunning('bot1'), true)
    assert.equal(fakeAgent2.status, 'idle', 'agent should still be idle during memory prefetch')

    const earlySteer = await dispatcher.deliverLive('bot1', '中途插话', {
      source: 'chat',
      mode: 'steer',
      requestId: 'req-early-steer',
    })
    assert.equal(earlySteer.ok, true)
    assert.equal(earlySteer.delivered, 'steer')
    assert.equal(dispatcher.queueDepth('bot1'), 1, 'pending live delivery should count toward queueDepth')
    assert.deepEqual(dispatcher.queueItems('bot1').map(item => [item.mode, item.text]), [['steer', '中途插话']])

    // Unblock prefetch -> turn1 starts and flushes earlySteer into agent.steer!
    prefetchGate.resolve()
    for (let i = 0; i < 20 && fakeAgent2.steered.length === 0; i += 1) {
      await new Promise((r) => setTimeout(r, 10))
    }
    assert.equal(fakeAgent2.status, 'running')
    assert.equal(fakeAgent2.steered.length, 1, 'buffered steer should flush directly to agent.steer')
    assert.equal(fakeAgent2.steered[0].source?.rpcId, 'req-early-steer')
    assert.equal(fakeAgent2.steered[0].content[0].text, '中途插话')

    fakeAgent2.finishAllTurns('ok')
    await turn1
  }

  // Case 3: BotApi.dispatchBot forwards mode, requestId, chatId, source to dispatcher.deliverLive.
  {
    let captured = null
    const fakeDispatcher = {
      cancelSession() {},
      status() { return { busy: {}, last: {} } },
      async deliverLive(botId, text, options) {
        captured = { botId, text, options }
        return { ok: true, accepted: true, delivered: options.mode || 'queue', mode: options.mode || 'queue', queued: 1 }
      },
    }
    const api = new BotApi({ ctx, store, dispatcher: fakeDispatcher, logger })
    const res = await api.dispatchBot({
      botId: 'bot1',
      text: '立刻切方案 B',
      mode: 'steer',
      requestId: 'bot-req-42',
      chatId: 'chat-sub-1',
      source: 'chat',
    })
    assert.equal(res.ok, true)
    assert.equal(res.delivered, 'steer')
    assert.equal(captured.botId, 'bot1')
    assert.equal(captured.text, '立刻切方案 B')
    assert.equal(captured.options.mode, 'steer')
    assert.equal(captured.options.requestId, 'bot-req-42')
    assert.equal(captured.options.chatId, 'chat-sub-1')
    assert.equal(captured.options.source, 'chat')
  }

  console.log('bot steer/queue tests: all passed')
} finally {
  rmSync(root, { recursive: true, force: true })
}
