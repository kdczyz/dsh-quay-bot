/**
 * Live stream of one Bot Session for the Bot page.
 *
 * The page cannot bind a Bot Session through the Client Session service (a Bot
 * Session lives under the Bot's own directory, so the Host-side list never
 * carries it). Instead the Host relays the same two things the real transcript
 * consumes:
 *   - durable Session events (`session/event`), projected to the fields the
 *     renderer reads, so prose, reasoning and tool rows settle exactly as logged;
 *   - transient assistant stream frames (`agent/assistant-stream`), so text and
 *     tool arguments arrive token by token while the model is still talking.
 *
 * Nothing is invented here: an idle Session simply emits nothing.
 */

import { readSessionLogFromDisk } from './session-log.js'

const KEPT = new Set(['user/message', 'assistant/message', 'tool/call', 'tool/result', 'turn/end'])

/** Does this Session id belong to the event we are about to relay? */
const isSession = (session, sessionId) => Boolean(session && typeof session === 'object' && session.id === sessionId)

const textParts = (content) => (Array.isArray(content) ? content : [])

/**
 * Keep only what a transcript reader consumes, so a long log stays small on the wire.
 * The shape stays a Session event (`{ type, seq, time, data }`); nothing downstream
 * needs the request headers, usage records or stream chunk records.
 */
export const projectEvent = (event) => {
  if (!event || typeof event !== 'object') return null
  if (!KEPT.has(event.type)) return null
  const data = event.data && typeof event.data === 'object' ? event.data : {}
  const base = { type: event.type, seq: event.seq, time: event.time }
  if (event.type === 'user/message') {
    return {
      ...base,
      data: {
        source: data.source,
        content: textParts(data.content),
        ...event.surfaceOp === undefined ? {} : { surfaceOp: event.surfaceOp },
      },
    }
  }
  if (event.type === 'assistant/message') {
    const message = data.message && typeof data.message === 'object' ? data.message : {}
    return {
      ...base,
      data: {
        turn: data.turn,
        step: data.step,
        message: { role: message.role, content: textParts(message.content) },
        ...event.surfaceOp === undefined ? {} : { surfaceOp: event.surfaceOp },
      },
    }
  }
  if (event.type === 'tool/call') {
    return { ...base, data: { turn: data.turn, step: data.step, callId: data.callId, name: data.name, arguments: data.arguments } }
  }
  if (event.type === 'tool/result') {
    const message = data.message && typeof data.message === 'object' ? data.message : {}
    return {
      ...base,
      data: {
        turn: data.turn,
        step: data.step,
        message: {
          toolCallId: message.toolCallId,
          source: message.source,
          isError: message.isError,
          content: textParts(message.content),
        },
      },
    }
  }
  const reason = data.reason && typeof data.reason === 'object' ? data.reason : {}
  return { ...base, data: { reason } }
}

/** Project a whole log into transcript entries, keeping the newest `maxEvents`. */
export const projectEntries = (events, maxEvents = 1400) => {
  const entries = []
  for (const event of Array.isArray(events) ? events : []) {
    const projected = projectEvent(event)
    if (projected !== null) entries.push({ event: projected })
  }
  if (Number.isInteger(maxEvents) && maxEvents > 0 && entries.length > maxEvents) return entries.slice(-maxEvents)
  return entries
}

/**
 * Relay one Session's live activity.
 * @param ctx - Host context (`ctx.on` for Cordis events).
 * @param sessionId - the Session to follow.
 * @param handlers - `onEvent(entry)` for durable events, `onFrame(entry)` for stream chunks.
 * @returns {Function} detach every listener.
 */
export const attachLive = (ctx, sessionId, handlers) => {
  if (!ctx || typeof ctx.on !== 'function' || typeof sessionId !== 'string' || sessionId === '') return () => {}
  const disposes = []
  const onEvent = (session, event) => {
    if (!isSession(session, sessionId)) return
    const entry = projectEvent(event)
    if (entry !== null) handlers.onEvent({ event: entry })
  }
  const onFrame = (payload) => {
    const agent = payload && payload.agent
    if (!agent || !isSession(agent.session, sessionId)) return
    const frame = payload.frame
    // A chunk carries the token; start/end only bracket an attempt the durable
    // assistant message will settle, so they add nothing to the transcript.
    if (!frame || frame.type !== 'chunk' || !frame.chunk) return
    handlers.onFrame({
      type: 'transient',
      event: {
        type: 'assistant/live-chunk',
        time: Number.isFinite(frame.time) ? frame.time : Date.now(),
        data: { attemptId: frame.attemptId, turn: frame.turn, step: frame.step, chunk: frame.chunk },
      },
    })
  }
  // `global` lets a plugin listening from its own context still receive events
  // emitted by the Session/Agent scopes it does not own.
  try { disposes.push(ctx.on('session/event', onEvent, { global: true })) } catch (_error) { /* older hosts may not emit it */ }
  try { disposes.push(ctx.on('agent/assistant-stream', onFrame, { global: true })) } catch (_error) { /* ditto */ }
  return () => {
    for (const dispose of disposes) {
      try { dispose() } catch (_error) { /* already gone */ }
    }
  }
}

/** Session events straight off a live agent or the stored log (shared with the fold path). */
export const readSessionEvents = async (ctx, sessionId) => {
  const sessions = ctx && typeof ctx.get === 'function' ? ctx.get('sessions') : undefined
  const live = sessions && typeof sessions.get === 'function' ? sessions.get(sessionId) : undefined
  if (live && typeof live.snapshotEvents === 'function') {
    try {
      const events = live.snapshotEvents()
      if (Array.isArray(events) && events.length > 0) return events
    } catch (_error) { /* fall through to persistence */ }
  }
  const query = ctx && typeof ctx.get === 'function' ? ctx.get('sessionQuery') : undefined
  if (query && typeof query.load === 'function') {
    try {
      const snapshot = await query.load(sessionId)
      const events = snapshot && typeof snapshot === 'object' ? snapshot.events : undefined
      if (Array.isArray(events) && events.length > 0) return events
    } catch (_error) {
      // A cold Bot Session can miss the query listing after a Host restart.
    }
  }
  return readSessionLogFromDisk(sessionId)
}