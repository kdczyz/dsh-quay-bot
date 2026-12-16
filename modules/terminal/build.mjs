/**
 * Build script for the bundled `@xterm/xterm` browser engine (`modules/terminal/dist/xterm-bundle.js`).
 *
 * Keeps the main package strictly zero-runtime-dependency: installs the pinned
 * xterm packages + esbuild into a temporary scratch directory under `os.tmpdir()`,
 * bundles `src/entry.mjs` (including `@xterm/xterm/css/xterm.css` as text) into a
 * single minified IIFE at `modules/terminal/dist/xterm-bundle.js`, and removes
 * the temporary directory.
 *
 * Usage:
 *   node modules/terminal/build.mjs
 */
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const entrySrc = join(__dirname, 'src', 'entry.mjs')
const distDir = join(__dirname, 'dist')
const outFile = join(distDir, 'xterm-bundle.js')

const PACKAGES = [
  '@xterm/xterm@6.0.0',
  '@xterm/addon-fit@0.11.0',
  '@xterm/addon-webgl@0.19.0',
  '@xterm/addon-web-links@0.12.0',
  '@xterm/addon-unicode11@0.9.0',
  '@xterm/addon-search@0.16.0',
  'esbuild@0.25.2',
]

mkdirSync(distDir, { recursive: true })
const workDir = mkdtempSync(join(tmpdir(), 'dsh-xterm-build-'))

try {
  writeFileSync(
    join(workDir, 'package.json'),
    JSON.stringify({ name: 'dsh-xterm-build', private: true, type: 'module' }, null, 2),
    'utf8',
  )
  const localEntry = join(workDir, 'entry.mjs')
  copyFileSync(entrySrc, localEntry)

  console.log(`Installing xterm build packages into ${workDir}...`)
  execFileSync('npm', ['install', '--no-audit', '--no-fund', '--silent', ...PACKAGES], {
    cwd: workDir,
    stdio: 'inherit',
  })

  const esbuildBin = join(workDir, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild')
  execFileSync(esbuildBin, [
    localEntry,
    '--bundle',
    '--format=iife',
    '--global-name=__DSH_XTERM_BUNDLE__',
    '--target=es2020',
    '--loader:.css=text',
    '--minify',
    `--outfile=${outFile}`,
  ], {
    cwd: workDir,
    stdio: 'inherit',
  })

  const size = statSync(outFile).size
  console.log(`Built ${outFile} (${(size / 1024).toFixed(1)} KB).`)
} finally {
  rmSync(workDir, { recursive: true, force: true })
}
