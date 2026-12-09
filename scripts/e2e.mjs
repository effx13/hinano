// pnpm e2e [suite[:arg,arg…]…] [--list] [--build] [--retries=N]: starts the example servers the
// chosen suites need (all suites by default), runs the suites one after another in headless
// Chrome, prints a PASS/FAIL table and stops everything it started. Expects `pnpm build` to have
// run unless --build is given. `bundlers:vite,--dev-only` passes arguments on to a suite.
// Env: CHROME (binary path), SHOTS (directory for screenshots and logs, a temp dir by default).
/* oxlint-disable no-await-in-loop */
import { spawn, spawnSync } from 'node:child_process'
import { appendFileSync, createWriteStream, mkdirSync, mkdtempSync, readFileSync } from 'node:fs'
import { connect } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromePath } from './chrome.mjs'

const root = resolve(import.meta.dirname, '..')
const windows = process.platform === 'win32'
const MINUTE = 60_000

const ports = {
  basic: 5300,
  elements: 5301,
  network: 5302,
  resources: 5303,
  react: 5304,
  tanstack: 5307,
  state: 5308,
  three: 5309,
  frameworks: 5310,
  isolation: 5311,
}

// `servers` are served by `pnpm dev`; `free` are ports the suite listens on itself.
const suites = {
  a11y: { file: 'examples/basic/e2e/a11y.mjs', servers: ['basic', 'frameworks'] },
  isolation: { file: 'examples/isolation/e2e/run.mjs', servers: ['isolation'] },
  elements: { file: 'examples/elements/e2e/elements.mjs', servers: ['elements'] },
  network: { file: 'examples/network/e2e/network.mjs', servers: ['network'] },
  resources: { file: 'examples/resources/e2e/run.mjs', free: [ports.resources] },
  react: { file: 'examples/react/e2e/e2e.mjs', servers: ['react'] },
  frameworks: { file: 'examples/frameworks/e2e/run.mjs', servers: ['frameworks'] },
  state: { file: 'examples/state/e2e/run.mjs', servers: ['state'] },
  tanstack: { file: 'examples/tanstack/e2e/run.mjs', servers: ['tanstack'] },
  three: { file: 'examples/three/e2e/run.mjs', servers: ['three'] },
  bundlers: {
    file: 'examples/bundlers/e2e.mjs',
    free: [5320, 5321, 5322, 5323, 5324, 5325, 5326, 5327],
    timeout: 30 * MINUTE,
  },
}

const args = process.argv.slice(2)
const flags = args.filter((arg) => arg.startsWith('--'))
const known = /^--(list|build|retries=\d+)$/
const unknown = flags.filter((flag) => !known.test(flag))
const selected = args
  .filter((arg) => !arg.startsWith('--'))
  .map((arg) => {
    const [name, rest] = arg.split(/:(.*)/s)
    return { name, args: rest ? rest.split(',') : [] }
  })
const missing = selected.filter(({ name }) => !suites[name]).map(({ name }) => name)

if (flags.includes('--list') || unknown.length || missing.length) {
  if (unknown.length) console.error(`Unknown option ${unknown.join(', ')}`)
  if (missing.length) console.error(`No suite named ${missing.join(', ')}`)
  console.log('Suites:')
  for (const [name, suite] of Object.entries(suites)) {
    const needs = suite.servers ? `pnpm dev ${suite.servers.join(' ')}` : 'starts its own servers'
    console.log(`  ${name.padEnd(11)} ${suite.file.padEnd(36)} ${needs}`)
  }
  process.exit(unknown.length || missing.length ? 1 : 0)
}

const queue = selected.length ? selected : Object.keys(suites).map((name) => ({ name, args: [] }))
const retries = Number(flags.find((flag) => flag.startsWith('--retries='))?.split('=')[1] ?? 0)
const out = process.env.SHOTS ? resolve(process.env.SHOTS) : mkdtempSync(join(tmpdir(), 'hinano-'))
mkdirSync(out, { recursive: true })

const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
const seconds = (ms) => `${(ms / 1000).toFixed(1)}s`
const started = new Set()

