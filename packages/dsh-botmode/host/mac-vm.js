/**
 * macOS Built-in MicroVM Manager (Track 1B — Apple Virtualization.framework).
 *
 * Provides a zero-external-dependency, zero-TCC-popup, zero-focus-stealing virtual desktop
 * backend on macOS (Apple Silicon arm64 & Intel x86_64):
 * - Auto-detects `darwin` + `arm64`/`x64` + macOS >= 13 (Darwin >= 22)
 * - Lazily downloads & verifies `dsh-botvm` (if not bundled) and Linux MicroVM image
 *   via built-in China domestic + International dual mirror channels
 * - Mounts plugin's `botscreen/` code read-only via VirtioFS (instant plugin updates, no image rebuild)
 * - Mounts `~/.dsh/botmode/screens` read-write via VirtioFS (profiles/downloads/artifacts stay on macOS)
 * - Bridges `127.0.0.1:<port>` <-> VM `AF_VSOCK:6200` deterministically (no DHCP IP probing)
 * - Two-stage automatic idle resource reclamation:
 *     1) `SIGUSR1` -> Virtio memory balloon shrink when all screens are stopped
 *     2) `SIGTERM` -> Graceful VM poweroff after idle timeout -> 0 MB RAM / 0% CPU on macOS
 */
