import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ScreenBridge } from '../modules/virtual-screen/host/screen.js'
import {
  DEFAULT_WSL_ARTIFACTS,
  DEFAULT_WSL_RELEASE_TAG,
  buildMirrorChannels,
  probeMirrors,
  summarizeMirrorProbe,
} from '../modules/virtual-screen/host/vm-mirrors.js'
import {
  DEFAULT_WSL_DISTRO,
  WinVmManager,
  computeBotscreenFingerprint,
  createPosixTarBuffer,
  decodeWslOutput,
  detectWinVmSupport,
  parseWindowsBuild,
  parseWindowsProxyServer,
  parseWslListVerbose,
  parseWslVersionInfo,
  readWindowsSystemProxy,
  resolveWindowsHostArch,
  resolveWindowsHostProxyUrl,
  rewriteProxyForWsl,
  startWslTcpBridge,
  winPathToWsl,
} from '../modules/virtual-screen/host/win-vm.js'

const noopLogger = { info() {}, warn() {}, error() {}, debug() {} }

// 1. UTF-16LE & UTF-8 WSL output decoding
{
  const utf16WithBom = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('  NAME\r\n* Ubuntu\r\n', 'utf16le')])
  assert.equal(decodeWslOutput(utf16WithBom), '  NAME\n* Ubuntu\n')

  const utf16NoBom = Buffer.from('WSL version: 2.3.26.0\r\n', 'utf16le')
  assert.equal(decodeWslOutput(utf16NoBom), 'WSL version: 2.3.26.0\n')

  assert.equal(decodeWslOutput(Buffer.from('dsh-botscreen Running 2\r\n', 'utf8')), 'dsh-botscreen Running 2\n')
}

// 2. Windows path -> WSL2 drvfs mount path & build parsing
{
  assert.equal(winPathToWsl('C:\\Users\\Alice\\.dsh\\botmode\\screens'), '/mnt/c/Users/Alice/.dsh/botmode/screens')
  assert.equal(winPathToWsl('D:\\我的工作区\\bot screens\\'), '/mnt/d/我的工作区/bot screens')
  assert.equal(winPathToWsl('/var/lib/dsh-botscreen'), '/var/lib/dsh-botscreen')
  assert.equal(parseWindowsBuild('10.0.22631'), 22631)
  assert.equal(parseWindowsBuild('10.0.19045'), 19045)
  assert.equal(parseWindowsBuild('10.0.18363'), 18363)
}

// 3. Parsing `wsl --list --verbose` and `wsl --version` (EN + ZH)
{
  const enList = [
    '  NAME             STATE           VERSION',
    '* Ubuntu-22.04     Stopped         2',
    '  dsh-botscreen    Running         2',
    '  Legacy           Stopped         1',
  ].join('\r\n')
  const parsed = parseWslListVerbose(enList)
  assert.equal(parsed.length, 3)
  assert.deepEqual(parsed[0], { name: 'Ubuntu-22.04', state: 'Stopped', version: 2, isDefault: true })
  assert.deepEqual(parsed[1], { name: 'dsh-botscreen', state: 'Running', version: 2, isDefault: false })
  assert.deepEqual(parsed[2], { name: 'Legacy', state: 'Stopped', version: 1, isDefault: false })

  const zhVer = 'WSL 版本： 2.3.26.0\n内核版本： 5.15.167.4-1\nWSLg 版本： 1.0.65\n'
  assert.deepEqual(parseWslVersionInfo(zhVer), {
    wslVersion: '2.3.26.0',
    kernelVersion: '5.15.167.4-1',
    wslgVersion: '1.0.65',
  })
}

