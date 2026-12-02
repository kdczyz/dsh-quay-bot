/**
 * Delivery of Routine results and failure alerts.
 *
 * - `announce` (default): a durable notice, a message in the owning Bot's primary chat, and an
 *   external `routine_complete` notification when that channel is configured.
 * - `none`: nothing beyond the Run record.
 * - `room:<id>`: the Bot posts the result into that Group Room (it must still be a member).
 *
 * A reply of exactly `[SILENT]` (or the room `(pass)` token) means "nothing worth reporting" and is
 * never delivered. Failure alerts are sent only after retries are exhausted and are rate limited by
 * the caller (cooldown + same-error-once-a-day); a task set to `none` stays quiet on failure too.
 */
import { newId } from '../settings/store.js'
import { isPassReply } from '../bot-core/rooms/room-protocol.js'

export const MAX_NOTICES = 50
const NOTICE_TEXT_CHARS = 2000

export const isSilentReply = (text) => {
  const value = String(text ?? '').trim()
  return /^\[silent\]$/i.test(value) || isPassReply(value)
}

const oneLine = (value, limit) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, limit)

export class Deliverer {
  constructor({ store, rooms, dispatcher, notifications, logger }) {
    this.store = store
    this.rooms = rooms
    this.dispatcher = dispatcher
    this.notifications = notifications
    this.logger = logger
  }

  async #notice(routine, run, kind, title, text) {
    await this.store.mutate((state) => {
      state.routineNotices = Array.isArray(state.routineNotices) ? state.routineNotices : []
      state.routineNotices.push({
        id: newId('notice'),
        kind,
        routineId: routine.id,
        routineName: routine.name,
        botId: routine.botId,
        runId: run.runId,
        sessionId: run.sessionId ?? '',
        title,
        text: String(text ?? '').slice(0, NOTICE_TEXT_CHARS),
        read: false,
        at: new Date().toISOString(),
      })
      state.routineNotices = state.routineNotices.slice(-MAX_NOTICES)
    })
  }

  async #externalCompletion(routine, run, text) {
    if (typeof this.notifications?.notify !== 'function') return { delivered: 'none' }
    try {
      const result = await this.notifications.notify({
        kind: 'routine_complete',
        level: 'info',
        title: `Routine completed: ${routine.name}`,
        summary: String(text ?? '').slice(0, 8000),
        botName: this.store.bot(routine.botId)?.name ?? '',
        meta: {
          botId: routine.botId,
          routineId: routine.id,
          runId: run.runId,
          sessionId: run.sessionId ?? '',
        },
      })
      return { delivered: result?.ok === false ? 'failed' : 'external' }
    } catch (error) {
      this.logger?.warn?.(`botmode: routine ${routine.id} external completion delivery failed: ${String(error)}`)
      return { delivered: 'failed' }
    }
  }

  async #primaryCompletion(routine, run, text) {
    // A primary-session Routine already produced its reply in the destination; never duplicate it.
    if (routine.policy?.session === 'primary') return { delivered: 'primary-existing' }
    if (typeof this.dispatcher?.postRoutineResult !== 'function') return { delivered: 'none' }
    try {
      await this.dispatcher.postRoutineResult(routine.botId, [
        `定时任务完成：${routine.name}`,
        '',
        String(text ?? ''),
      ].join('\n'), { routineId: routine.id, runId: run.runId })
      return { delivered: 'primary' }
    } catch (error) {
      // The durable inbox remains available when a cold primary Session cannot be restored.
      this.logger?.warn?.(`botmode: routine ${routine.id} primary completion delivery failed: ${String(error)}`)
      return { delivered: 'failed' }
    }
  }

  /** @param event - `{ routine, run, outcome, alert, paused }` after the Run has settled. */
  async deliver({ routine, run, outcome, alert = false, paused = false }) {
    const mode = routine.policy?.deliver ?? 'announce'
    if (mode === 'none') return { delivered: 'none' }
    if (!outcome.ok) {
      if (!alert) return { delivered: 'none' }
      const lines = [`Run failed: ${oneLine(outcome.error, 400) || 'unknown error'}`]
      if (paused) lines.push(`The task was paused after ${routine.consecutiveFailures} consecutive failures.`)
      await this.#notice(routine, run, 'failure', `${routine.name} failed`, lines.join('\n'))
      return { delivered: 'announce' }
    }
    if (outcome.silent) return { delivered: 'none' }
    const text = String(outcome.text ?? '').trim() || `Scheduled task "${routine.name}" completed successfully.`

    if (mode.startsWith('room:')) {
      const roomId = mode.slice('room:'.length)
      const room = this.store.room(roomId)
      const bot = this.store.bot(routine.botId)
      if (room && bot && room.memberIds.includes(bot.id) && this.rooms?.appendAtomic) {
        try {
          await this.rooms.appendAtomic(roomId, {
            from: bot.id,
            name: bot.name,
            text: `[${routine.name}] ${text}`.slice(0, 8000),
            kind: 'message',
          })
          await this.#externalCompletion(routine, run, text)
          return { delivered: mode }
        } catch (error) {
          this.logger?.warn?.(`botmode: routine ${routine.id} room delivery failed: ${String(error)}`)
        }
      }
      // Fall through to the owning Bot's primary chat and inbox when the room is unavailable.
    }
    await this.#notice(routine, run, 'result', routine.name, text)
    const primary = await this.#primaryCompletion(routine, run, text)
    const external = await this.#externalCompletion(routine, run, text)
    return { delivered: 'announce', primary: primary.delivered, external: external.delivered }
  }
}