import { execFile, execFileSync, spawn } from 'node:child_process'
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  rmSync,
  writeFileSync,
  closeSync,
} from 'node:fs'
import os, { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

import {
  DEFAULT_ARTIFACTS,
  DEFAULT_VM_RELEASE_TAG,
  buildMirrorChannels,
  downloadArtifactWithMirrors,
  fetchVmManifest,
  rankMirrorChannels,
} from './mac-vm-mirrors.js'

const execFileAsync = promisify(execFile)
const __dirname = dirname(fileURLToPath(import.meta.url))
// Bump whenever `dsh-botvm` ships a required fix (1.0.1 fixes non-blocking VsockProxy EAGAIN drops)
const REQUIRED_RUNNER_VERSION = '1.0.1'

const DEFAULT_ENTITLEMENTS_PLIST = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>com.apple.security.virtualization</key>
    <true/>
    <key>com.apple.security.hypervisor</key>
    <true/>
</dict>
</plist>
`

export function detectMacVmSupport({
  platform = os.platform(),
  arch = os.arch(),
  release = os.release(),
} = {}) {
  const isMac = platform === 'darwin'
  const darwinMajor = Number.parseInt(String(release || '').split('.')[0] || '0', 10) || 0
  const supportedArch = arch === 'arm64' || arch === 'x64'
  const vmArch = arch === 'arm64' ? 'arm64' : 'amd64'

  if (!isMac) {
    return { isMac: false, supported: false, platform, arch, vmArch, darwinMajor, reason: 'not-darwin' }
  }
  if (!supportedArch) {
    return {
      isMac: true,
      supported: false,
      platform,
      arch,
      vmArch,
      darwinMajor,
      reason: `不支持的 macOS CPU 架构: ${arch}（仅支持 arm64 / x64）`,
    }
  }
  if (darwinMajor > 0 && darwinMajor < 22) {
    return {
      isMac: true,
      supported: false,
      platform,
      arch,
      vmArch,
      darwinMajor,
      reason: `内置轻量 MicroVM 需要 macOS 13 (Ventura, Darwin 22) 及以上版本（当前 Darwin ${darwinMajor}）`,
    }
  }
  return {
    isMac: true,
    supported: true,
    platform,
    arch,
    vmArch,
    darwinMajor,
    reason: '',
  }
}

/**
 * Accurate macOS host memory telemetry using `sysctl` + `vm_stat`.
 * Unlike `os.freemem()` (which excludes inactive/purgeable pages and looks artificially tiny on macOS),
 * this reflects real available memory comparable to Linux `MemAvailable`.
 */
export function collectMacHostMemory() {
  try {
    const totalRaw = execFileSync('sysctl', ['-n', 'hw.memsize'], { encoding: 'utf8', timeout: 2500 }).trim()
    const totalBytes = Number.parseInt(totalRaw, 10) || os.totalmem()
    const vmStat = execFileSync('vm_stat', [], { encoding: 'utf8', timeout: 2500 })
    const pageMatch = vmStat.match(/page size of (\d+) bytes/i)
    const pageSize = pageMatch ? Number.parseInt(pageMatch[1], 10) : 16384
    const pages = (label) => {
      const m = vmStat.match(new RegExp(`${label}:\\s+(\\d+)`, 'i'))
      return m ? Number.parseInt(m[1], 10) : 0
    }
    const freePages = pages('Pages free')
    const inactivePages = pages('Pages inactive')
    const speculativePages = pages('Pages speculative')
    const purgeablePages = pages('Pages purgeable')
    const freeBytes = freePages * pageSize
    const availBytes = Math.min(
      totalBytes,
      (freePages + inactivePages + speculativePages + purgeablePages) * pageSize,
    )
    return {
      totalBytes,
      freeBytes,
      availBytes: availBytes > 0 ? availBytes : os.freemem(),
      ok: true,
    }
  } catch {
    return {
      totalBytes: os.totalmem(),
      freeBytes: os.freemem(),
      availBytes: os.freemem(),
      ok: false,
    }
  }
}

/**
 * Find macOS local processes listening on `port` that belong to `dsh-botvm` or `botscreen`.
 */
export function findMacGatewayPidsOnPort(port, hintedPid = 0) {
  const pids = new Set()
  const isTargetProc = (pid) => {
    try {
      const cmd = execFileSync('ps', ['-p', String(pid), '-o', 'command='], {
        encoding: 'utf8',
        timeout: 2500,
      })
      return cmd.includes('dsh-botvm') || cmd.includes('botscreen') || cmd.includes('uvicorn')
    } catch {
      return false
    }
  }
  if (hintedPid > 0 && isTargetProc(hintedPid)) pids.add(hintedPid)
  try {
    const raw = execFileSync('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'], {
      encoding: 'utf8',
      timeout: 3000,
    })
    for (const line of raw.split(/\s+/)) {
      const pid = Number.parseInt(line.trim(), 10)
      if (Number.isFinite(pid) && pid > 0 && pid !== process.pid && isTargetProc(pid)) {
        pids.add(pid)
      }
    }
  } catch { /* ignore when port unused or lsof unavailable */ }
  return [...pids]
}

function isPidAlive(pid) {
  if (!Number.isFinite(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

function readPidFile(pidFile) {
  try {
    const n = Number.parseInt(readFileSync(pidFile, 'utf8').trim(), 10)
    return Number.isFinite(n) && n > 0 ? n : 0
  } catch {
    return 0
  }
}

function ensureEntitlementsPlist(pluginRoot, vmRoot) {
  const bundled = join(pluginRoot, 'bin', 'darwin-universal', 'entitlements.plist')
  if (existsSync(bundled)) return bundled
  const fallback = join(vmRoot, 'bin', 'entitlements.plist')
  mkdirSync(dirname(fallback), { recursive: true })
  if (!existsSync(fallback)) {
    writeFileSync(fallback, DEFAULT_ENTITLEMENTS_PLIST, 'utf8')
  }
  return fallback
}

function ensureVirtualizationSignature(binPath, pluginRoot, vmRoot, logger) {
  if (os.platform() !== 'darwin') return true
  try {
    const out = execFileSync('/usr/bin/codesign', ['-d', '--entitlements', ':-', binPath], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 5000,
    })
    if (out.includes('com.apple.security.virtualization')) {
      return true
    }
  } catch { /* unsigned or missing entitlement -> ad-hoc sign below */ }

  const plist = ensureEntitlementsPlist(pluginRoot, vmRoot)
  try {
    execFileSync('/usr/bin/codesign', ['--force', '--sign', '-', '--entitlements', plist, binPath], {
      stdio: 'ignore',
      timeout: 10_000,
    })
    logger?.info?.(`mac-vm: ad-hoc signed ${binPath} with Virtualization.framework entitlement`)
    return true
  } catch (error) {
    logger?.warn?.(`mac-vm: codesign failed for ${binPath}: ${error instanceof Error ? error.message : String(error)}`)
    return false
  }
}

function cloneRootfsCopyOnWrite(srcPath, dstPath) {
  mkdirSync(dirname(dstPath), { recursive: true })
  if (os.platform() === 'darwin') {
    try {
      // APFS clonefile (instant, zero extra disk blocks until modified)
      execFileSync('/bin/cp', ['-c', srcPath, dstPath], { stdio: 'ignore', timeout: 30_000 })
      return
    } catch { /* fallback to regular copy on non-APFS volumes */ }
  }
  copyFileSync(srcPath, dstPath)
}

export class MacVmManager {
  #pluginRoot
  #botscreenRoot
  #dataRoot
  #vmRoot
  #logger
  #platformInfo
  #explicitVmBin
  #mirrorChannels
  #fetchImpl
  #skipMirrorProbe
  #balloonIdleSec
  #idleStopSec
  #idleCheckIntervalMs
  #pid = 0
  #activePort = 6200
  #lastActivityAt = Date.now()
  #zeroScreensSince = 0
  #balloonShrunk = false
  #idleTimer = null
  #provisioning = {
    phase: 'idle', // idle | probing_mirrors | downloading | verifying | extracting | signing | booting | ready | error
    artifact: '',
    mirrorName: '',
    mirrorRegion: '',
    downloadedBytes: 0,
    totalBytes: 0,
    percent: null,
    speedBps: 0,
    attempt: 0,
    error: '',
    updatedAt: 0,
  }

  constructor({
    pluginRoot = resolve(__dirname, '..'),
    botscreenRoot = '',
    dataRoot = '',
    logDir = '',
    vmRoot = '',
    vmBin = '',
    logger = null,
    platformInfo = null,
    mirrorChannels = null,
    fetchImpl = fetch,
    skipMirrorProbe = false,
    balloonIdleSec = undefined,
    idleStopSec = undefined,
    idleCheckIntervalMs = 15_000,
  } = {}) {
    this.#pluginRoot = resolve(pluginRoot)
    this.#botscreenRoot = resolve(botscreenRoot || this.#pluginRoot)
    const baseDir = logDir || join(homedir(), '.dsh', 'botmode')
    this.#dataRoot = resolve(dataRoot || process.env.BOTSCREEN_DATA_ROOT || join(baseDir, 'screens'))
    this.#vmRoot = resolve(vmRoot || process.env.BOTSCREEN_VM_ROOT || join(baseDir, 'vm'))
    this.#explicitVmBin = String(vmBin || process.env.BOTSCREEN_VM_BIN || '').trim()
    this.#logger = logger
    this.#platformInfo = platformInfo || detectMacVmSupport()
    this.#mirrorChannels = mirrorChannels
    this.#fetchImpl = fetchImpl
    this.#skipMirrorProbe = Boolean(skipMirrorProbe)
    this.#balloonIdleSec = Number.isFinite(balloonIdleSec)
      ? Math.max(0, balloonIdleSec)
      : Math.max(0, Number.parseInt(process.env.BOTSCREEN_VM_BALLOON_IDLE_SEC || '30', 10) || 30)
    this.#idleStopSec = Number.isFinite(idleStopSec)
      ? Math.max(0, idleStopSec)
      : Math.max(0, Number.parseInt(process.env.BOTSCREEN_VM_IDLE_STOP_SEC || '300', 10) || 300)
    this.#idleCheckIntervalMs = Math.max(50, idleCheckIntervalMs)
  }

  platformInfo() {
    return { ...this.#platformInfo }
  }

  canAutoStart() {
    return Boolean(this.#platformInfo.supported)
  }

  vmRoot() {
    return this.#vmRoot
  }

  isRunning(port = this.#activePort) {
    if (isPidAlive(this.#pid)) return true
    const pidFile = this.#pidFileFor(port)
    const filePid = readPidFile(pidFile)
    if (isPidAlive(filePid)) {
      this.#pid = filePid
      return true
    }
    return false
  }

  #pidFileFor(port) {
    return join(this.#vmRoot, 'instances', `port-${port}`, 'vm.pid')
  }

  #consoleLogFor(port) {
    return join(this.#vmRoot, 'instances', `port-${port}`, 'console.log')
  }

  #instanceRootfsFor(port) {
    return join(this.#vmRoot, 'instances', `port-${port}`, 'rootfs.img')
  }

  #releaseTag() {
    return process.env.BOTSCREEN_VM_RELEASE_TAG || DEFAULT_VM_RELEASE_TAG
  }

  #imageDir() {
    return join(this.#vmRoot, 'images', `${this.#releaseTag()}-${this.#platformInfo.vmArch}`)
  }

  #setProvisioning(patch) {
    this.#provisioning = {
      ...this.#provisioning,
      ...patch,
      updatedAt: Date.now(),
    }
  }

  resolveBundledRunnerBin() {
    if (this.#explicitVmBin && existsSync(this.#explicitVmBin)) {
      return this.#explicitVmBin
    }
    const bundledCandidates = [
      join(this.#pluginRoot, 'bin', 'darwin-universal', 'dsh-botvm'),
      join(this.#pluginRoot, 'bin', `darwin-${this.#platformInfo.arch}`, 'dsh-botvm'),
    ]
    const bundled = bundledCandidates.find(p => existsSync(p))
    if (bundled) return bundled

    const cached = join(this.#vmRoot, 'bin', 'dsh-botvm')
    const marker = join(this.#vmRoot, 'bin', '.runner.json')
    if (existsSync(cached) && existsSync(marker)) {
      try {
        const meta = JSON.parse(readFileSync(marker, 'utf8'))
        if (meta?.minVersion === REQUIRED_RUNNER_VERSION) return cached
      } catch { /* stale or unreadable -> trigger clean re-download */ }
    }
    return ''
  }

  hasCachedImage() {
    const dir = this.#imageDir()
    return existsSync(join(dir, '.ready.json'))
      && existsSync(join(dir, 'vmlinuz'))
      && existsSync(join(dir, 'rootfs.img'))
  }

  diagnostics(port = this.#activePort) {
    const running = this.isRunning(port)
    return {
      backend: 'macos-vz-microvm',
      supported: this.#platformInfo.supported,
      platform: this.#platformInfo.platform,
      arch: this.#platformInfo.arch,
      vmArch: this.#platformInfo.vmArch,
      darwinMajor: this.#platformInfo.darwinMajor,
      reason: this.#platformInfo.reason,
      running,
      pid: running ? this.#pid : 0,
      balloonShrunk: this.#balloonShrunk,
      runnerPresent: Boolean(this.resolveBundledRunnerBin()),
      imageCached: this.hasCachedImage(),
      vmRoot: this.#vmRoot,
      idleStopSec: this.#idleStopSec,
      balloonIdleSec: this.#balloonIdleSec,
      provisioning: { ...this.#provisioning },
    }
  }

  /**
   * Called by ScreenBridge on every active API / takeover / Agent call to keep VM warm
   * and immediately expand the Virtio memory balloon back to active capacity if shrunk.
   */
  touchActivity() {
    this.#lastActivityAt = Date.now()
    this.#zeroScreensSince = 0
    if (this.#balloonShrunk && isPidAlive(this.#pid)) {
      try {
        process.kill(this.#pid, 'SIGUSR2')
        this.#balloonShrunk = false
        this.#logger?.debug?.(`mac-vm: restored active memory balloon (pid=${this.#pid})`)
      } catch { /* ignore */ }
    }
  }

  /**
   * Ensure both `dsh-botvm` binary and arch-matched Linux MicroVM image exist locally.
   * Downloads missing artifacts lazily via built-in CN domestic + Global international mirrors.
   */
  async ensureAssets() {
    if (!this.#platformInfo.supported) {
      throw new Error(this.#platformInfo.reason || '当前平台不支持 macOS MicroVM')
    }
    mkdirSync(join(this.#vmRoot, 'bin'), { recursive: true })
    mkdirSync(join(this.#vmRoot, 'downloads'), { recursive: true })

    let runnerBin = this.resolveBundledRunnerBin()
    const imageReady = this.hasCachedImage()

    if (!runnerBin || !imageReady) {
      this.#setProvisioning({ phase: 'probing_mirrors', error: '', percent: 0 })
      const baseChannels = buildMirrorChannels({
        releaseTag: this.#releaseTag(),
        channels: this.#mirrorChannels,
      })
      const ranked = await rankMirrorChannels(baseChannels, {
        probeFile: 'manifest.json',
        skipProbe: this.#skipMirrorProbe,
        fetchImpl: this.#fetchImpl,
      })
      const { manifest } = await fetchVmManifest({
        channels: ranked,
        fetchImpl: this.#fetchImpl,
        logger: this.#logger,
      })
      const artifacts = manifest?.artifacts || DEFAULT_ARTIFACTS

      // 1. Download `dsh-botvm` universal binary if not bundled in plugin
      if (!runnerBin) {
        const runnerSpec = artifacts.runner_universal || DEFAULT_ARTIFACTS.runner_universal
        const tarPath = join(this.#vmRoot, 'downloads', runnerSpec.filename)
        await downloadArtifactWithMirrors({
          channels: ranked,
          filename: runnerSpec.filename,
          destPath: tarPath,
          expectedSha256: runnerSpec.sha256 || '',
          expectedSize: runnerSpec.size || 0,
          fetchImpl: this.#fetchImpl,
          logger: this.#logger,
          onProgress: (p) => this.#setProvisioning(p),
        })
        this.#setProvisioning({ phase: 'extracting', artifact: runnerSpec.filename, percent: 100 })
        const binDir = join(this.#vmRoot, 'bin')
        await execFileAsync('tar', ['-xzf', tarPath, '-C', binDir], { timeout: 60_000 })
        rmSync(tarPath, { force: true })
        runnerBin = join(binDir, 'dsh-botvm')
        if (!existsSync(runnerBin)) {
          throw new Error(`解压 ${runnerSpec.filename} 后未找到 dsh-botvm 可执行文件`)
        }
        chmodSync(runnerBin, 0o755)
        writeFileSync(
          join(binDir, '.runner.json'),
          JSON.stringify({
            minVersion: REQUIRED_RUNNER_VERSION,
            releaseTag: this.#releaseTag(),
            sha256: runnerSpec.sha256 || '',
            installedAt: new Date().toISOString(),
          }, null, 2),
          'utf8',
        )
      }

      // 2. Download arch-matched Linux MicroVM image (arm64 / amd64)
      if (!imageReady) {
        const imgKey = `image_${this.#platformInfo.vmArch}`
        const imgSpec = artifacts[imgKey] || DEFAULT_ARTIFACTS[imgKey]
        if (!imgSpec) {
          throw new Error(`镜像清单缺少架构 ${this.#platformInfo.vmArch} 的制品定义`)
        }
        const tarPath = join(this.#vmRoot, 'downloads', imgSpec.filename)
        await downloadArtifactWithMirrors({
          channels: ranked,
          filename: imgSpec.filename,
          destPath: tarPath,
          expectedSha256: imgSpec.sha256 || '',
          expectedSize: imgSpec.size || 0,
          fetchImpl: this.#fetchImpl,
          logger: this.#logger,
          onProgress: (p) => this.#setProvisioning(p),
        })
        this.#setProvisioning({ phase: 'extracting', artifact: imgSpec.filename, percent: 100 })
        const targetDir = this.#imageDir()
        const stagingDir = `${targetDir}.tmp-${Date.now()}`
        mkdirSync(stagingDir, { recursive: true })
        try {
          await execFileAsync('tar', ['-xzf', tarPath, '-C', stagingDir], { timeout: 180_000 })
          if (!existsSync(join(stagingDir, 'vmlinuz')) || !existsSync(join(stagingDir, 'rootfs.img'))) {
            throw new Error(`镜像包 ${imgSpec.filename} 缺少 vmlinuz 或 rootfs.img`)
          }
          writeFileSync(
            join(stagingDir, '.ready.json'),
            JSON.stringify({
              releaseTag: this.#releaseTag(),
              vmArch: this.#platformInfo.vmArch,
              filename: imgSpec.filename,
              sha256: imgSpec.sha256 || '',
              installedAt: new Date().toISOString(),
            }, null, 2),
            'utf8',
          )
          rmSync(targetDir, { recursive: true, force: true })
          mkdirSync(dirname(targetDir), { recursive: true })
          await execFileAsync('mv', [stagingDir, targetDir], { timeout: 10_000 })
        } catch (err) {
          rmSync(stagingDir, { recursive: true, force: true })
          throw err
        } finally {
          rmSync(tarPath, { force: true })
        }
      }
    }

    // 3. Ensure macOS Virtualization.framework entitlement signature (zero Xcode required)
    this.#setProvisioning({ phase: 'signing', artifact: 'dsh-botvm' })
    chmodSync(runnerBin, 0o755)
    ensureVirtualizationSignature(runnerBin, this.#pluginRoot, this.#vmRoot, this.#logger)

    const imgDir = this.#imageDir()
    return {
      runnerBin,
      kernelPath: join(imgDir, 'vmlinuz'),
      initrdPath: existsSync(join(imgDir, 'initrd.img')) ? join(imgDir, 'initrd.img') : '',
      baseRootfsPath: join(imgDir, 'rootfs.img'),
    }
  }

  #computeVmSizing() {
    const hostCpus = Math.max(2, (os.cpus() || []).length || 2)
    const defaultCpus = Math.min(4, Math.max(2, Math.floor(hostCpus / 2)))
    const cpus = Math.max(1, Number.parseInt(process.env.BOTSCREEN_VM_CPUS || String(defaultCpus), 10) || defaultCpus)

    const hostRamMB = Math.floor(os.totalmem() / (1024 * 1024))
    const autoMemMB = Math.min(2048, Math.max(1024, Math.floor(hostRamMB * 0.25)))
    const memoryMB = Math.max(512, Number.parseInt(process.env.BOTSCREEN_VM_MEMORY_MB || String(autoMemMB), 10) || autoMemMB)
    const idleMemoryMB = Math.min(
      memoryMB,
      Math.max(384, Number.parseInt(process.env.BOTSCREEN_VM_IDLE_MEMORY_MB || '512', 10) || 512),
    )
    return { cpus, memoryMB, idleMemoryMB }
  }

  /**
   * Ensure the macOS MicroVM is provisioned and running, forwarding `host:port -> guest:6200`.
   */
  async ensureRunning({
    host = '127.0.0.1',
    port = 6200,
    healthProbe = null,
    bootTimeoutMs = 45_000,
  } = {}) {
    this.#activePort = port
    this.touchActivity()

    if (typeof healthProbe === 'function') {
      const quick = await healthProbe()
      if (quick?.available) {
        this.#setProvisioning({ phase: 'ready', error: '' })
        this.#ensureIdleReaper(port)
        return { available: true, spawned: false, pid: this.#pid }
      }
    }

    let assets
    try {
      assets = await this.ensureAssets()
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      this.#setProvisioning({ phase: 'error', error: msg })
      throw error
    }

    // Prepare per-port writable CoW rootfs clone
    const instanceRootfs = this.#instanceRootfsFor(port)
    if (!existsSync(instanceRootfs)) {
      cloneRootfsCopyOnWrite(assets.baseRootfsPath, instanceRootfs)
    }

    mkdirSync(this.#dataRoot, { recursive: true })
    const pidFile = this.#pidFileFor(port)
    const consoleLog = this.#consoleLogFor(port)
    mkdirSync(dirname(pidFile), { recursive: true })

    // If an old VM process on this port is still alive without responding to healthz, clean it up
    const stalePid = readPidFile(pidFile)
    if (stalePid && isPidAlive(stalePid)) {
      await this.stopVm({ port, timeoutMs: 5000 })
    }

    const { cpus, memoryMB, idleMemoryMB } = this.#computeVmSizing()
    const args = [
      '--kernel', assets.kernelPath,
      ...(assets.initrdPath ? ['--initrd', assets.initrdPath] : []),
      '--rootfs', instanceRootfs,
      '--cpus', String(cpus),
      '--memory-mb', String(memoryMB),
      '--idle-memory-mb', String(idleMemoryMB),
      '--mount', `botscreen:${this.#botscreenRoot}:ro`,
      '--mount', `data:${this.#dataRoot}:rw`,
      '--port-forward', `${host || '127.0.0.1'}:${port}:6200`,
      '--console-log', consoleLog,
      '--pid-file', pidFile,
    ]

    this.#setProvisioning({ phase: 'booting', artifact: 'dsh-botvm', error: '' })
    this.#logger?.info?.(
      `mac-vm: starting MicroVM (${this.#platformInfo.vmArch}, ${cpus} vCPU, ${memoryMB}MB max / ${idleMemoryMB}MB idle) -> ${host}:${port}`,
    )

    const stderrLogPath = join(dirname(pidFile), 'runner.log')
    let stderrFd = null
    try {
      stderrFd = openSync(stderrLogPath, 'a')
    } catch {
      stderrFd = null
    }

    let exitedCode = null
    let spawnError = ''
    let child
    try {
      child = spawn(assets.runnerBin, args, {
        cwd: this.#vmRoot,
        detached: true,
        stdio: stderrFd !== null ? ['ignore', stderrFd, stderrFd] : 'ignore',
      })
      this.#pid = child.pid || 0
      this.#balloonShrunk = false
      child.on('error', (err) => {
        spawnError = err instanceof Error ? err.message : String(err)
      })
      child.on('exit', (code) => {
        exitedCode = code
        if (this.#pid === child.pid) this.#pid = 0
      })
      child.unref()
    } finally {
      if (stderrFd !== null) {
        try { closeSync(stderrFd) } catch { /* ignore */ }
      }
    }

    const deadline = Date.now() + bootTimeoutMs
    while (Date.now() < deadline) {
      if (spawnError) {
        this.#setProvisioning({ phase: 'error', error: spawnError })
        throw new Error(`无法拉起 macOS MicroVM: ${spawnError}`)
      }
      if (exitedCode !== null) {
        const tail = this.#readTail(stderrLogPath) || this.#readTail(consoleLog)
        const msg = `macOS MicroVM 启动后退出 (code=${exitedCode}${tail ? `, ${tail}` : ''})`
        this.#setProvisioning({ phase: 'error', error: msg })
        throw new Error(msg)
      }
      if (typeof healthProbe === 'function') {
        const probe = await healthProbe()
        if (probe?.available) {
          this.#setProvisioning({ phase: 'ready', error: '' })
          this.#ensureIdleReaper(port)
          return { available: true, spawned: true, pid: this.#pid }
        }
      } else if (this.isRunning(port)) {
        this.#setProvisioning({ phase: 'ready', error: '' })
        this.#ensureIdleReaper(port)
        return { available: true, spawned: true, pid: this.#pid }
      }
      await new Promise(r => setTimeout(r, 250))
    }

    const tail = this.#readTail(consoleLog) || this.#readTail(stderrLogPath)
    await this.stopVm({ port, timeoutMs: 5000 }).catch(() => undefined)
    const timeoutMsg = `macOS MicroVM 在 ${Math.round(bootTimeoutMs / 1000)}s 内未就绪（控制台日志: ${consoleLog}${tail ? ` | ${tail}` : ''}）`
    this.#setProvisioning({ phase: 'error', error: timeoutMsg })
    throw new Error(timeoutMsg)
  }

  #readTail(filePath, maxBytes = 600) {
    try {
      return readFileSync(filePath, 'utf8').slice(-maxBytes).trim().split('\n').slice(-4).join(' | ')
    } catch {
      return ''
    }
  }

  #ensureIdleReaper(port) {
    if (this.#idleTimer) return
    if (this.#balloonIdleSec <= 0 && this.#idleStopSec <= 0) return
    this.#idleTimer = setInterval(() => {
      void this.#checkIdleReclaim(port)
    }, this.#idleCheckIntervalMs)
    if (typeof this.#idleTimer.unref === 'function') {
      this.#idleTimer.unref()
    }
  }

  async #checkIdleReclaim(port) {
    if (!this.isRunning(port)) {
      this.#stopIdleReaper()
      return
    }
    // Probe guest gateway active screen count
    let activeScreens = -1
    try {
      const res = await this.#fetchImpl(`http://127.0.0.1:${port}/api/screens`, {
        signal: AbortSignal.timeout(2000),
      })
      if (res.ok) {
        const body = await res.json()
        const screens = Array.isArray(body?.screens) ? body.screens : []
        activeScreens = screens.filter(s => s && s.state && s.state !== 'STOPPED').length
      }
    } catch {
      return
    }

    if (activeScreens > 0) {
      this.#zeroScreensSince = 0
      return
    }

    const now = Date.now()
    if (!this.#zeroScreensSince) {
      this.#zeroScreensSince = now
      return
    }

    const zeroSec = (now - this.#zeroScreensSince) / 1000
    const idleApiSec = (now - this.#lastActivityAt) / 1000
    const effectiveIdleSec = Math.min(zeroSec, idleApiSec)

    // Stage 1: Inflate Virtio memory balloon to return unused Linux RAM to macOS
    if (this.#balloonIdleSec > 0 && !this.#balloonShrunk && effectiveIdleSec >= this.#balloonIdleSec) {
      try {
        process.kill(this.#pid, 'SIGUSR1')
        this.#balloonShrunk = true
        this.#logger?.info?.(`mac-vm: all screens idle for ${Math.round(effectiveIdleSec)}s -> shrinking VM memory balloon`)
      } catch { /* ignore */ }
    }

    // Stage 2: Gracefully power off MicroVM -> 0 MB RAM / 0% CPU on macOS host
    if (this.#idleStopSec > 0 && effectiveIdleSec >= this.#idleStopSec) {
      this.#logger?.info?.(
        `mac-vm: all screens idle for ${Math.round(effectiveIdleSec)}s (>= ${this.#idleStopSec}s) -> stopping MicroVM to reclaim 100% host RAM/CPU`,
      )
      await this.stopVm({ port })
    }
  }

  #stopIdleReaper() {
    if (this.#idleTimer) {
      clearInterval(this.#idleTimer)
      this.#idleTimer = null
    }
  }

  /**
   * Gracefully stop the MicroVM (`SIGTERM` -> ACPI halt -> fallback `SIGKILL`).
   */
  async stopVm({ port = this.#activePort, timeoutMs = 8000 } = {}) {
    this.#stopIdleReaper()
    const pidFile = this.#pidFileFor(port)
    const targetPid = isPidAlive(this.#pid) ? this.#pid : readPidFile(pidFile)
    if (!targetPid || !isPidAlive(targetPid)) {
      this.#pid = 0
      this.#balloonShrunk = false
      return { stopped: true, wasRunning: false }
    }

    try { process.kill(targetPid, 'SIGTERM') } catch { /* ignore */ }

    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      if (!isPidAlive(targetPid)) break
      await new Promise(r => setTimeout(r, 150))
    }

    if (isPidAlive(targetPid)) {
      try { process.kill(targetPid, 'SIGKILL') } catch { /* ignore */ }
      await new Promise(r => setTimeout(r, 150))
    }

    this.#pid = 0
    this.#balloonShrunk = false
    this.#zeroScreensSince = 0
    this.#setProvisioning({ phase: 'idle', error: '' })
    return { stopped: true, wasRunning: true }
  }
}