// 4. Platform support state machine (all branches)
{
  // 4a. non-win32
  const nonWin = detectWinVmSupport({ platform: 'linux', arch: 'x64' })
  assert.equal(nonWin.isWin, false)
  assert.equal(nonWin.supported, false)
  assert.equal(nonWin.status, 'not-win32')

  // 4b. unsupported OS build (< 19041)
  const oldWin = detectWinVmSupport({ platform: 'win32', arch: 'x64', release: '10.0.18363' })
  assert.equal(oldWin.isWin, true)
  assert.equal(oldWin.supported, false)
  assert.equal(oldWin.status, 'unsupported_os')

  // 4c. wsl.exe missing -> needs_wsl_install
  const noWsl = detectWinVmSupport({
    platform: 'win32',
    arch: 'x64',
    release: '10.0.22631',
    runWslSync: () => ({ ok: false, code: -1, errnoCode: 'ENOENT', stdout: '', stderr: 'spawnSync wsl.exe ENOENT' }),
  })
  assert.equal(noWsl.supported, false)
  assert.equal(noWsl.status, 'needs_wsl_install')
  assert.match(noWsl.fixHint, /wsl --install --no-distribution/)

  // 4d. virtualization disabled (0x80370102)
  const noVirt = detectWinVmSupport({
    platform: 'win32',
    arch: 'x64',
    release: '10.0.22631',
    runWslSync: () => ({ ok: false, code: 1, stdout: '', stderr: 'Error: 0x80370102 Virtual Machine Platform not enabled' }),
  })
  assert.equal(noVirt.supported, false)
  assert.equal(noVirt.status, 'virtualization_disabled')

  // 4e. distro running on WSL1 -> supported in WSL1 compat mode (for Parallels on Apple Silicon / non-VT-x PCs)
  const wsl1 = detectWinVmSupport({
    platform: 'win32',
    arch: 'x64',
    release: '10.0.22631',
    runWslSync: (args) => {
      if (args[0] === '--version') return { ok: true, code: 0, stdout: 'WSL version: 2.3.26.0\nKernel version: 5.15.167.4\n', stderr: '' }
      return { ok: true, code: 0, stdout: '  NAME STATE VERSION\n  dsh-botscreen Stopped 1\n', stderr: '' }
    },
  })
  assert.equal(wsl1.supported, true)
  assert.equal(wsl1.status, 'ready')
  assert.equal(wsl1.wslRuntimeVersion, 1)

  // 4f. WSL2 healthy, distro not imported yet -> needs_import (supported=true!)
  const needsImport = detectWinVmSupport({
    platform: 'win32',
    arch: 'arm64',
    release: '10.0.26100',
    runWslSync: (args) => {
      if (args[0] === '--version') return { ok: true, code: 0, stdout: 'WSL version: 2.3.26.0\nKernel version: 6.6.36.3\n', stderr: '' }
      return { ok: false, code: 1, stdout: 'Windows Subsystem for Linux has no installed distributions.', stderr: '' }
    },
  })
  assert.equal(needsImport.supported, true)
  assert.equal(needsImport.status, 'needs_import')
  assert.equal(needsImport.vmArch, 'arm64')
  assert.equal(needsImport.distroImported, false)

  // 4g. WSL2 healthy & dsh-botscreen imported -> ready
  const ready = detectWinVmSupport({
    platform: 'win32',
    arch: 'x64',
    release: '10.0.22631',
    runWslSync: (args) => {
      if (args[0] === '--version') return { ok: true, code: 0, stdout: 'WSL version: 2.3.26.0\nKernel version: 5.15.167.4\n', stderr: '' }
      return { ok: true, code: 0, stdout: '  NAME STATE VERSION\n* Ubuntu Running 2\n  dsh-botscreen Stopped 2\n', stderr: '' }
    },
  })
  assert.equal(ready.supported, true)
  assert.equal(ready.status, 'ready')
  assert.equal(ready.distroImported, true)
  assert.equal(ready.distroState, 'Stopped')

  // 4h. Windows 10 inbox WSL2 (no `--version` flag, `--status` confirms Default Version: 2, 0 distros) -> needs_import (supported=true!)
  const win10InboxWsl2 = detectWinVmSupport({
    platform: 'win32',
    arch: 'x64',
    release: '10.0.19045',
    runWslSync: (args) => {
      if (args[0] === '--version') return { ok: false, code: -1, stdout: '无效的命令行选项: --version', stderr: '' }
      if (args[0] === '--status') return { ok: true, code: 0, stdout: '默认版本: 2\n内核版本: 5.10.102.1\n', stderr: '' }
      return { ok: false, code: -1, stdout: '适用于 Linux 的 Windows 子系统没有已安装的分发版。', stderr: '' }
    },
  })
  assert.equal(win10InboxWsl2.supported, true)
  assert.equal(win10InboxWsl2.status, 'needs_import')
  assert.equal(win10InboxWsl2.kernelVersion, '5.10.102.1')

  // 4i. Windows stub `wsl.exe` present but WSL not installed yet -> needs_wsl_install (never misclassified as old kernel)
  const stubNotInstalled = detectWinVmSupport({
    platform: 'win32',
    arch: 'x64',
    release: '10.0.22631',
    runWslSync: (args) => {
      if (args[0] === '--version') return { ok: false, code: -1, stdout: '未安装适用于 Linux 的 Windows 子系统。可以通过运行 "wsl.exe --install" 进行安装。', stderr: '' }
      return { ok: false, code: -1, stdout: '未安装适用于 Linux 的 Windows 子系统。', stderr: '' }
    },
  })
  assert.equal(stubNotInstalled.supported, false)
  assert.equal(stubNotInstalled.status, 'needs_wsl_install')

  // 4j. Windows 11 with WSL 3.0.5.0 installed and 0 distros (`wsl --list --verbose` help mentions `'wsl.exe --install <Distro>'`) -> MUST be needs_import (NEVER needs_wsl_install UAC loop!)
  const win11ZeroDistroZh = detectWinVmSupport({
    platform: 'win32',
    arch: 'arm64',
    release: '10.0.26300',
    runWslSync: (args) => {
      if (args[0] === '--version') return { ok: true, code: 0, stdout: 'WSL 版本: 3.0.5.0\n内核版本: 6.18.58.1-1\nWSLg 版本: 1.0.79\n', stderr: '' }
      return {
        ok: false,
        code: 1,
        stdout: "适用于 Linux 的 Windows 子系统没有已安装的分发。\n可以通过以下方法解决此问题，安装一个分发:\n\n使用 'wsl.exe --list --online' 列出可用的分发\n和 'wsl.exe --install <Distro>' 进行安装。",
        stderr: '',
      }
    },
  })
  assert.equal(win11ZeroDistroZh.supported, true)
  assert.equal(win11ZeroDistroZh.status, 'needs_import')
  assert.equal(win11ZeroDistroZh.wslVersion, '3.0.5.0')

  // 4k. Windows 11 ARM64 running x64-emulated Electron (both WoW64 env & 64-bit Prism via HKLM registry) -> MUST pick `vmArch='arm64'`!
  assert.equal(resolveWindowsHostArch('x64', { PROCESSOR_ARCHITEW6432: 'ARM64', PROCESSOR_ARCHITECTURE: 'AMD64' }), 'arm64')
  assert.equal(resolveWindowsHostArch('x64', { PROCESSOR_ARCHITECTURE: 'AMD64' }, { readRegArch: () => 'ARM64' }), 'arm64')
  const wow64Arm = detectWinVmSupport({
    platform: 'win32',
    arch: 'x64',
    release: '10.0.26300',
    env: { PROCESSOR_ARCHITECTURE: 'AMD64' },
    readRegArch: () => 'ARM64',
    runWslSync: (args) => {
      if (args[0] === '--version') return { ok: true, code: 0, stdout: 'WSL 版本: 3.0.5.0\n内核版本: 6.18.58.1-1\n', stderr: '' }
      return { ok: false, code: 1, stdout: '适用于 Linux 的 Windows 子系统没有已安装的分发。', stderr: '' }
    },
  })
  assert.equal(wow64Arm.arch, 'arm64')
  assert.equal(wow64Arm.vmArch, 'arm64')
}

