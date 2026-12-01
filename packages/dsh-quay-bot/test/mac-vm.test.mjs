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
} from '../host/mac-vm-mirrors.js'
import { MacVmManager, detectMacVmSupport } from '../host/mac-vm.js'
import { ScreenBridge } from '../host/screen.js'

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
  } finally {
    rmSync(workDir, { recursive: true, force: true })
  }

  console.log('✓ mac-vm.test.mjs all assertions passed')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
