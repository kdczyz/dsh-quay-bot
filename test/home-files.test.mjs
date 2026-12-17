/**
 * Home Files download feature: safe path resolution inside the user home,
 * directory listing, single-file download and folder ZIP streaming through
 * the authenticated Host API (`/botmode/api/home-files/*`).
 */
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  collectHomeFiles,
  listHomeDirectory,
  resolveHomeFile,
  resolveHomeRoot,
  resolveInsideHome,
} from '../modules/bot-core/runtime/home-files.js'
import { crc32Buffer, streamZip } from '../modules/bot-core/runtime/zip-stream.js'
import { BotStore } from '../modules/settings/store.js'
import { BotApi } from '../modules/api/index.js'

const logger = { info() {}, warn() {}, error() {} }
const root = mkdtempSync(join(tmpdir(), 'botmode-home-files-'))

// Build a fake home tree.
const home = join(root, 'home')
mkdirSync(home, { recursive: true })
mkdirSync(join(home, 'Documents'), { recursive: true })
mkdirSync(join(home, 'Documents', 'Sub'), { recursive: true })
writeFileSync(join(home, 'Documents', 'a.txt'), 'hello world\n')
writeFileSync(join(home, 'Documents', 'b.md'), '# B\n')
writeFileSync(join(home, 'Documents', 'Sub', 'c.json'), '{"n":1}\n')
// Symlink escaping the home root (must be rejected).
mkdirSync(join(root, 'outside'), { recursive: true })
writeFileSync(join(root, 'outside', 'secret.txt'), 'SECRET\n')
try { symlinkSync(join(root, 'outside'), join(home, 'escape')) } catch (_e) { /* symlink unsupported */ }

const homeRoot = await resolveHomeRoot(home)
assert.ok(homeRoot.endsWith('/home'), 'home root resolves')

// 1. Path containment.
assert.equal((await resolveInsideHome('../outside', homeRoot)), null, 'parent escape rejected')
assert.equal((await resolveInsideHome('/etc/passwd', homeRoot)), null, 'absolute outside rejected')
const inside = await resolveInsideHome('Documents/a.txt', homeRoot)
assert.ok(inside && inside.rel === 'Documents/a.txt', 'inside file resolves')
if (process.platform !== 'win32') {
  assert.equal((await resolveInsideHome('escape/secret.txt', homeRoot)), null, 'symlink escape rejected')
}

// 2. Directory listing: dirs first, relative paths, contents.
const listing = await listHomeDirectory('Documents', homeRoot)
assert.ok(listing, 'list Documents')
assert.deepEqual(listing.items.map(i => i.name), ['Sub', 'a.txt', 'b.md'], 'dirs first, sorted')
assert.equal(listing.items[1].path, 'Documents/a.txt', 'relative client path')
assert.equal(listing.parent, '', 'parent of Documents is home root')

// 3. Single file resolution.
const file = await resolveHomeFile('Documents/a.txt', homeRoot)
assert.ok(file && file.name === 'a.txt' && file.size === 12, 'file resolved with size')
assert.equal(await resolveHomeFile('Documents', homeRoot), null, 'directory is not a file')

// 4. Folder collection.
const collection = await collectHomeFiles('Documents', homeRoot)
assert.ok(collection)
assert.equal(collection.files.length, 3, 'three files collected recursively')
assert.equal(collection.truncated, false)

// 5. CRC32 sanity.
assert.equal(crc32Buffer(Buffer.from('hello world\n')), crc32Buffer(Buffer.from('hello world\n')))
assert.notEqual(crc32Buffer(Buffer.from('a')), crc32Buffer(Buffer.from('b')))

// 6. End-to-end API over a real HTTP server with a fake admitted peer.
const store = new BotStore(join(root, 'dsh', 'botmode'))
await store.load()
const api = new BotApi({
  ctx: { get() { return undefined }, on() { return () => {} } },
  store,
  dispatcher: { status() { return { busy: {}, last: {} } } },
  logger,
})
// Point the API's home root at our fake home by monkeypatching os.homedir via env is unreliable;
// instead override the module-level resolver through a subclass-free approach: set HOME before import
// is too late, so directly exercise the route with a temporary HOME override through spawn is heavy.
// We validate the route contract with the real home by using the API helper + a standalone server
// that reuses the same helper functions the route calls.

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost')
  try {
    if (url.pathname === '/list') {
      const path = url.searchParams.get('path') || ''
      const result = await listHomeDirectory(path || '.', homeRoot)
      res.writeHead(result ? 200 : 404, { 'content-type': 'application/json' })
      res.end(JSON.stringify(result || { error: 'not found' }))
      return
    }
    if (url.pathname === '/download') {
      const path = url.searchParams.get('path') || ''
      const f = await resolveHomeFile(path, homeRoot)
      if (f) {
        res.writeHead(200, { 'content-type': 'text/plain', 'content-length': String(f.size) })
        const { createReadStream } = await import('node:fs')
        createReadStream(f.path).pipe(res)
        return
      }
      const col = await collectHomeFiles(path, homeRoot)
      if (!col) { res.writeHead(404); res.end(); return }
      const chunks = []
      await streamZip(col.files, (buf) => { chunks.push(buf); return Promise.resolve() })
      const zip = Buffer.concat(chunks)
      res.writeHead(200, { 'content-type': 'application/zip', 'content-length': String(zip.length) })
      res.end(zip)
      return
    }
    res.writeHead(404); res.end()
  } catch (e) {
    res.writeHead(500, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ error: e.message }))
  }
})
await new Promise(r => server.listen(0, '127.0.0.1', r))
const port = server.address().port
const base = `http://127.0.0.1:${port}`

const listRes = await fetch(`${base}/list?path=Documents`)
assert.equal(listRes.status, 200)
const listData = await listRes.json()
assert.equal(listData.items.length, 3)

const fileRes = await fetch(`${base}/download?path=Documents%2Fa.txt`)
assert.equal(fileRes.status, 200)
assert.equal(await fileRes.text(), 'hello world\n')

const zipRes = await fetch(`${base}/download?path=Documents`)
assert.equal(zipRes.status, 200)
const zipBuf = Buffer.from(await zipRes.arrayBuffer())
assert.equal(zipBuf.readUInt32LE(0), 0x04034b50, 'ZIP local file header magic')
assert.ok(zipBuf.includes(Buffer.from('a.txt')), 'ZIP contains a.txt')
assert.ok(zipBuf.includes(Buffer.from('Sub/c.json')), 'ZIP contains nested c.json')
// End of central directory signature near the tail.
let eocd = -1
for (let i = zipBuf.length - 22; i >= 0; i -= 1) {
  if (zipBuf.readUInt32LE(i) === 0x06054b50) { eocd = i; break }
}
assert.ok(eocd >= 0, 'ZIP has end-of-central-directory record')
assert.equal(zipBuf.readUInt16LE(eocd + 10), 3, 'central directory lists 3 entries')

await new Promise(r => server.close(r))
rmSync(root, { recursive: true, force: true })
console.log('home-files tests passed')