// 5. Pure-JS POSIX tar builder (verified with real `tar -xf` + CRLF->LF normalization on .sh)
{
  const dir = mkdtempSync(join(tmpdir(), 'win-vm-tar-'))
  try {
    const tarBuf = createPosixTarBuffer([
      { path: 'botscreen/hello.py', content: 'print("ok")\n' },
      { path: 'wsl-init.sh', content: '#!/bin/sh\r\necho hi\r\n' },
    ])
    const tarPath = join(dir, 'bundle.tar')
    const outDir = join(dir, 'out')
    mkdirSync(outDir, { recursive: true })
    writeFileSync(tarPath, tarBuf)
    execFileSync('tar', ['-xf', tarPath, '-C', outDir])
    assert.equal(readFileSync(join(outDir, 'botscreen', 'hello.py'), 'utf8'), 'print("ok")\n')
    assert.equal(readFileSync(join(outDir, 'wsl-init.sh'), 'utf8'), '#!/bin/sh\necho hi\n')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

// 6. readWindowsSystemProxy parser
{
  const proxy = readWindowsSystemProxy({
    platform: 'win32',
    runRegSync: () => '    ProxyEnable    REG_DWORD    0x1\r\n    ProxyServer    REG_SZ    127.0.0.1:7890\r\n',
  })
  assert.deepEqual(proxy, { enabled: true, server: '127.0.0.1:7890' })
  const disabled = readWindowsSystemProxy({
    platform: 'win32',
    runRegSync: () => '    ProxyEnable    REG_DWORD    0x0\r\n',
  })
  assert.deepEqual(disabled, { enabled: false, server: '' })
}

// 7. WinVmManager: dual-channel mirror provisioning + wsl --import + code sync + stale detection + stopVm
{
  const dir = mkdtempSync(join(tmpdir(), 'win-vm-mgr-'))
  const fakePayload = Buffer.from('fake-wsl-rootfs-tar-gz-content-0123456789')
  const payloadSha = createHash('sha256').update(fakePayload).digest('hex')
  const mirrorServer = http.createServer((req, res) => {
    if (req.url === '/manifest.json') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({
        schemaVersion: 1,
        releaseTag: DEFAULT_WSL_RELEASE_TAG,
        artifacts: {
          wsl_amd64: {
            filename: DEFAULT_WSL_ARTIFACTS.wsl_amd64.filename,
            size: fakePayload.length,
            sha256: payloadSha,
          },
        },
      }))
      return
    }
    if (req.url === `/${DEFAULT_WSL_ARTIFACTS.wsl_amd64.filename}`) {
      res.writeHead(200, { 'content-type': 'application/gzip', 'content-length': fakePayload.length })
      res.end(fakePayload)
      return
    }
    res.writeHead(404)
    res.end()
  })
  await new Promise(r => mirrorServer.listen(0, '127.0.0.1', r))
  const mirrorPort = mirrorServer.address().port

  try {
    const fakePlugin = join(dir, 'plugin')
    mkdirSync(join(fakePlugin, 'botscreen'), { recursive: true })
    writeFileSync(join(fakePlugin, 'botscreen', '__main__.py'), '# v1\n')
    const wslCalls = []
    const mgr = new WinVmManager({
      pluginRoot: fakePlugin,
      botscreenRoot: fakePlugin,
      vmRoot: join(dir, 'vm'),
      dataDir: join(dir, 'screens'),
      logDir: join(dir, 'logs'),
      logger: noopLogger,
      mirrorChannels: [{ name: 'local-test', region: 'custom', baseUrl: `http://127.0.0.1:${mirrorPort}` }],
      platformInfo: {
        isWin: true,
        supported: true,
        status: 'needs_import',
        platform: 'win32',
        arch: 'x64',
        vmArch: 'amd64',
        buildNumber: 22631,
        distro: DEFAULT_WSL_DISTRO,
        distroImported: false,
        distroState: 'NotImported',
        wslVersion: '2.3.26.0',
        kernelVersion: '5.15.167.4',
        reason: '',
        fixHint: '',
      },
      runWslSync: () => ({ ok: true, code: 0, stdout: '  NAME STATE VERSION\n  dsh-botscreen Stopped 2\n', stderr: '' }),
      runWslAsync: async (args, opts = {}) => {
        wslCalls.push({ args, hasInput: Boolean(opts.input && opts.input.length > 0) })
        if (args[0] === '--import') {
          assert.equal(existsSync(args[3]), true, 'downloaded tarball must exist during wsl --import')
          return { ok: true, code: 0, stdout: 'Import in progress...', stderr: '' }
        }
        return { ok: true, code: 0, stdout: '', stderr: '' }
      },
    })

    // Provision downloads via mirror, verifies SHA-256, runs `wsl --import`, cleans tarball
    const prov = await mgr.provision()
    assert.equal(prov.imported, true)
    assert.equal(mgr.platformInfo().status, 'ready')
    assert.equal(mgr.platformInfo().distroImported, true)
    assert.equal(wslCalls.some(c => c.args[0] === '--import' && c.args[1] === DEFAULT_WSL_DISTRO && c.args.includes('2')), true)
    assert.equal(existsSync(join(dir, 'vm', 'downloads', DEFAULT_WSL_ARTIFACTS.wsl_amd64.filename)), false)

    // Code sync + fingerprint stale detection
    const sync1 = await mgr.syncBotscreenCode()
    assert.equal(sync1.synced, true)
    assert.equal(mgr.isMountStale(), false)

    const sync2 = await mgr.syncBotscreenCode()
    assert.equal(sync2.synced, false)
    assert.equal(sync2.skipped, true)

    // Mutate plugin code -> isMountStale() flips to true
    writeFileSync(join(fakePlugin, 'botscreen', '__main__.py'), '# v2 upgraded!\n')
    assert.equal(mgr.isMountStale(), true)

    const fp = computeBotscreenFingerprint(join(fakePlugin, 'botscreen'))
    assert.equal(fp.fileCount, 1)

    // stopVm terminates ONLY dsh-botscreen (never --shutdown)
    await mgr.stopVm({ port: 6299 })
    assert.equal(wslCalls.some(c => c.args[0] === '--terminate' && c.args[1] === DEFAULT_WSL_DISTRO), true)
    assert.equal(wslCalls.some(c => c.args[0] === '--shutdown'), false)
  } finally {
    await new Promise(r => mirrorServer.close(r))
    rmSync(dir, { recursive: true, force: true })
  }
}

