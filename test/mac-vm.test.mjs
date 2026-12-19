import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  buildMirrorChannels,
  downloadArtifactWithMirrors,
  rankMirrorChannels,
} from '../modules/virtual-screen/host/mac-vm-mirrors.js'
import {
  MacVmManager,
  detectMacVmSupport,
  parseMacSwapUsage,
  parseMacVmStat,
} from '../modules/virtual-screen/host/mac-vm.js'
import { BotApi } from '../modules/api/index.js'
import { ScreenBridge } from '../modules/virtual-screen/host/screen.js'
import { BotStore } from '../modules/settings/store.js'

function sha256Buf(buf) {
  return createHash('sha256').update(buf).digest('hex')
}

async function startServer(handler) {
  const server = http.createServer(handler)
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  return {
    server,
    port,
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise(resolve => server.close(resolve)),
  }
}

async function main() {
  // 1. OS & Architecture auto-detection
  {
    const armMac = detectMacVmSupport({ platform: 'darwin', arch: 'arm64', release: '24.2.0' })
    assert.equal(armMac.isMac, true)
    assert.equal(armMac.supported, true)
    assert.equal(armMac.vmArch, 'arm64')
    assert.equal(armMac.darwinMajor, 24)

    const x64Mac = detectMacVmSupport({ platform: 'darwin', arch: 'x64', release: '22.6.0' })
    assert.equal(x64Mac.isMac, true)
    assert.equal(x64Mac.supported, true)
    assert.equal(x64Mac.vmArch, 'amd64')

    const oldMac = detectMacVmSupport({ platform: 'darwin', arch: 'arm64', release: '21.6.0' })
    assert.equal(oldMac.isMac, true)
    assert.equal(oldMac.supported, false)
    assert.match(oldMac.reason, /macOS 13/)

    const linux = detectMacVmSupport({ platform: 'linux', arch: 'arm64', release: '6.8.0' })
    assert.equal(linux.isMac, false)
    assert.equal(linux.supported, false)
  }

  // 2. Built-in dual mirror channels (CN + Global + Custom override)
  {
    const defaults = buildMirrorChannels({ env: {} })
    const regions = new Set(defaults.map(c => c.region))
    assert.ok(regions.has('cn'), 'must include built-in China domestic mirrors')
    assert.ok(regions.has('global'), 'must include built-in International mirror')

    const withOverrides = buildMirrorChannels({
      env: {
        BOTSCREEN_VM_MIRROR_URL: 'https://corp.example.cn/vm',
        BOTSCREEN_VM_CN_MIRROR_URL: 'https://oss-cn.example.com/vm',
        BOTSCREEN_VM_GLOBAL_MIRROR_URL: 'https://r2-global.example.com/vm',
      },
    })
    assert.equal(withOverrides[0].region, 'custom')
    assert.equal(withOverrides[0].baseUrl, 'https://corp.example.cn/vm')
    assert.ok(withOverrides.some(c => c.region === 'cn' && c.baseUrl === 'https://oss-cn.example.com/vm'))
    assert.ok(withOverrides.some(c => c.region === 'global' && c.baseUrl === 'https://r2-global.example.com/vm'))
  }

  // 3. Mirror latency probe + failover (broken CN -> corrupt CN -> resumable Range Global) + SHA-256 verification
  const workDir = mkdtempSync(join(tmpdir(), 'dsh-mac-vm-test-'))
  try {
    const payload = Buffer.alloc(128 * 1024, 'A')
    payload.write('DSH-BOTSCREEN-VM-PAYLOAD-END', payload.length - 32)
    const expectedHash = sha256Buf(payload)
    const corruptPayload = Buffer.alloc(128 * 1024, 'B')

    const brokenCn = await startServer((_req, res) => {
      res.writeHead(503)
      res.end('upstream unavailable')
    })

    const corruptCn = await startServer((req, res) => {
      if (req.method === 'HEAD') {
        res.writeHead(200, { 'content-length': String(corruptPayload.length) })
        res.end()
        return
      }
      res.writeHead(200, { 'content-length': String(corruptPayload.length) })
      res.end(corruptPayload)
    })

    let rangeHeaderSeen = ''
    const globalOk = await startServer((req, res) => {
      if (req.method === 'HEAD') {
        res.writeHead(200, { 'content-length': String(payload.length), 'accept-ranges': 'bytes' })
        res.end()
        return
      }
      const range = String(req.headers.range || '')
      if (range.startsWith('bytes=')) {
        rangeHeaderSeen = range
        const start = Number.parseInt(range.slice(6).split('-')[0], 10) || 0
        const slice = payload.subarray(start)
        res.writeHead(206, {
          'content-length': String(slice.length),
          'content-range': `bytes ${start}-${payload.length - 1}/${payload.length}`,
        })
        res.end(slice)
        return
      }
      res.writeHead(200, { 'content-length': String(payload.length) })
      res.end(payload)
    })

    try {
      const channels = [
        { name: 'cn-broken', region: 'cn', baseUrl: brokenCn.baseUrl, priority: 1 },
        { name: 'cn-corrupt', region: 'cn', baseUrl: corruptCn.baseUrl, priority: 2 },
        { name: 'global-ok', region: 'global', baseUrl: globalOk.baseUrl, priority: 3 },
      ]

      // Probe should put reachable mirrors ahead of broken 503 mirror
      const ranked = await rankMirrorChannels(channels, { probeFile: 'test.bin', regionPref: 'cn' })
      assert.equal(ranked[ranked.length - 1].name, 'cn-broken')

      // Failover from corrupt CN -> Global OK
      const dest1 = join(workDir, 'dl1', 'test.bin')
      const phases = []
      const res1 = await downloadArtifactWithMirrors({
        channels: [
          { name: 'cn-broken', region: 'cn', baseUrl: brokenCn.baseUrl },
          { name: 'cn-corrupt', region: 'cn', baseUrl: corruptCn.baseUrl },
          { name: 'global-ok', region: 'global', baseUrl: globalOk.baseUrl },
        ],
        filename: 'test.bin',
        destPath: dest1,
        expectedSha256: expectedHash,
        expectedSize: payload.length,
        onProgress: (p) => phases.push(p.phase),
      })
      assert.equal(res1.mirror.name, 'global-ok')
      assert.equal(res1.sha256, expectedHash)
      assert.ok(phases.includes('downloading'))
      assert.ok(phases.includes('verifying'))
      assert.equal(Buffer.compare(readFileSync(dest1), payload), 0)

      // HTTP Range resume from existing .part file
      const dest2 = join(workDir, 'dl2', 'test.bin')
      mkdirSync(join(workDir, 'dl2'), { recursive: true })
      writeFileSync(`${dest2}.part`, payload.subarray(0, 4096))
      const res2 = await downloadArtifactWithMirrors({
        channels: [{ name: 'global-ok', region: 'global', baseUrl: globalOk.baseUrl }],
        filename: 'test.bin',
        destPath: dest2,
        expectedSha256: expectedHash,
        expectedSize: payload.length,
      })
      assert.equal(rangeHeaderSeen, 'bytes=4096-')
      assert.equal(res2.resumed, true)
      assert.equal(Buffer.compare(readFileSync(dest2), payload), 0)
    } finally {
      await brokenCn.close()
      await corruptCn.close()
      await globalOk.close()
    }

    // 4. End-to-end MacVmManager + ScreenBridge provisioning, VirtioFS mount flags, vsock bridge & 2-stage idle auto-reclaim
    const stageDir = join(workDir, 'stage')
    const binStage = join(stageDir, 'runner')
    const imgStage = join(stageDir, 'img')
    const artifactsDir = join(stageDir, 'artifacts')
    mkdirSync(binStage, { recursive: true })
    mkdirSync(imgStage, { recursive: true })
    mkdirSync(artifactsDir, { recursive: true })

    const signalLog = join(workDir, 'mock-vm-events.jsonl')
    const mockRunnerScript = `#!/usr/bin/env node
import { appendFileSync, writeFileSync } from 'node:fs'
import http from 'node:http'

const args = process.argv.slice(2)
const argVal = (flag) => {
  const i = args.indexOf(flag)
  return i >= 0 ? args[i + 1] : ''
}
const pf = argVal('--port-forward') // 127.0.0.1:<port>:6200
const parts = pf.split(':')
const host = parts.length === 3 ? parts[0] : '127.0.0.1'
const port = Number(parts.length === 3 ? parts[1] : parts[0])
const pidFile = argVal('--pid-file')
if (pidFile) writeFileSync(pidFile, String(process.pid) + '\\n')

const logEvent = (ev) => appendFileSync(${JSON.stringify(signalLog)}, JSON.stringify({ ...ev, ts: Date.now() }) + '\\n')
logEvent({ type: 'boot', args })

const srv = http.createServer((req, res) => {
  if (req.url === '/healthz') {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ ok: true, api_version: 4, capabilities: ['tile_stream', 'system_info'], pid: process.pid }))
    return
  }
  if (req.url === '/api/screens') {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ screens: [{ bot_id: 'bot_01', state: 'STOPPED' }] }))
    return
  }
  res.writeHead(404)
  res.end('not found')
})
srv.listen(port, host)

process.on('SIGUSR1', () => logEvent({ type: 'SIGUSR1' }))
process.on('SIGUSR2', () => logEvent({ type: 'SIGUSR2' }))
process.on('SIGTERM', () => {
  logEvent({ type: 'SIGTERM' })
  srv.close(() => process.exit(0))
})
`
    writeFileSync(join(binStage, 'dsh-botvm'), mockRunnerScript, { mode: 0o755 })
    writeFileSync(join(imgStage, 'vmlinuz'), 'MOCK-ARM64-KERNEL')
    writeFileSync(join(imgStage, 'initrd.img'), 'MOCK-INITRD')
    writeFileSync(join(imgStage, 'rootfs.img'), 'MOCK-EXT4-ROOTFS')

    const runnerTar = join(artifactsDir, 'dsh-botvm-darwin-universal.tar.gz')
    const imgTar = join(artifactsDir, 'botscreen-vm-linux-arm64.tar.gz')
    execFileSync('tar', ['-C', binStage, '-czf', runnerTar, 'dsh-botvm'])
    execFileSync('tar', ['-C', imgStage, '-czf', imgTar, 'vmlinuz', 'initrd.img', 'rootfs.img'])

    const runnerBuf = readFileSync(runnerTar)
    const imgBuf = readFileSync(imgTar)
    const manifest = {
      schemaVersion: 1,
      releaseTag: 'vm-v1',
      artifacts: {
        runner_universal: {
          filename: 'dsh-botvm-darwin-universal.tar.gz',
          size: runnerBuf.length,
          sha256: sha256Buf(runnerBuf),
        },
        image_arm64: {
          filename: 'botscreen-vm-linux-arm64.tar.gz',
          size: imgBuf.length,
          sha256: sha256Buf(imgBuf),
        },
      },
    }

    let downloadCount = 0
    const mirrorSrv = await startServer((req, res) => {
      const name = String(req.url || '/').replace(/^\/+/, '')
      if (name === 'manifest.json') {
        const body = Buffer.from(JSON.stringify(manifest))
        res.writeHead(200, { 'content-type': 'application/json', 'content-length': String(body.length) })
        res.end(req.method === 'HEAD' ? undefined : body)
        return
      }
      const filePath = join(artifactsDir, name)
      if (!existsSync(filePath)) {
        res.writeHead(404)
        res.end('not found')
        return
      }
      const data = readFileSync(filePath)
      if (req.method === 'GET') downloadCount += 1
      res.writeHead(200, { 'content-length': String(data.length) })
      res.end(req.method === 'HEAD' ? undefined : data)
    })

    // Pick a free ephemeral port for the mock VM gateway
    const portProbe = await startServer((_q, r) => r.end())
    const vmPort = portProbe.port
    await portProbe.close()

    const vmRoot = join(workDir, 'vm-home')
    const logDir = join(workDir, 'logs')
    const pluginRoot = join(workDir, 'fake-plugin')
    mkdirSync(join(pluginRoot, 'botscreen'), { recursive: true })
    const macPlatform = detectMacVmSupport({ platform: 'darwin', arch: 'arm64', release: '24.1.0' })

    const macVm = new MacVmManager({
      pluginRoot,
      botscreenRoot: pluginRoot,
      dataRoot: join(workDir, 'screens-data'),
      logDir,
      vmRoot,
      platformInfo: macPlatform,
      mirrorChannels: [
        { name: 'cn-mock', region: 'cn', baseUrl: mirrorSrv.baseUrl, priority: 1 },
      ],
      balloonIdleSec: 0.25,
      idleStopSec: 0.8,
      idleCheckIntervalMs: 120,
    })

    const bridge = new ScreenBridge({
      gatewayUrl: `http://127.0.0.1:${vmPort}`,
      autoSpawn: true,
      logDir,
      botscreenRoot: pluginRoot,
      platformInfo: macPlatform,
      macVm,
    })

    try {
      assert.equal(bridge.canAutoStart(), true, 'macOS Track 1B should be auto-startable without Linux Python/Xvfb')
      const preDiag = bridge.diagnostics()
      assert.equal(preDiag.backend, 'macos-vz-microvm')
      assert.equal(preDiag.vm.vmArch, 'arm64')

      // First ensureGateway(): downloads runner + arm64 image, verifies SHA-256, boots VM
      const bootRes = await bridge.ensureGateway({ timeoutMs: 10_000 })
      assert.equal(bootRes.available, true)
      assert.equal(bootRes.spawned, true)
      assert.equal(bootRes.backend, 'macos-vz-microvm')
      assert.equal(downloadCount, 2, 'should download runner + arm64 image once')

      const runningDiag = bridge.diagnostics()
      assert.equal(runningDiag.vm.running, true)
      assert.equal(runningDiag.vm.imageCached, true)
      assert.equal(runningDiag.vm.provisioning.phase, 'ready')

      // Verify VirtioFS RO/RW mounts and vsock port-forward flags were passed to dsh-botvm
      const readEvents = () => readFileSync(signalLog, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l))
      const bootEvent = readEvents().find(e => e.type === 'boot')
      assert.ok(bootEvent, 'mock dsh-botvm must have booted')
      assert.ok(bootEvent.args.includes(`botscreen:${pluginRoot}:ro`), 'must mount botscreen RO via VirtioFS')
      assert.ok(bootEvent.args.includes(`data:${join(workDir, 'screens-data')}:rw`), 'must mount data dir RW via VirtioFS')
      assert.ok(bootEvent.args.includes(`127.0.0.1:${vmPort}:6200`), 'must bridge localhost port via vsock')

      // Wait for Stage 1 idle balloon shrink (SIGUSR1)
      const waitForEvent = async (type, maxMs = 4000) => {
        const deadline = Date.now() + maxMs
        while (Date.now() < deadline) {
          if (readEvents().some(e => e.type === type)) return true
          await new Promise(r => setTimeout(r, 80))
        }
        return false
      }

      assert.equal(await waitForEvent('SIGUSR1', 3000), true, 'must send SIGUSR1 to shrink Virtio memory balloon on idle')

      // Activity wakes balloon immediately (SIGUSR2)
      macVm.touchActivity()
      assert.equal(await waitForEvent('SIGUSR2', 1500), true, 'touchActivity must restore memory balloon via SIGUSR2')

      // Wait for Stage 2 idle VM poweroff (SIGTERM -> 0 MB host RAM / 0% CPU)
      assert.equal(await waitForEvent('SIGTERM', 4000), true, 'must gracefully stop MicroVM after idle timeout')
      await new Promise(r => setTimeout(r, 250))
      assert.equal(macVm.isRunning(vmPort), false, 'VM should be completely stopped after idle reclaim')

      // Transparent cold-boot restart on next request — must reuse cached assets (zero re-download!)
      const rebootRes = await bridge.ensureGateway({ timeoutMs: 10_000 })
      assert.equal(rebootRes.available, true)
      assert.equal(rebootRes.spawned, true)
      assert.equal(downloadCount, 2, 'must reuse cached runner & image with zero re-downloads')
    } finally {
      await bridge.stopLocalVm()
      await mirrorSrv.close()
    }

    // 5. Boot timeout regression: ensureRunning() MUST kill the spawned VM process & include console log tail
    {
      const hangRunner = join(workDir, 'hang-botvm')
      writeFileSync(hangRunner, `#!/usr/bin/env node
import { writeFileSync } from 'node:fs'
const args = process.argv.slice(2)
const argVal = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : '' }
if (argVal('--pid-file')) writeFileSync(argVal('--pid-file'), String(process.pid) + '\\n')
if (argVal('--console-log')) writeFileSync(argVal('--console-log'), 'SyntaxError: simulated guest crash\\n')
setInterval(() => {}, 1000)
process.on('SIGTERM', () => process.exit(0))
`, { mode: 0o755 })

      const timeoutVm = new MacVmManager({
        pluginRoot,
        botscreenRoot: pluginRoot,
        dataRoot: join(workDir, 'screens-data'),
        logDir,
        vmRoot,
        vmBin: hangRunner,
        platformInfo: macPlatform,
      })

      let caught = null
      try {
        await timeoutVm.ensureRunning({
          host: '127.0.0.1',
          port: vmPort,
          healthProbe: async () => ({ available: false }),
          bootTimeoutMs: 600,
        })
      } catch (err) {
        caught = err
      }
      assert.ok(caught, 'must throw on boot timeout')
      assert.match(caught.message, /SyntaxError: simulated guest crash/, 'must include guest console tail in timeout error')
      assert.equal(timeoutVm.isRunning(vmPort), false, 'must kill spawned dsh-botvm on timeout so port is not leaked')
      assert.equal(timeoutVm.diagnostics(vmPort).provisioning.phase, 'error')
    }

    // 6. Accurate macOS vm_stat & vm.swapusage parsing (Activity Monitor / MemAvailable semantics, no purgeable double-count)
    {
      const sampleVmStat = [
        'Mach Virtual Memory Statistics: (page size of 16384 bytes)',
        'Pages free:                                20000.',
        'Pages active:                             350000.',
        'Pages inactive:                           320000.',
        'Pages speculative:                         10000.',
        'Pages wired down:                         180000.',
        'Pages purgeable:                           30000.',
        'File-backed pages:                        250000.',
        'Anonymous pages:                          430000.',
        'Pages occupied by compressor:             120000.',
      ].join('\n')
      const total16G = 16 * 1024 * 1024 * 1024
      const parsed = parseMacVmStat(sampleVmStat, total16G, { arch: 'arm64' })
      // App(430000 - 30000) + Wired(180000) + Compressed(120000) = 700000 pages * 16384
      assert.equal(parsed.pageSize, 16384)
      assert.equal(parsed.usedBytes, 700000 * 16384)
      assert.equal(parsed.availBytes, total16G - 700000 * 16384)
      assert.equal(parsed.freeBytes, 20000 * 16384)

      // Legacy fallback when Anonymous pages line is absent (no purgeable double-count)
      const legacyVmStat = [
        'Mach Virtual Memory Statistics: (page size of 4096 bytes)',
        'Pages free: 10000.',
        'Pages inactive: 20000.',
        'Pages speculative: 5000.',
        'Pages purgeable: 9000.',
      ].join('\n')
      const parsedLegacy = parseMacVmStat(legacyVmStat, 8 * 1024 * 1024 * 1024, { arch: 'x64' })
      assert.equal(parsedLegacy.availBytes, (10000 + 20000 + 5000) * 4096)

      const swap = parseMacSwapUsage('total = 2048.00M  used = 512.50M  free = 1535.50M  (encrypted)')
      assert.equal(swap.swapTotalBytes, 2048 * 1024 * 1024)
      assert.equal(swap.swapUsedBytes, Math.floor(512.5 * 1024 * 1024))
    }

    // 7. Balloon-shrink 409 MemoryBlocked recovery + macOS host telemetry (never leaks VM "(none)/1982MB/1.81G" as Mac host!)
    {
      const portProbe2 = await startServer((_q, r) => r.end())
      const balloonPort = portProbe2.port
      await portProbe2.close()

      const balloonLog = join(workDir, 'balloon-events.jsonl')
      const balloonRunner = join(workDir, 'balloon-botvm')
      writeFileSync(balloonRunner, `#!/usr/bin/env node
import { appendFileSync, writeFileSync } from 'node:fs'
import http from 'node:http'

const args = process.argv.slice(2)
const argVal = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : '' }
const pf = argVal('--port-forward')
const parts = pf.split(':')
const host = parts.length === 3 ? parts[0] : '127.0.0.1'
const port = Number(parts.length === 3 ? parts[1] : parts[0])
if (argVal('--pid-file')) writeFileSync(argVal('--pid-file'), String(process.pid) + '\\n')

const logEv = (ev) => appendFileSync(${JSON.stringify(balloonLog)}, JSON.stringify({ ...ev, ts: Date.now() }) + '\\n')
let shrunk = false
let screenState = 'STOPPED'
let systemStreamHits = 0

process.on('SIGUSR1', () => {
  shrunk = true
  logEv({ type: 'SIGUSR1' })
})
process.on('SIGUSR2', () => {
  logEv({ type: 'SIGUSR2' })
  // Simulate realistic Linux virtio_balloon async deflate latency (~180ms)
  setTimeout(() => {
    shrunk = false
    logEv({ type: 'DEFLATED' })
  }, 180)
})

const srv = http.createServer((req, res) => {
  const availMb = shrunk ? 235 : 1750
  const usedMb = 1982 - availMb
  const blocker = shrunk
    ? '内存不足，暂不拉起虚拟屏：可用 235 MB / 限额 1982 MB，需要至少 256 MB（BOTSCREEN_MIN_FREE_MB）。'
    : null
  const guestHost = {
    hostname: '(none)',
    os: 'Linux',
    arch: 'aarch64',
    kernel: '6.1.0-vm',
    cgroup: true,
    available_mb: availMb,
    limit_mb: 1982,
    min_free_mb: 256,
    blocker,
    cpu: { usage_percent: 0.2, cores: 4 },
    memory: { total_mb: 1982, used_mb: usedMb, available_mb: availMb, usage_percent: Math.round((usedMb / 1982) * 1000) / 10, blocker },
    disk: { path: '/', total_gb: 1.81, used_gb: 1.44, free_gb: 0.37, usage_percent: 79.5 },
    uptime: { seconds: 668, formatted: '11分 8秒' },
  }
  if (req.url === '/healthz') {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ ok: true, api_version: 4, capabilities: ['tile_stream', 'system_info'], pid: process.pid }))
    return
  }
  if (req.url === '/api/screens') {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ screens: [{ bot_id: 'bot_01', state: screenState }], host: guestHost }))
    return
  }
  if (req.url.startsWith('/api/system/stream')) {
    systemStreamHits += 1
    logEv({ type: 'VM_SYSTEM_STREAM_HIT', count: systemStreamHits })
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    res.end('data: ' + JSON.stringify({ type: 'system', ...guestHost }) + '\\n\\n')
    return
  }
  if (req.url.startsWith('/api/system')) {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ ok: true, source: 'gateway', ...guestHost }))
    return
  }
  if (req.url.includes('/ensure') && req.method === 'POST') {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ bot_id: 'bot_01', state: screenState, agent_token: 'tok-1', epoch: 1 }))
    return
  }
  if (req.url.includes('/start') && req.method === 'POST') {
    if (shrunk) {
      logEv({ type: 'START_409' })
      res.writeHead(409, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ detail: blocker, blocked: 'memory', available_mb: availMb, limit_mb: 1982, min_free_mb: 256 }))
      return
    }
    screenState = 'AGENT_ACTIVE'
    logEv({ type: 'START_OK' })
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ bot_id: 'bot_01', state: screenState }))
    return
  }
  res.writeHead(404)
  res.end('not found')
})
srv.listen(port, host)
process.on('SIGTERM', () => srv.close(() => process.exit(0)))
`, { mode: 0o755 })

      const balloonVm = new MacVmManager({
        pluginRoot,
        botscreenRoot: pluginRoot,
        dataRoot: join(workDir, 'screens-data'),
        logDir,
        vmRoot,
        vmBin: balloonRunner,
        platformInfo: macPlatform,
        balloonIdleSec: 0.15,
        idleStopSec: 60,
        idleCheckIntervalMs: 80,
      })
      const balloonBridge = new ScreenBridge({
        gatewayUrl: `http://127.0.0.1:${balloonPort}`,
        autoSpawn: true,
        logDir,
        botscreenRoot: pluginRoot,
        platformInfo: macPlatform,
        macVm: balloonVm,
      })

      try {
        const ready = await balloonBridge.ensureGateway({ timeoutMs: 8000 })
        assert.equal(ready.available, true)

        // Wait for idle balloon shrink (SIGUSR1)
        const waitEv = async (type, maxMs = 3000) => {
          const deadline = Date.now() + maxMs
          while (Date.now() < deadline) {
            if (existsSync(balloonLog)) {
              const evs = readFileSync(balloonLog, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l))
              if (evs.some(e => e.type === type)) return evs
            }
            await new Promise(r => setTimeout(r, 60))
          }
          return []
        }
        const evAfterShrink = await waitEv('SIGUSR1', 3000)
        assert.ok(evAfterShrink.some(e => e.type === 'SIGUSR1'), 'balloon must shrink on idle')
        assert.equal(balloonVm.isBalloonShrunk(), true)

        // Scenario A: Known-shrunk VM -> start() awaits SIGUSR2 deflate and succeeds WITHOUT hitting 409!
        const startedA = await balloonBridge.start('bot_01')
        assert.equal(startedA.state, 'AGENT_ACTIVE')
        const evAfterA = readFileSync(balloonLog, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l))
        assert.equal(evAfterA.filter(e => e.type === 'START_409').length, 0, 'pre-deflate wait must avoid 409 completely')
        assert.equal(evAfterA.filter(e => e.type === 'START_OK').length, 1)

        // Scenario B: Simulate plugin reload where VM balloon is ALREADY shrunk (fresh bridge has #balloonShrunk=false)
        process.kill(balloonVm.diagnostics(balloonPort).pid, 'SIGUSR1')
        await new Promise(r => setTimeout(r, 120))
        const freshVm = new MacVmManager({
          pluginRoot,
          botscreenRoot: pluginRoot,
          dataRoot: join(workDir, 'screens-data'),
          logDir,
          vmRoot,
          vmBin: balloonRunner,
          platformInfo: macPlatform,
          balloonIdleSec: 0,
          idleStopSec: 0,
        })
        const freshBridge = new ScreenBridge({
          gatewayUrl: `http://127.0.0.1:${balloonPort}`,
          autoSpawn: true,
          logDir,
          botscreenRoot: pluginRoot,
          platformInfo: macPlatform,
          macVm: freshVm,
        })
        const startedB = await freshBridge.start('bot_01')
        assert.equal(startedB.state, 'AGENT_ACTIVE', '409 memory block must auto-force SIGUSR2 deflate and succeed on retry')
        const evAfterB = readFileSync(balloonLog, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l))
        assert.ok(evAfterB.some(e => e.type === 'START_409'), 'Scenario B should have hit initial 409 and auto-recovered')
        assert.equal(evAfterB.filter(e => e.type === 'START_OK').length, 2)

        // Verify BotApi reports real Host metrics (`source: 'macos-host'`), NOT guest VM "(none)/1982MB/1.81G"!
        const store = new BotStore(join(workDir, 'store'))
        await store.load()
        const mockCtx = { get: (k) => (k === 'connection' ? { requestRejection: () => undefined } : null) }
        const api = new BotApi({ ctx: mockCtx, store, screen: freshBridge })
        const sysInfo = await api.getSystemInfo()
        assert.equal(sysInfo.system.source, 'macos-host')
        assert.equal(sysInfo.system.degraded, false)
        assert.notEqual(sysInfo.system.hostname, '(none)', 'must report real host hostname, not guest VM (none)')
        assert.equal(sysInfo.system.backend, 'macos-vz-microvm')
        assert.equal(sysInfo.system.vm.guest.hostname, '(none)', 'guest VM telemetry should still be attached under vm.guest')
        assert.equal(sysInfo.system.gatewayAvailable, true)

        // Verify SSE /botmode/api/system/stream streams host metrics directly without hitting VM /api/system/stream
        const chunks = []
        const mockRes = {
          statusCode: 200,
          headers: {},
          writableEnded: false,
          setHeader(k, v) { this.headers[k.toLowerCase()] = v },
          write(c) { chunks.push(Buffer.isBuffer(c) ? c.toString('utf8') : String(c)) },
          end() { this.writableEnded = true },
        }
        await api.handle({ method: 'GET', url: '/botmode/api/system/stream?interval=2', headers: {} }, mockRes)
        const sseText = chunks.join('')
        assert.ok(sseText.includes('"source":"macos-host"'), 'SSE stream in macOS mode must report macos-host metrics')
        assert.ok(!sseText.includes('"hostname":"(none)"'), 'SSE stream must not leak guest VM (none) hostname')
        const evAfterStream = readFileSync(balloonLog, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l))
        assert.equal(evAfterStream.filter(e => e.type === 'VM_SYSTEM_STREAM_HIT').length, 0, 'macOS host SSE must not open VM /api/system/stream')
      } finally {
        await balloonBridge.stopLocalVm()
      }
    }

    // 6. GitHub Release 404 auto-discovery & RELEASE_ASSETS_MISSING structured error + sibling cache reuse
    {
      const payload = Buffer.from('discovered-vm-image-tarball-bytes')
      const mockFetchDiscover = async (url) => {
        const u = String(url)
        if (u.includes('/releases/download/vm-v1/')) {
          return new Response('Not Found', { status: 404 })
        }
        if (u.includes('api.github.com/repos/kdczyz/dsh-quay-bot/releases')) {
          return new Response(JSON.stringify([
            {
              tag_name: 'vm-v2',
              draft: false,
              assets: [{ name: 'botscreen-vm-linux-arm64.tar.gz' }],
            },
          ]), { status: 200, headers: { 'content-type': 'application/json' } })
        }
        if (u.includes('/releases/download/vm-v2/botscreen-vm-linux-arm64.tar.gz')) {
          return new Response(payload, { status: 200, headers: { 'content-type': 'application/octet-stream' } })
        }
        return new Response('Not Found', { status: 404 })
      }
      const destDiscovered = join(workDir, 'discovered.tar.gz')
      const dl = await downloadArtifactWithMirrors({
        channels: buildMirrorChannels({ releaseTag: 'vm-v1', env: {} }),
        filename: 'botscreen-vm-linux-arm64.tar.gz',
        destPath: destDiscovered,
        fetchImpl: mockFetchDiscover,
      })
      assert.equal(dl.bytes, payload.length, 'must auto-discover vm-v2 release when vm-v1 returns 404')

      // When NO release carries the asset, must surface RELEASE_ASSETS_MISSING
      const mockFetchAll404 = async (url) => {
        if (String(url).includes('api.github.com/repos/')) {
          return new Response(JSON.stringify([{ tag_name: 'v1.0.29', draft: false, assets: [] }]), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
        }
        return new Response('Not Found', { status: 404 })
      }
      let missingErr = null
      try {
        await downloadArtifactWithMirrors({
          channels: buildMirrorChannels({ releaseTag: 'vm-v1', env: {} }),
          filename: 'botscreen-vm-linux-arm64.tar.gz',
          destPath: join(workDir, 'missing.tar.gz'),
          fetchImpl: mockFetchAll404,
        })
      } catch (err) {
        missingErr = err
      }
      assert.equal(missingErr?.code, 'RELEASE_ASSETS_MISSING')
      assert.ok(missingErr.message.includes('vm-v1'))

      // Sibling image cache reuse across release tag changes (prevents re-download after reinstall/tag bump)
      const reuseVmRoot = join(workDir, 'reuse-vm-root')
      const prevImgDir = join(reuseVmRoot, 'images', 'vm-v0-arm64')
      mkdirSync(prevImgDir, { recursive: true })
      writeFileSync(join(prevImgDir, '.ready.json'), JSON.stringify({ releaseTag: 'vm-v0' }))
      writeFileSync(join(prevImgDir, 'vmlinuz'), 'kernel')
      writeFileSync(join(prevImgDir, 'rootfs.img'), 'rootfs')
      const reuseVm = new MacVmManager({
        vmRoot: reuseVmRoot,
        platformInfo: { isMac: true, supported: true, platform: 'darwin', arch: 'arm64', vmArch: 'arm64', darwinMajor: 24, reason: '' },
      })
      assert.equal(reuseVm.hasCachedImage(), true, 'must reuse cached sibling arch image instead of re-downloading')
    }
  } finally {
    rmSync(workDir, { recursive: true, force: true })
  }

  console.log('✓ mac-vm.test.mjs all assertions passed')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