function start(file, fileArgs, env) {
  const child = spawn(process.execPath, [join(root, file), ...fileArgs], {
    cwd: root,
    env,
    detached: !windows,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  started.add(child)
  child.done = new Promise((done) => {
    child.on('error', () => done(1))
    child.on('close', (code) => done(code ?? 1))
  })
  return child
}

function stop(child) {
  started.delete(child)
  if (windows) {
    if (child.exitCode !== null || child.signalCode !== null) return
    spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' })
    return
  }
  try {
    process.kill(-child.pid, 'SIGKILL')
  } catch {}
}

function stopAll() {
  for (const child of started) stop(child)
}

const listening = (port) =>
  new Promise((done) => {
    const socket = connect({ port, host: 'localhost' })
    socket.once('connect', () => (socket.destroy(), done(true)))
    socket.once('error', () => done(false))
  })

async function serves(port) {
  try {
    const response = await fetch(`http://localhost:${port}/hinano.js`, {
      signal: AbortSignal.timeout(10_000),
    })
    return response.ok
  } catch {
    return false
  }
}

function suiteEnv(shots) {
  const env = { ...process.env, CHROME: chromePath(), SHOTS: shots }
  for (const key of ['ORIGIN', 'BASIC', 'FRAMEWORKS', 'PORT', 'HINANO', 'NODE_ENV']) delete env[key]
  return env
}

async function startServers(names) {
  const log = join(out, 'dev-server.log')
  const server = start('scripts/dev.mjs', ['--no-build', ...names], suiteEnv(out))
  const file = createWriteStream(log)
  server.stdout.pipe(file, { end: false })
  server.stderr.pipe(file, { end: false })
  let exited = false
  void server.done.then(() => (exited = true))
  const deadline = Date.now() + 3 * MINUTE
  for (const name of names) {
    while (!(await serves(ports[name]))) {
      if (exited || Date.now() > deadline) {
        await sleep(200)
        console.error(readFileSync(log, 'utf8'))
        throw new Error(`The ${name} dev server did not come up on port ${ports[name]}`)
      }
      await sleep(250)
    }
  }
}

async function runSuite({ name, args: suiteArgs }, attempt) {
  const suite = suites[name]
  const shots = join(out, name)
  mkdirSync(shots, { recursive: true })
  const log = createWriteStream(join(out, `${name}.log`), { flags: attempt ? 'a' : 'w' })
  const child = start(suite.file, suiteArgs, suiteEnv(shots))
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', (chunk) => {
      process.stdout.write(chunk)
      log.write(chunk)
    })
  }
  const limit = suite.timeout ?? 10 * MINUTE
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    stop(child)
  }, limit)
  const code = await child.done
  clearTimeout(timer)
  stop(child)
  if (timedOut) {
    const message = `\n${name} timed out after ${limit / MINUTE} minutes\n`
    process.stdout.write(message)
    log.write(message)
  }
  await new Promise((done) => log.end(done))
  return !timedOut && code === 0
}

async function main() {
  chromePath()
  if (flags.includes('--build')) {
    const build = spawnSync('pnpm build', { cwd: root, shell: true, stdio: 'inherit' })
    if (build.status !== 0) throw new Error('pnpm build failed')
  }

  const servers = [...new Set(queue.flatMap(({ name }) => suites[name].servers ?? []))]
  const needed = [
    ...servers.map((name) => ports[name]),
    ...queue.flatMap(({ name }) => suites[name].free ?? []),
  ]
  const busy = []
  for (const port of new Set(needed)) if (await listening(port)) busy.push(port)
  if (busy.length) {
    throw new Error(`Port ${busy.join(', ')} is in use. Stop the dev servers that are running.`)
  }

  console.log(`chrome  ${chromePath()}`)
  console.log(`output  ${out}`)
  if (servers.length) {
    console.log(`servers ${servers.join(', ')}`)
    await startServers(servers)
  }

  const results = []
  for (const entry of queue) {
    const begun = Date.now()
    let passed = false
    let attempts = 0
    while (!passed && attempts <= retries) {
      console.log(`\n━━ ${entry.name}${attempts ? ` (retry ${attempts})` : ''}`)
      passed = await runSuite(entry, attempts)
      attempts += 1
    }
    results.push({ name: entry.name, passed, attempts, ms: Date.now() - begun })
  }
  return results
}

function report(results) {
  const width = Math.max(5, ...results.map(({ name }) => name.length))
  console.log(`\n${'suite'.padEnd(width)}  result  time`)
  for (const { name, passed, attempts, ms } of results) {
    const note = attempts > 1 ? `  (${attempts} attempts)` : ''
    console.log(
      `${name.padEnd(width)}  ${passed ? 'PASS' : 'FAIL'}    ${seconds(ms).padStart(6)}${note}`,
    )
  }
  const failed = results.filter(({ passed }) => !passed)
  console.log(
    failed.length
      ? `\n${failed.length} of ${results.length} suites failed: ${failed.map(({ name }) => name).join(', ')}`
      : `\n${results.length} of ${results.length} suites passed`,
  )
  console.log(`screenshots and logs: ${out}`)
  if (process.env.GITHUB_STEP_SUMMARY) {
    const rows = results.map(
      ({ name, passed, attempts, ms }) =>
        `| ${name} | ${passed ? 'PASS' : 'FAIL'} | ${attempts} | ${seconds(ms)} |`,
    )
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      `| suite | result | attempts | time |\n| --- | --- | --- | --- |\n${rows.join('\n')}\n`,
    )
  }
  return failed.length ? 1 : 0
}

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(signal, () => {
    stopAll()
    process.exit(130)
  })
}
process.on('exit', stopAll)

let code = 1
try {
  code = report(await main())
} catch (error) {
  console.error(`\n${error.message}`)
} finally {
  stopAll()
}
process.exit(code)