// 8. TCP fallback bridge (`127.0.0.1:<local>` -> `<targetHost>:<targetPort>`)
{
  const targetSrv = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ ok: true, api_version: 4, via: 'wsl-bridge' }))
  })
  await new Promise(r => targetSrv.listen(0, '127.0.0.1', r))
  const targetPort = targetSrv.address().port
  const bridge = await startWslTcpBridge({ listenHost: '127.0.0.1', listenPort: 0, targetHost: '127.0.0.1', targetPort })
  try {
    const res = await fetch(`http://127.0.0.1:${bridge.port}/healthz`)
    assert.equal(res.status, 200)
    const body = await res.json()
    assert.equal(body.via, 'wsl-bridge')
  } finally {
    await bridge.close()
    await new Promise(r => targetSrv.close(r))
  }
}

// 9. ScreenBridge Windows Track W1 integration + wsl-v1 mirrors
{
  const channels = buildMirrorChannels({ releaseTag: DEFAULT_WSL_RELEASE_TAG })
  assert.equal(channels.some(c => c.region === 'cn' && c.baseUrl.includes('/wsl-v1')), true)
  assert.equal(channels.some(c => c.region === 'global' && c.baseUrl.includes('/wsl-v1')), true)

  const bridge = new ScreenBridge({
    gatewayUrl: 'http://127.0.0.1:6200',
    autoSpawn: true,
    platformInfo: { isMac: false, supported: false, platform: 'win32', arch: 'x64' },
    winPlatformInfo: {
      isWin: true,
      supported: true,
      status: 'ready',
      platform: 'win32',
      arch: 'x64',
      vmArch: 'amd64',
      buildNumber: 22631,
      distro: DEFAULT_WSL_DISTRO,
      distroImported: true,
      distroState: 'Stopped',
      wslVersion: '2.3.26.0',
      kernelVersion: '5.15.167.4',
      reason: '',
      fixHint: '',
    },
    winVm: {
      canAutoStart: () => true,
      isRunning: () => false,
      isMountStale: () => false,
      touchActivity() {},
      platformInfo: () => ({ isWin: true, supported: true, status: 'ready' }),
      diagnostics: () => ({ backend: 'win-wsl2-microvm', supported: true, status: 'ready', distro: DEFAULT_WSL_DISTRO }),
      stopVm: async () => ({ stopped: true, wasRunning: false }),
    },
  })
  assert.equal(bridge.isWinVmLocal(), true)
  assert.equal(bridge.isMacVmLocal(), false)
  assert.equal(bridge.isManagedVmLocal(), true)
  assert.equal(bridge.managedVmBackend(), 'win-wsl2-microvm')
  assert.equal(bridge.canAutoStart(), true)
  assert.equal(bridge.diagnostics().backend, 'win-wsl2-microvm')
  assert.equal(bridge.diagnostics().vm.distro, DEFAULT_WSL_DISTRO)
}

