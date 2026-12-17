/**
 * Home directory file browsing & download over the authenticated Host API.
 *
 * Everything is confined to the local OS user's home directory (`os.homedir()`),
 * resolved through realpath on every operation so symlink escapes are rejected.
 * Two transfer modes are supported:
 *   - a single file streamed with the correct MIME type;
 *   - a whole directory streamed as a ZIP archive (stored, no deflate needed).
 *
 * No third-party dependencies: the ZIP writer emits local file headers plus a
 * central directory using Node's built-in zlib/crypto where useful.
 */
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { readdir, realpath, stat } from 'node:fs/promises'
import { basename, extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { homedir } from 'node:os'

/** Default maximum bytes for a single downloaded file (64 MiB). */
export const DEFAULT_MAX_FILE_BYTES = 64 * 1024 * 1024
/** Default cap on files packed into one folder ZIP and on total uncompressed bytes. */
export const DEFAULT_MAX_ZIP_FILES = 5000
export const DEFAULT_MAX_ZIP_BYTES = 512 * 1024 * 1024

/** Extensions/browser types that render inline; everything else downloads. */
const INLINE_SAFE_MIME_RE =
  /^(image\/(png|jpeg|webp|gif|bmp|avif)|video\/(mp4|webm|quicktime)|audio\/(mpeg|ogg|wav|mp4|x-m4a|flac)|application\/pdf|text\/plain|text\/csv)/i

const MIME_BY_EXT = {
  '.txt': 'text/plain', '.md': 'text/markdown', '.csv': 'text/csv', '.log': 'text/plain',
  '.json': 'application/json', '.jsonl': 'application/json', '.yaml': 'application/yaml', '.yml': 'application/yaml',
  '.xml': 'application/xml', '.html': 'text/html', '.htm': 'text/html', '.css': 'text/css',
  '.js': 'text/javascript', '.mjs': 'text/javascript', '.cjs': 'text/javascript', '.ts': 'text/typescript',
  '.py': 'text/x-python', '.sh': 'text/x-shellscript', '.pdf': 'application/pdf',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.bmp': 'image/bmp', '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
  '.zip': 'application/zip', '.gz': 'application/gzip', '.tar': 'application/x-tar',
}

/** Resolve and verify the home root once; the real path is the containment anchor. */
export async function resolveHomeRoot(explicitRoot = '') {
  const configured = typeof explicitRoot === 'string' && explicitRoot.trim() !== ''
    ? explicitRoot.trim()
    : (process.env.DSH_HOME_FILES_ROOT || process.env.HOME || '')
  const candidate = configured ? resolve(configured) : resolve(homedir())
  return realpath(candidate)
}

/**
 * Resolve a user-supplied path strictly inside `homeRoot`, following realpath.
 * Returns { path, real, rel, stat } or null when missing/outside/not allowed.
 */
export async function resolveInsideHome(rawPath, homeRoot, { allowRoot = true } = {}) {
  const raw = String(rawPath ?? '').trim()
  if (raw === '') return null
  const target = isAbsolute(raw) ? resolve(raw) : resolve(homeRoot, raw)
  const real = await realpath(target).catch(() => null)
  if (!real) return null
  const rel = relative(homeRoot, real)
  if (!allowRoot && rel === '') return null
  if (rel.startsWith('..') || isAbsolute(rel) || rel.split(sep)[0] === '..') return null
  const info = await stat(real).catch(() => null)
  if (!info) return null
  return { path: target, real, rel: rel === '' ? '' : rel.split(sep).join('/'), stat: info }
}

export function mimeForFilename(filename = '') {
  const ext = extname(String(filename ?? '')).toLowerCase()
  return MIME_BY_EXT[ext] || 'application/octet-stream'
}

export function isInlineSafe(mimeType = '') {
  return INLINE_SAFE_MIME_RE.test(String(mimeType ?? '').trim())
}

/** Build a folder listing for the API/UI. Hidden files are included; entries are sorted dirs-first. */
export async function listHomeDirectory(rawPath, homeRoot, { maxEntries = 5000 } = {}) {
  const resolved = await resolveInsideHome(rawPath, homeRoot)
  if (!resolved) return null
  if (!resolved.stat.isDirectory()) return null
  const dirEntries = await readdir(resolved.real, { withFileTypes: true })
  const items = []
  for (const entry of dirEntries) {
    if (items.length >= maxEntries) break
    const full = join(resolved.real, entry.name)
    let kind = entry.isDirectory() ? 'dir' : entry.isFile() ? 'file' : 'other'
    let size = 0
    let mtimeMs = 0
    try {
      // Follow symlinks but never report targets outside home.
      const real = await realpath(full).catch(() => null)
      if (!real) continue
      const rel = relative(homeRoot, real)
      if (rel.startsWith('..') || isAbsolute(rel)) continue
      const info = await stat(real)
      kind = info.isDirectory() ? 'dir' : info.isFile() ? 'file' : 'other'
      size = info.isFile() ? info.size : 0
      mtimeMs = info.mtimeMs
    } catch (_error) {
      continue
    }
    items.push({
      name: entry.name,
      kind,
      size,
      mtimeMs,
      mimeType: kind === 'file' ? mimeForFilename(entry.name) : '',
      // Client-facing path is always relative to the home root, never a leaked absolute path.
      path: resolved.rel === '' ? entry.name : `${resolved.rel}/${entry.name}`,
    })
  }
  items.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'dir' ? -1 : 1
    return a.name.localeCompare(b.name)
  })
  return {
    path: resolved.rel,
    absPath: resolved.real,
    parent: resolved.rel === '' ? null : (resolved.rel.includes('/') ? resolved.rel.slice(0, resolved.rel.lastIndexOf('/')) : ''),
    items,
    truncated: items.length >= maxEntries,
  }
}

