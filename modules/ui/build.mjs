/**
 * Build script for the frontend UI module (`modules/ui/src/*.js` -> `client.js`).
 *
 * Concatenates the modular UI section files in deterministic order into the
 * single-file `client.js` bundle expected by DeepSeek Harness's
 * `window.__ModuleLoader__.load(...)` browser loader.
 *
 * Usage:
 *   node modules/ui/build.mjs          # rebuild client.js
 *   node modules/ui/build.mjs --check  # verify client.js is up to date
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const srcDir = join(__dirname, 'src')
const outPath = resolve(__dirname, '..', '..', 'client.js')
const checkOnly = process.argv.includes('--check')

const parts = readdirSync(srcDir)
  .filter((name) => name.endsWith('.js'))
  .sort()

if (parts.length === 0) {
  throw new Error(`No UI source files found in ${srcDir}`)
}

const assembled = parts
  .map((name) => readFileSync(join(srcDir, name), 'utf8'))
  .join('')

if (checkOnly) {
  let existing = ''
  try {
    existing = readFileSync(outPath, 'utf8')
  } catch {
    console.error(`client.js missing at ${outPath}; run: npm run build:ui`)
    process.exit(1)
  }
  if (existing !== assembled) {
    console.error('client.js is out of sync with modules/ui/src/*.js; run: npm run build:ui')
    process.exit(1)
  }
  console.log(`client.js is up to date (${parts.length} UI modules, ${assembled.length} bytes).`)
} else {
  writeFileSync(outPath, assembled, 'utf8')
  console.log(`Built client.js from ${parts.length} UI modules (${assembled.length} bytes).`)
}
