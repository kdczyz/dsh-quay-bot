import assert from 'node:assert/strict'
import { test } from 'node:test'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { createServiceManager, LaunchdService, SchTasksService, WATCHDOG_PATH } from '../modules/remote/src/service.mjs'

const noopLogger = { info() {}, warn() {}, error() {} }
const RUNTIME = { command: '/opt/homebrew/bin/node', extraEnv: {} }

function tempHome() {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-remote-svc-'))
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) }
}

test('createServiceManager: 平台分派与不支持平台返回 null', () => {
  const opts = { home: '/tmp', bin: '/tmp/x.mjs', configPath: '/tmp/config.json', logger: noopLogger, resolveRuntime: async () => RUNTIME }
  assert.equal(createServiceManager({ ...opts, platform: 'darwin' }) instanceof LaunchdService, true)
  assert.equal(createServiceManager({ ...opts, platform: 'win32' }) instanceof SchTasksService, true)
  assert.equal(createServiceManager({ ...opts, platform: 'linux' }), null)
})

test('launchd plist: KeepAlive + RunAtLoad + 正确的 ProgramArguments 与环境变量', () => {
  const home = tempHome()
  try {
    const svc = new LaunchdService({
      home: home.dir,
      bin: '/plugins/remote/bin/dsh-remote.mjs',
      configPath: join(home.dir, 'config.json'),
      logger: noopLogger,
      resolveRuntime: async () => ({ ...RUNTIME, extraEnv: { ELECTRON_RUN_AS_NODE: '1' } }),
    })
    const runtimeWithElectron = { ...RUNTIME, extraEnv: { ELECTRON_RUN_AS_NODE: '1' } }
    const body = svc.plistBody(runtimeWithElectron)
    assert.match(body, /<key>KeepAlive<\/key>\s*<true\/>/)
    assert.match(body, /<key>RunAtLoad<\/key>\s*<true\/>/)
    assert.match(body, /<string>up<\/string>/)
    assert.match(body, /<string>--foreground<\/string>/)
    assert.match(body, /<string>--config<\/string>/)
    assert.match(body, /DSH_REMOTE_HOME/)
    assert.match(body, /ELECTRON_RUN_AS_NODE/)
    assert.match(body, /StandardOutPath/)
    assert.equal(svc.kind, 'launchd')
    assert.match(svc.plistPath(), /launchd-svc-[^/]+\/Library\/LaunchAgents|Library\/LaunchAgents/)
  } finally {
    home.cleanup()
  }
})

test('launchd XML 转义：路径含 & 和引号不破坏 plist', () => {
  const home = tempHome()
  try {
    const svc = new LaunchdService({
      home: home.dir,
      bin: '/tmp/a&b/bin.mjs',
      configPath: join(home.dir, 'c"onfig.json'),
      logger: noopLogger,
      resolveRuntime: async () => RUNTIME,
    })
    const body = svc.plistBody(RUNTIME)
    assert.match(body, /a&amp;b/)
    assert.match(body, /c&quot;onfig/)
  } finally {
    home.cleanup()
  }
})

test('schtasks 命令：ONLOGON 计划任务指向常驻 watchdog', () => {
  const home = tempHome()
  try {
    const svc = new SchTasksService({
      home: home.dir,
      bin: 'C:\\plugins\\dsh-remote.mjs',
      configPath: join(home.dir, 'config.json'),
      logger: noopLogger,
      resolveRuntime: async () => ({ command: 'C:\\node.exe', extraEnv: {} }),
    })
    const cmd = svc.taskCommand({ command: 'C:\\node.exe', extraEnv: {} })
    assert.match(cmd, /node\.exe/)
    assert.match(cmd, /watchdog\.mjs/)
    assert.match(cmd, /dsh-remote\.mjs/)
    assert.match(cmd, /config\.json/)
    assert.equal(svc.kind, 'schtasks')
    assert.equal(existsSync(WATCHDOG_PATH), true, 'watchdog script must ship with the plugin')
  } finally {
    home.cleanup()
  }
})

test('watchdog --once：无 runtime 时请求拉起并写日志', async () => {
  const { spawnSync } = await import('node:child_process')
  const home = tempHome()
  try {
    // 放一个存在但内容为 --once 退出的假 node：watchdog 只检测并请求 bringUp，不真的启动 relay 也可以
    const fakeBin = join(home.dir, 'fake-relay.mjs')
    writeFileSync(fakeBin, '// fake\n')
    const config = join(home.dir, 'config.json')
    writeFileSync(config, '{}')
    const result = spawnSync(process.execPath, [WATCHDOG_PATH, fakeBin, config, home.dir, '--once'], {
      encoding: 'utf8',
      timeout: 10_000,
      env: { ...process.env, DSH_REMOTE_HOME: home.dir },
    })
    assert.equal(result.status, 0, result.stderr)
    const log = readFileSync(join(home.dir, 'logs', 'watchdog.log'), 'utf8')
    assert.match(log, /watchdog start/)
    assert.match(log, /down detected/)
    assert.match(log, /relaunch requested/)
  } finally {
    home.cleanup()
  }
})

test('watchdog --once：relay 存活且健康时不重启', async () => {
  const { spawn } = await import('node:child_process')
  const http = await import('node:http')
  const home = tempHome()
  const server = http.createServer((req, res) => { res.writeHead(200); res.end('ok') })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  let relay = null
  try {
    relay = spawn(process.execPath, ['-e', 'setInterval(()=>{},60000)'], { stdio: 'ignore' })
    mkdirSync(join(home.dir, 'state'), { recursive: true })
    const rtPath = join(home.dir, 'state', 'runtime.json')
    writeFileSync(rtPath, JSON.stringify({ pid: relay.pid, listen: { host: '127.0.0.1', port } }))
    // 异步启动 watchdog，避免 spawnSync 阻塞父进程事件循环导致 http server 无法响应
    const code = await new Promise((resolve) => {
      const child = spawn(process.execPath, [WATCHDOG_PATH, '/nonexistent.mjs', join(home.dir, 'config.json'), home.dir, '--once'], {
        stdio: 'ignore',
      })
      child.once('exit', (c) => resolve(c))
    })
    assert.equal(code, 0)
    const log = readFileSync(join(home.dir, 'logs', 'watchdog.log'), 'utf8')
    assert.match(log, /watchdog start/)
    assert.doesNotMatch(log, /down detected/)
    assert.doesNotMatch(log, /relaunch requested/)
  } finally {
    try { relay?.kill('SIGKILL') } catch {}
    await new Promise((resolve) => server.close(resolve))
    home.cleanup()
  }
})