// 10. Python botscreen/config.py `BOTSCREEN_HOST_ASSETS_ROOT` dual-layer pathing
{
  const out = execFileSync(
    'python3',
    [
      '-c',
      'import json; from botscreen.config import paths_for; p = paths_for("bot_win_01"); print(json.dumps({"home": p.home, "runtime": p.runtime, "downloads": p.downloads, "artifacts": p.artifacts, "audit": p.audit}))',
    ],
    {
      encoding: 'utf8',
      env: {
        ...process.env,
        PYTHONPATH: join(process.cwd(), 'modules', 'virtual-screen'),
        BOTSCREEN_DATA_ROOT: '/var/lib/dsh-botscreen',
        BOTSCREEN_HOST_ASSETS_ROOT: '/mnt/c/Users/Alice/.dsh/botmode/screens',
      },
    },
  )
  const paths = JSON.parse(out)
  assert.equal(paths.home, '/var/lib/dsh-botscreen/bot_win_01/home')
  assert.equal(paths.runtime, '/var/lib/dsh-botscreen/bot_win_01/runtime')
  assert.equal(paths.downloads, '/mnt/c/Users/Alice/.dsh/botmode/screens/bot_win_01/downloads')
  assert.equal(paths.artifacts, '/mnt/c/Users/Alice/.dsh/botmode/screens/bot_win_01/artifacts')
  assert.equal(paths.audit, '/mnt/c/Users/Alice/.dsh/botmode/screens/bot_win_01/audit')
}

