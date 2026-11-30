/**
 * Read one persisted Session log straight off the store on disk.
 *
 * A Bot Session lives under the Bot's own directory, and the shared query
 * service only sees sessions its persistence listing still resolves. When that
 * lookup misses (for example right after a Host restart, before the Session is
 * resumed into memory), the page would show an empty transcript even though the
 * log is intact. The directory layout is stable and documented, so this module
 * reads the same artifact directly and validates every line it keeps.
 *
 * Layout: `$DSH_HOME/sessions/--<encoded cwd>--/<sessionId>/session.v<N>.jsonl[.zstd]`
 *
 * Nothing here writes, locks, migrates or repairs; a torn tail is simply
 * dropped because a half-written line never parses as JSON.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { zstdDecompressSync } from 'node:zlib'

const LOG_PATTERN = /^session\.v(\d+)\.jsonl(\.zstd)?$/
const SESSION_ID_PATTERN = /^[A-Za-z0-9._:-]+$/
const CACHE_LIMIT = 8

/** Absolute sessions root, honouring `$DSH_HOME` the way the Host does. */
const sessionsRoot = () => {
  const configured = typeof process.env.DSH_HOME === 'string' ? process.env.DSH_HOME.trim() : ''
  const home = configured !== '' ? configured : join(homedir() || '.', '.dsh')
  return join(home, 'sessions')
}

/** path -> { mtimeMs, size, events } so repeated polls never re-decode a log. */
const cache = new Map()

const remember = (path, value) => {
  cache.delete(path)
  cache.set(path, value)
  while (cache.size > CACHE_LIMIT) {
    const oldest = cache.keys().next()
    if (oldest.done) break
    cache.delete(oldest.value)
  }
}

/**
 * Locate the newest persisted generation of one Session.
 * @param sessionId - the Session id to find.
 * @returns `{ path, zstd }`, or `null` when no stored log exists.
 */
export const findSessionLog = (sessionId) => {
  if (typeof sessionId !== 'string' || !SESSION_ID_PATTERN.test(sessionId)) return null
  const root = sessionsRoot()
  let projects
  try { projects = readdirSync(root, { withFileTypes: true }) } catch (_error) { return null }
  for (const project of projects) {
    if (!project.isDirectory()) continue
    const dir = join(root, project.name, sessionId)
    let files
    try { files = readdirSync(dir) } catch (_error) { continue }
    let best = null
    for (const name of files) {
      const match = LOG_PATTERN.exec(name)
      if (!match) continue
      const version = Number(match[1])
      if (best === null || version > best.version) best = { name, version, zstd: match[2] !== undefined }
    }
    if (best !== null) return { path: join(dir, best.name), zstd: best.zstd }
  }
  return null
}

/**
 * Read every durable event of one Session from its stored log.
 * @param sessionId - the Session id to read.
 * @returns oldest-first Session events; an empty array when the log is missing
 *   or unreadable, so callers can keep their existing fallbacks.
 */
export const readSessionLogFromDisk = (sessionId) => {
  const found = findSessionLog(sessionId)
  if (found === null) return []
  let info
  try { info = statSync(found.path) } catch (_error) { return [] }
  const memo = cache.get(found.path)
  if (memo !== undefined && memo.mtimeMs === info.mtimeMs && memo.size === info.size) return memo.events
  let text
  try {
    const raw = readFileSync(found.path)
    text = (found.zstd ? zstdDecompressSync(raw) : raw).toString('utf8')
  } catch (_error) {
    return []
  }
  const events = []
  for (const line of text.split('\n')) {
    const trimmed = line.trim()
    if (trimmed === '') continue
    let value
    try { value = JSON.parse(trimmed) } catch (_error) { continue }
    if (!value || typeof value !== 'object') continue
    if (value.type === 'session') continue
    events.push(value)
  }
  remember(found.path, { mtimeMs: info.mtimeMs, size: info.size, events })
  return events
}