/** Resolve a single file for streaming download. */
export async function resolveHomeFile(rawPath, homeRoot) {
  const resolved = await resolveInsideHome(rawPath, homeRoot, { allowRoot: false })
  if (!resolved || !resolved.stat.isFile()) return null
  return {
    path: resolved.real,
    rel: resolved.rel,
    name: basename(resolved.real),
    size: resolved.stat.size,
    mtimeMs: resolved.stat.mtimeMs,
    mimeType: mimeForFilename(resolved.real),
  }
}

/** Recursively collect files inside a directory for ZIP streaming. */
export async function collectHomeFiles(rawPath, homeRoot, {
  maxFiles = DEFAULT_MAX_ZIP_FILES,
  maxBytes = DEFAULT_MAX_ZIP_BYTES,
} = {}) {
  const resolved = await resolveInsideHome(rawPath, homeRoot, { allowRoot: false })
  if (!resolved || !resolved.stat.isDirectory()) return null
  const files = []
  let total = 0
  let truncated = false

  const walk = async (dirReal, relBase) => {
    const entries = await readdir(dirReal, { withFileTypes: true })
    entries.sort((a, b) => a.name.localeCompare(b.name))
    for (const entry of entries) {
      if (files.length >= maxFiles || total >= maxBytes) { truncated = true; return }
      const full = join(dirReal, entry.name)
      const real = await realpath(full).catch(() => null)
      if (!real) continue
      const fromRoot = relative(homeRoot, real)
      if (fromRoot.startsWith('..') || isAbsolute(fromRoot)) continue
      const info = await stat(real).catch(() => null)
      if (!info) continue
      const relName = relBase ? `${relBase}/${entry.name}` : entry.name
      if (info.isDirectory()) {
        await walk(real, relName)
      } else if (info.isFile()) {
        files.push({ path: real, name: relName, size: info.size, mtimeMs: info.mtimeMs })
        total += info.size
      }
    }
  }
  await walk(resolved.real, '')
  return {
    rootName: basename(resolved.real) || 'home',
    rootRel: resolved.rel,
    files,
    totalBytes: total,
    truncated,
  }
}

/** Create a readable stream for one local file (used by the ZIP writer). */
export function openHomeFileStream(path, { start = 0, end } = {}) {
  return createReadStream(path, Number.isFinite(end) ? { start, end } : { start })
}

export function sha256Hex(buffer) {
  return createHash('sha256').update(buffer).digest('hex')
}

export { INLINE_SAFE_MIME_RE }