// 11. Mirror latency speed test (`probeMirrors` + `summarizeMirrorProbe`)
{
  const slowServer = http.createServer((req, res) => {
    setTimeout(() => {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end('{}')
    }, 80)
  })
  const fastServer = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end('{}')
  })
  await new Promise(r => slowServer.listen(0, '127.0.0.1', r))
  await new Promise(r => fastServer.listen(0, '127.0.0.1', r))
  try {
    const channels = [
      { id: 'slow', name: '慢节点', region: 'global', priority: 1, baseUrl: `http://127.0.0.1:${slowServer.address().port}` },
      { id: 'fast', name: '快节点', region: 'cn', priority: 2, baseUrl: `http://127.0.0.1:${fastServer.address().port}` },
    ]
    const probed = await probeMirrors({ releaseTag: DEFAULT_WSL_RELEASE_TAG, channels, timeoutMs: 2000 })
    assert.equal(probed.mirrors.length, 2)
    assert.equal(probed.fastest?.name, '快节点')
    assert.equal(probed.mirrors[0].name, '快节点')
    assert.equal(probed.mirrors[0].reachable, true)
    assert.equal(typeof probed.mirrors[0].latencyMs, 'number')
    assert.equal(probed.mirrors[0].latencyMs < probed.mirrors[1].latencyMs, true)
    const summary = summarizeMirrorProbe([{ id: 'x', name: 'X', region: 'cn', reachable: false, latencyMs: 999999 }])
    assert.equal(summary[0].latencyMs, null)
  } finally {
    await new Promise(r => slowServer.close(r))
    await new Promise(r => fastServer.close(r))
  }
}

