/**
 * True end-to-end test of the /botmode/api/home-files/* routes through
 * BotApi.handle with an admitted fake peer and a real HTTP server.
 * Overrides os.homedir so the routes target an isolated fixture home.
 */
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import os from 'node:os'
import { BotStore } from '../modules/settings/store.js'

const root = mkdtempSync(join(tmpdir(), 'botmode-hf-e2e-'))
const home = join(root, 'home')
mkdirSync(join(home, 'Docs', 'Deep'), { recursive: true })
writeFileSync(join(home, 'Docs', 'one.txt'), 'ONE\n')
writeFileSync(join(home, 'Docs', 'Deep', 'two.txt'), 'TWO\n')

// Point the API's home resolver at our fixture via the supported env override.
process.env.DSH_HOME_FILES_ROOT = home

const logger = { info() {}, warn() {}, error() {} }
process.env.DSH_HOME = join(root, 'dsh')
const { BotApi } = await import('../modules/api/index.js')
const store = new BotStore(join(root, 'dsh', 'botmode'))
await store.load()
const api = new BotApi({
  ctx: { get() { return undefined }, on() { return () => {} } },
  store,
  dispatcher: { status() { return { busy: {}, last: {} } } },
  logger,
})

const server = createServer((req, res) => {
  api.handle(req, res, { admitted: true }).catch(err => {
    res.writeHead(500); res.end(String(err))
  })
})
await new Promise(r => server.listen(0, '127.0.0.1', r))
const base = `http://127.0.0.1:${server.address().port}/botmode/api`

// 1. list
const listRes = await fetch(`${base}/home-files/list?path=Docs`)
assert.equal(listRes.status, 200)
const listData = await listRes.json()
assert.equal(listData.ok, true)
assert.deepEqual(listData.items.map(i => i.name), ['Deep', 'one.txt'])
assert.ok(listData.root.endsWith('/home'))

// 2. single file download through the gateway route
const fileRes = await fetch(`${base}/home-files/download?path=${encodeURIComponent('Docs/one.txt')}`)
assert.equal(fileRes.status, 200)
assert.equal(fileRes.headers.get('content-type'), 'text/plain')
assert.equal(await fileRes.text(), 'ONE\n')

// 3. folder ZIP download through the gateway route
const zipRes = await fetch(`${base}/home-files/download?path=Docs`)
assert.equal(zipRes.status, 200)
assert.equal(zipRes.headers.get('content-type'), 'application/zip')
assert.equal(zipRes.headers.get('x-home-file-count'), '2')
const zip = Buffer.from(await zipRes.arrayBuffer())
assert.equal(zip.readUInt32LE(0), 0x04034b50)
assert.ok(zip.includes(Buffer.from('Deep/two.txt')))

// 4. traversal rejected (path escapes the user home) -> access check 403
const escapeRes = await fetch(`${base}/home-files/download?path=${encodeURIComponent('../outside/file')}`)
assert.equal(escapeRes.status, 403)

// 5. missing path -> 400
const missingRes = await fetch(`${base}/home-files/download`)
assert.equal(missingRes.status, 400)

// 6. access config GET/PUT + enforcement
const cfgRes = await fetch(`${base}/home-files/config`)
assert.equal(cfgRes.status, 200)
const cfg = await cfgRes.json()
assert.equal(cfg.ok, true)
assert.equal(cfg.enabled, true)
assert.equal(cfg.allowRoot, true)

// Restrict to Docs only, disable root access.
const putRes = await fetch(`${base}/home-files/config`, {
  method: 'PUT', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ enabled: true, allowRoot: false, allowedPaths: ['Docs'] }),
})
assert.equal(putRes.status, 200)
const putCfg = await putRes.json()
assert.deepEqual(putCfg.allowedPaths, ['Docs'])

// Root now denied (403), Docs still allowed.
const rootDenied = await fetch(`${base}/home-files/list?path=`)
assert.equal(rootDenied.status, 403)
assert.ok((await rootDenied.json()).error)
const docsOk = await fetch(`${base}/home-files/list?path=Docs`)
assert.equal(docsOk.status, 200)
// Path outside whitelist denied.
const outsideDenied = await fetch(`${base}/home-files/list?path=Other`)
assert.equal(outsideDenied.status, 403)

// Disable feature entirely -> everything denied.
await fetch(`${base}/home-files/config`, {
  method: 'PUT', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ enabled: false }),
})
const disabledRes = await fetch(`${base}/home-files/list?path=Docs`)
assert.equal(disabledRes.status, 403)

await new Promise(r => server.close(r))
delete process.env.DSH_HOME_FILES_ROOT
rmSync(root, { recursive: true, force: true })
console.log('home-files API route E2E tests passed')
