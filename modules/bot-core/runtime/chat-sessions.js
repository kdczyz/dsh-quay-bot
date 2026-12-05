/**
 * Chat-content lifecycle for Bot Sessions.
 *
 * A Bot owns one primary chat slot plus any number of child chat slots. Every
 * slot points at a DSH Session id. This module handles the *durable transcript*
 * of one such Session:
 *
 *   archive — copy every stored log file into `$DSH_HOME/botmode/archives/`
 *             (keeping the session header and compression intact), so the
 *             history can be recovered later;
 *   delete  — remove the stored log files outright;
 *
 * Neither operation touches the Bot's memory: `MEMORY.md`, SOUL.md and the
 * Memory Hub live in the Bot directory / provider store, never inside the
 * Session log directory under `$DSH_HOME/sessions/`.
 *
 * Rotation to a fresh (empty) Session id is done by the caller (BotApi), which
 * persists the new id into the chat slot; the next dispatch lazily creates the
 * Session through `sessionController`. This avoids the fragile in-place zstd
 * rewrite — DSH has no public API to truncate events of a live Session.
 *
 * Layout: `$DSH_HOME/sessions/--<encoded cwd>--/<sessionId>/session.vN.jsonl[.zstd]`
 */

import { readdirSync } from 'node:fs'
import { copyFile, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

const LOG_PATTERN = /^session\.v(\d+)\.jsonl(\.zstd)?$/
const SESSION_ID_PATTERN = /^[A-Za-z0-9._:-]+$/

/** Absolute sessions root, honouring `$DSH_HOME` the way the Host does. */
export const sessionsRoot = () => {
  const configured = typeof process.env.DSH_HOME === 'string' ? process.env.DSH_HOME.trim() : ''
  const home = configured !== '' ? configured : join(homedir() || '.', '.dsh')
  return join(home, 'sessions')
}

/**
 * Locate every stored log file of one Session id.
 *
 * A Bot Session can live under more than one encoded-cwd directory if the Bot
 * workspace was migrated, so we scan all project directories rather than
 * assuming a single path.
 *
 * @returns Array<{ dir, name, path, zstd }>
 */
export const findSessionLogFiles = (sessionId) => {
  if (typeof sessionId !== 'string' || !SESSION_ID_PATTERN.test(sessionId)) return []
  const root = sessionsRoot()
  let projects
  try { projects = readdirSync(root, { withFileTypes: true }) } catch (_error) { return [] }
  const out = []
  for (const project of projects) {
    if (!project.isDirectory()) continue
    const dir = join(root, project.name, sessionId)
    let names
    try { names = readdirSync(dir) } catch (_error) { continue }
    for (const name of names) {
      if (!LOG_PATTERN.test(name)) continue
      out.push({ dir, name, path: join(dir, name), zstd: name.endsWith('.zstd') })
    }
  }
  return out
}

const stampOf = (now) => new Date(now).toISOString().replace(/[:.]/g, '-')

/**
 * Copy a Session's durable logs into the archive store and write a manifest.
 * The original files are left untouched; the caller rotates the slot to a new
 * Session id so the chat reads back empty.
 */
export const archiveChatContent = async ({ archiveRoot, botId, chatId, sessionId, title = '', now = Date.now() }) => {
  const files = findSessionLogFiles(sessionId)
  const targetDir = join(archiveRoot, botId, chatId, `${stampOf(now)}-${randomUUID().slice(0, 6)}`)
  await mkdir(targetDir, { recursive: true })
  const entries = []
  for (const file of files) {
    const to = join(targetDir, file.name)
    await copyFile(file.path, to)
    let bytes = 0
    try { bytes = (await stat(to)).size } catch (_error) { /* best effort */ }
    entries.push({ name: file.name, bytes, zstd: file.zstd })
  }
  const manifest = {
    kind: 'archive', botId, chatId, sessionId, title,
    archivedAt: new Date(now).toISOString(), entries,
  }
  await writeFile(join(targetDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
  return { ok: true, count: files.length, archivePath: targetDir, manifest }
}

/**
 * Delete a Session's durable logs. A manifest (without any transcript) is kept
 * as an audit record so an operator can see that a deletion happened.
 */
export const deleteChatContent = async ({ archiveRoot, botId, chatId, sessionId, title = '', now = Date.now() }) => {
  const files = findSessionLogFiles(sessionId)
  const dirs = [...new Set(files.map(file => file.dir))]
  const recordDir = join(archiveRoot, botId, chatId, `${stampOf(now)}-${randomUUID().slice(0, 6)}`)
  await mkdir(recordDir, { recursive: true })
  const manifest = {
    kind: 'delete', botId, chatId, sessionId, title,
    deletedAt: new Date(now).toISOString(), removed: files.map(file => file.name),
  }
  await writeFile(join(recordDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
  for (const dir of dirs) {
    await rm(dir, { recursive: true, force: true })
  }
  return { ok: true, count: files.length, removedDirs: dirs, manifest }
}

/** List archive/deletion records for a Bot (optionally one chat slot). */
export const listChatArchives = async ({ archiveRoot, botId, chatId = '' }) => {
  // Records live at archives/<bot>/<chat>/<stamp>/manifest.json. Without a
  // chatId, enumerate every chat slot directory one level deeper.
  const chatDirs = chatId
    ? [join(archiveRoot, botId, chatId)]
    : (() => {
      try {
        return readdirSync(join(archiveRoot, botId), { withFileTypes: true })
          .filter(entry => entry.isDirectory())
          .map(entry => join(archiveRoot, botId, entry.name))
      } catch (_error) { return [] }
    })()
  const rows = []
  for (const chatDir of chatDirs) {
    let entries
    try { entries = await readdir(chatDir, { withFileTypes: true }) } catch (_error) { continue }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      try {
        const raw = await readFile(join(chatDir, entry.name, 'manifest.json'), 'utf8')
        const manifest = JSON.parse(raw)
        if (manifest && typeof manifest === 'object') {
          rows.push({ ...manifest, chatId: manifest.chatId || chatId, stamp: entry.name })
        }
      } catch (_error) { /* skip incomplete records */ }
    }
  }
  rows.sort((a, b) => String(b.archivedAt || b.deletedAt || '').localeCompare(String(a.archivedAt || a.deletedAt || '')))
  return rows.slice(0, 100)
}

/** Delete one archive record directory (permanent). */
export const deleteChatArchive = async ({ archiveRoot, botId, chatId, stamp }) => {
  if (!stamp || !/^[0-9TZ-]+-[0-9a-f]{6}$/.test(stamp)) throw new Error('Invalid archive id.')
  const target = join(archiveRoot, botId, chatId, stamp)
  await rm(target, { recursive: true, force: true })
  return { ok: true }
}