// 12. Windows system proxy parsing, WSL2 loopback rewrite, and one-click WSL2 setup
{
  assert.equal(parseWindowsProxyServer('127.0.0.1:7890'), 'http://127.0.0.1:7890')
  assert.equal(parseWindowsProxyServer('http=127.0.0.1:7890;https=127.0.0.1:7891'), 'http://127.0.0.1:7891')
  assert.equal(rewriteProxyForWsl('http://127.0.0.1:7890', '172.24.0.1'), 'http://172.24.0.1:7890')
  assert.equal(rewriteProxyForWsl('http://10.0.0.5:8080', '172.24.0.1'), 'http://10.0.0.5:8080')
  const regProxy = resolveWindowsHostProxyUrl({
    env: {},
    platform: 'win32',
    runRegSync: () => 'ProxyEnable    REG_DWORD    0x1\nProxyServer    REG_SZ    127.0.0.1:7897\n',
  })
  assert.equal(regProxy, 'http://127.0.0.1:7897')

  // One-click WSL2 install flow (needs_wsl_install -> elevated `wsl --install --no-distribution`)
  let installed = false
  const elevatedCalls = []
  const mgr = new WinVmManager({
    logger: noopLogger,
    platformInfo: {
      isWin: true,
      supported: false,
      status: 'needs_wsl_install',
      platform: 'win32',
      arch: 'x64',
      vmArch: 'amd64',
      buildNumber: 22631,
      distro: DEFAULT_WSL_DISTRO,
      distroImported: false,
      reason: '需要启用 WSL2',
      fixHint: 'wsl --install --no-distribution',
    },
    runWslSync: (args) => {
      if (!installed) return { ok: false, code: 1, stdout: '', stderr: '0x8007019e WindowsSubsystemForLinux not enabled' }
      if (args[0] === '--version') return { ok: true, code: 0, stdout: 'WSL version: 2.3.26.0\nKernel version: 5.15.167.4\n', stderr: '' }
      return { ok: true, code: 0, stdout: '  NAME STATE VERSION\n', stderr: '' }
    },
  })
  assert.equal(mgr.canOneClickSetup(), true)
  const res = await mgr.autoInstallWsl({
    runElevated: async (args) => {
      elevatedCalls.push(args)
      installed = true
    },
  })
  assert.equal(res.ok, true)
  assert.equal(res.rebootRequired, false)
  assert.deepEqual(elevatedCalls, [['--install', '--no-distribution']])
  assert.equal(mgr.platformInfo().supported, true)

  // Verify ensureRunning forwards Windows proxy rewritten to WSL2 host gateway IP
  const dir = mkdtempSync(join(tmpdir(), 'dsh-win-proxy-'))
  try {
    mkdirSync(join(dir, 'botscreen'), { recursive: true })
    writeFileSync(join(dir, 'botscreen', '__main__.py'), '# ok\n')
    const spawnedArgs = []
    const mgr2 = new WinVmManager({
      pluginRoot: dir,
      botscreenRoot: dir,
      vmRoot: join(dir, 'vm'),
      dataDir: join(dir, 'screens'),
      logDir: join(dir, 'logs'),
      logger: noopLogger,
      platformInfo: {
        isWin: true,
        supported: true,
        status: 'ready',
        platform: 'win32',
        arch: 'x64',
        vmArch: 'amd64',
        buildNumber: 22631,
        distro: DEFAULT_WSL_DISTRO,
        distroImported: true,
      },
      proxyReader: () => 'http://127.0.0.1:7890',
      runWslAsync: async (args) => {
        if (args.some(a => typeof a === 'string' && a.includes('ip route show default'))) {
          return { ok: true, code: 0, stdout: '172.28.16.1\n', stderr: '' }
        }
        return { ok: true, code: 0, stdout: '', stderr: '' }
      },
      spawnImpl: (cmd, args, opts) => {
        spawnedArgs.push({ cmd, args, opts })
        return { exitCode: null, killed: false, unref() {}, kill() {} }
      },
    })
    let probes = 0
    await mgr2.ensureRunning({
      port: 6298,
      healthProbe: async () => ({ available: (++probes) >= 2 }),
      bootTimeoutMs: 5000,
    })
    assert.equal(spawnedArgs.length, 1)
    assert.equal(spawnedArgs[0].opts.detached, false, 'Windows wsl.exe must NOT use detached:true (avoids Windows Terminal popup)')
    assert.equal(spawnedArgs[0].opts.windowsHide, true)
    assert.equal(spawnedArgs[0].args.includes('HTTPS_PROXY=http://172.28.16.1:7890'), true)
    assert.equal(spawnedArgs[0].args.includes('HTTP_PROXY=http://172.28.16.1:7890'), true)
    await mgr2.stopVm({ port: 6298 })

    // Verify WSL1 compatibility runtime passes BOTSCREEN_CAPTURE=xlib and BOTSCREEN_WSL_VERSION=1
    const spawnedWsl1 = []
    const mgrWsl1 = new WinVmManager({
      pluginRoot: dir,
      botscreenRoot: dir,
      vmRoot: join(dir, 'vm'),
      dataDir: join(dir, 'screens'),
      logDir: join(dir, 'logs'),
      logger: noopLogger,
      platformInfo: {
        isWin: true,
        supported: true,
        status: 'ready',
        platform: 'win32',
        arch: 'arm64',
        vmArch: 'arm64',
        buildNumber: 26100,
        distro: DEFAULT_WSL_DISTRO,
        distroImported: true,
        wslRuntimeVersion: 1,
      },
      proxyReader: () => '',
      runWslAsync: async () => ({ ok: true, code: 0, stdout: '', stderr: '' }),
      spawnImpl: (cmd, args, opts) => {
        spawnedWsl1.push({ cmd, args, opts })
        return { exitCode: null, killed: false, unref() {}, kill() {} }
      },
    })
    let probes1 = 0
    await mgrWsl1.ensureRunning({
      port: 6297,
      healthProbe: async () => ({ available: (++probes1) >= 2 }),
      bootTimeoutMs: 5000,
    })
    assert.equal(spawnedWsl1.length, 1)
    assert.equal(spawnedWsl1[0].opts.detached, false)
    assert.equal(spawnedWsl1[0].args.includes('BOTSCREEN_CAPTURE=xlib'), true)
    assert.equal(spawnedWsl1[0].args.includes('BOTSCREEN_WSL_VERSION=1'), true)
    await mgrWsl1.stopVm({ port: 6297 })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

console.log('✓ win-vm.test.mjs all assertions passed')
