// node examples/bundlers/e2e.mjs [fixture...] [--dev-only] [--build-only]: real dev servers and builds for every bundler integration, checked in headless Chrome.
/* oxlint-disable no-await-in-loop */
import { spawn } from 'node:child_process'
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { createServer } from 'node:http'
import { connect } from 'node:net'
import { tmpdir } from 'node:os'
import { extname, join, relative } from 'node:path'

const here = import.meta.dirname
const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const MARKER = 'data-hinano-injected'

const fixtures = [
  { name: 'vite', port: 5320, touch: 'main.js', out: ['dist'], static: 'dist' },
  { name: 'vite-ssr', port: 5321, paths: ['/', '/raw'], touch: 'main.js' },
  { name: 'webpack', port: 5322, touch: 'src/index.js', out: ['dist'], static: 'dist' },
  { name: 'rspack', port: 5323, touch: 'src/index.js', out: ['dist'], static: 'dist' },
  { name: 'rsbuild', port: 5324, touch: 'src/index.js', out: ['dist'], static: 'dist' },
  {
    name: 'next',
    port: 5325,
    touch: 'app/ready.jsx',
    out: ['.next', 'public'],
    clean: ['public/__hinano'],
    blockingOnly: true,
    react: true,
  },
  {
    name: 'next-webpack',
    dir: 'next',
    port: 5325,
    script: 'dev:webpack',
    buildScript: 'build:webpack',
    out: ['.next', 'public'],
    clean: ['public/__hinano'],
    touch: 'app/ready.jsx',
    blockingOnly: true,
    react: true,
  },
  { name: 'nuxt', port: 5326, touch: 'app/app.vue', out: ['.output'] },
  { name: 'astro', port: 5327, touch: 'src/pages/index.astro', out: ['dist'], static: 'dist' },
]

const args = process.argv.slice(2)
const wanted = args.filter((arg) => !arg.startsWith('--'))
const runDev = !args.includes('--build-only')
const runBuild = !args.includes('--dev-only')
const selected = fixtures.filter((f) => wanted.length === 0 || wanted.includes(f.name))
if (selected.length === 0) {
  console.error(`No fixture matches ${wanted.join(', ')}`)
  process.exit(1)
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const results = []
const summary = new Map()

function check(fixture, phase, name, ok, detail = '') {
  results.push({ fixture: fixture.name, phase, name, ok })
  const row = summary.get(fixture.name) ?? {}
  row[phase] = (row[phase] ?? true) && ok
  summary.set(fixture.name, row)
  console.log(
    `${ok ? 'PASS' : 'FAIL'} [${fixture.name}] ${phase}: ${name}${detail ? ` (${detail})` : ''}`,
  )
}

function killTree(child) {
  if (!child || child.exitCode !== null) return Promise.resolve()
  return new Promise((resolve) => {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' }).on(
        'exit',
        () => resolve(),
      )
    } else {
      process.kill(-child.pid, 'SIGKILL')
      resolve()
    }
  })
}

const portOpen = (port) =>
  new Promise((resolve) => {
    const socket = connect({ port, host: 'localhost' })
    socket.once('connect', () => (socket.destroy(), resolve(true)))
    socket.once('error', () => resolve(false))
  })

function run(fixture, script, env, { capture = false } = {}) {
  const cwd = join(here, fixture.dir ?? fixture.name)
  const child = spawn(`pnpm run ${script}`, {
    cwd,
    env,
    shell: true,
    detached: process.platform !== 'win32',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  child.output = ''
  const collect = (chunk) => {
    child.output += chunk
    if (capture) child.output = child.output.slice(-20_000)
  }
  child.stdout.on('data', collect)
  child.stderr.on('data', collect)
  return child
}

const envWithout = (extra = {}) => {
  const env = { ...process.env, ...extra }
  if (!('HINANO' in extra)) delete env.HINANO
  delete env.NODE_ENV
  return env
}

async function chrome() {
  const port = 9420
  const profile = mkdtempSync(join(tmpdir(), 'hinano-bundlers-e2e-'))
  const proc = spawn(CHROME, [
    '--headless=new',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    '--no-first-run',
    'about:blank',
  ])
  let targets = []
  for (let i = 0; i < 100; i++) {
    try {
      targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
      if (targets.some((t) => t.type === 'page')) break
    } catch {}
    await sleep(200)
  }
  const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl)
  await new Promise((resolve) => ws.addEventListener('open', resolve))

  let id = 0
  const pending = new Map()
  const waiters = new Set()
  const errors = []
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data)
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg)
      pending.delete(msg.id)
      return
    }
    for (const waiter of waiters) waiter(msg)
    if (msg.method === 'Runtime.exceptionThrown') {
      const details = msg.params.exceptionDetails
      errors.push(`exception: ${details.exception?.description ?? details.text}`)
    } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      errors.push(
        `console.error: ${msg.params.args.map((a) => a.value ?? a.description).join(' ')}`,
      )
    }
  })

  const send = (method, params = {}) =>
    new Promise((resolve) => {
      const mid = ++id
      pending.set(mid, resolve)
      ws.send(JSON.stringify({ id: mid, method, params }))
    })
  const once = (method, timeout) =>
    new Promise((resolve) => {
      const timer = setTimeout(() => (waiters.delete(waiter), resolve(false)), timeout)
      const waiter = (msg) => {
        if (msg.method !== method) return
        clearTimeout(timer)
        waiters.delete(waiter)
        resolve(true)
      }
      waiters.add(waiter)
    })
  const evaluate = async (expression) => {
    const res = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    })
    if (res.result?.exceptionDetails) {
      const details = res.result.exceptionDetails
      return { error: details.exception?.description ?? details.text }
    }
    return { value: res.result?.result?.value }
  }
  const waitUntil = async (expression, timeout = 15_000) => {
    const started = Date.now()
    while (Date.now() - started < timeout) {
      const { value } = await evaluate(expression)
      if (value) return value
      await sleep(200)
    }
    return null
  }

  await send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true,
  })
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
  await send('Runtime.enable')
  await send('Page.enable')

  return {
    errors,
    evaluate,
    waitUntil,
    async goto(url) {
      errors.length = 0
      const loaded = once('Page.loadEventFired', 60_000)
      await send('Page.navigate', { url })
      return loaded
    },
    async reload() {
      const loaded = once('Page.loadEventFired', 60_000)
      await send('Page.reload', { ignoreCache: true })
      return loaded
    },
    async close() {
      ws.close()
      await killTree(proc)
      await sleep(500)
      try {
        rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
      } catch {}
    },
  }
}

const headState = (blockingOnly) => `(() => {
  const data = (s) => !/^(|module|(text|application)\\/(java|ecma)script)$/i.test(s.type)
  const skip = (s) => data(s) || (${blockingOnly} && (s.async || s.defer || s.noModule || s.type === 'module'))
  const first = document.head && [...document.head.querySelectorAll('script')].find((s) => !skip(s))
  return {
    first: first ? first.outerHTML.slice(0, 200) : null,
    firstIsHinano: !!first && first.hasAttribute('${MARKER}'),
    count: document.querySelectorAll('script[${MARKER}]').length,
  }
})()`

const DEEP_TEXT = `(() => {
  const host = document.querySelector('hinano-devtools')
  if (!host || !host.shadowRoot) return ''
  const parts = []
  const walk = (root) => {
    for (const node of root.querySelectorAll('*')) {
      if (node.shadowRoot) walk(node.shadowRoot)
      if (node.tagName === 'IFRAME') {
        try { if (node.contentDocument) walk(node.contentDocument) } catch {}
      }
    }
    parts.push(root.textContent || '')
  }
  walk(host.shadowRoot)
  return parts.join(' ')
})()`

const NON_BLOCKING = /\s(async|defer|nomodule)(=|\s|>)|type="module"/i
const DATA = /\stype="(?!module"|text\/javascript"|application\/javascript")/i

function rawHtmlCheck(html, blockingOnly) {
  const count = (html.match(new RegExp(`<script\\b[^>]*${MARKER}`, 'gi')) ?? []).length
  const head = /<head(?:\s[^>]*)?>([\s\S]*?)<\/head>/i.exec(html)?.[1] ?? ''
  const scripts = head.match(/<script\b[^>]*>/gi) ?? []
  const firstScript =
    scripts.find((tag) => !DATA.test(tag) && (!blockingOnly || !NON_BLOCKING.test(tag))) ?? ''
  return {
    count,
    firstIsHinano: firstScript.includes(MARKER),
    firstScript: firstScript.slice(0, 160),
  }
}

async function pageChecks(fixture, phase, browser, origin) {
  for (const path of fixture.paths ?? ['/']) {
    const url = `${origin}${path}`
    const response = await fetch(url, { headers: { accept: 'text/html' } })
    const raw = rawHtmlCheck(await response.text(), fixture.blockingOnly)
    check(
      fixture,
      phase,
      `${path} server HTML has the hinano script once, first ${fixture.blockingOnly ? 'blocking script' : 'script'} in <head>`,
      raw.count === 1 && raw.firstIsHinano,
      `count=${raw.count} first=${raw.firstScript}`,
    )

    const loaded = await browser.goto(url)
    check(fixture, phase, `${path} loads in Chrome`, loaded)
    const head = (await browser.evaluate(headState(!!fixture.blockingOnly))).value ?? {}
    check(
      fixture,
      phase,
      `${path} DOM has the hinano script once, first ${fixture.blockingOnly ? 'blocking script' : 'script'} in <head>`,
      head.count === 1 && head.firstIsHinano,
      `count=${head.count} first=${head.first}`,
    )

    const init = await browser.evaluate(
      `typeof Hinano === 'object' ? Hinano.init().then((hinano) => (hinano.show('console'), hinano.version)) : Promise.reject(new Error('no window.Hinano'))`,
    )
    check(fixture, phase, `${path} Hinano.init() resolves`, !init.error, init.error ?? init.value)
    if (fixture.react) {
      const renderers = (
        await browser.evaluate('window.__REACT_DEVTOOLS_GLOBAL_HOOK__?.renderers?.size ?? 0')
      ).value
      check(
        fixture,
        phase,
        `${path} hinano ran before React (its hook saw react-dom)`,
        renderers > 0,
        `renderers=${renderers}`,
      )
    }
    const host = await browser.waitUntil(`!!document.querySelector('hinano-devtools')`)
    check(fixture, phase, `${path} <hinano-devtools> is mounted`, !!host)
    const logName = fixture.dir ?? fixture.name
    const logged = await browser.waitUntil(
      `${DEEP_TEXT}.includes('hinano-fixture ${logName} ready')`,
      20_000,
    )
    check(fixture, phase, `${path} console panel shows the app's log`, !!logged)

    await browser.reload()
    await sleep(500)
    const again = (await browser.evaluate(headState(!!fixture.blockingOnly))).value ?? {}
    check(
      fixture,
      phase,
      `${path} still injected once after reload`,
      again.count === 1 && again.firstIsHinano,
      `count=${again.count}`,
    )
    check(
      fixture,
      phase,
      `${path} no page errors`,
      browser.errors.length === 0,
      browser.errors.join(' | ').slice(0, 600),
    )
  }
}

async function waitForServer(origin, child, timeout = 180_000) {
  const started = Date.now()
  while (Date.now() - started < timeout && child.exitCode === null) {
    try {
      const response = await fetch(origin, {
        headers: { accept: 'text/html' },
        signal: AbortSignal.timeout(60_000),
      })
      if ((await response.text()).includes('hinano +')) return true
      await sleep(500)
    } catch {
      await sleep(500)
    }
  }
  return false
}

const MIME = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.map': 'application/json',
}

function serveStatic(dir, port) {
  const server = createServer((request, response) => {
    let path = join(dir, decodeURIComponent(new URL(request.url, 'http://x').pathname))
    if (existsSync(path) && statSync(path).isDirectory()) path = join(path, 'index.html')
    if (!existsSync(path)) {
      response.statusCode = 404
      return response.end('not found')
    }
    response.setHeader('content-type', MIME[extname(path)] ?? 'application/octet-stream')
    response.end(readFileSync(path))
  })
  server.listen(port, 'localhost')
  return {
    exitCode: null,
    output: '',
    close: () => new Promise((resolve) => server.close(resolve)),
  }
}

async function prodBrowserChecks(fixture, browser) {
  const origin = `http://localhost:${fixture.port}`
  const root = join(here, fixture.dir ?? fixture.name)
  const server = fixture.static
    ? serveStatic(join(root, fixture.static), fixture.port)
    : run(
        fixture,
        'start',
        envWithout({ PORT: String(fixture.port), NITRO_PORT: String(fixture.port) }),
        { capture: true },
      )
  try {
    const up = await waitForServer(origin, server, 60_000)
    check(
      fixture,
      'prod-forced',
      'production server starts',
      up,
      up ? '' : server.output.slice(-1500),
    )
    if (up) await pageChecks(fixture, 'prod-forced', browser, origin)
  } finally {
    if (server.close) await server.close()
    else await killTree(server)
    for (let i = 0; i < 40 && (await portOpen(fixture.port)); i++) await sleep(250)
  }
}

async function devPhase(fixture, browser) {
  const phase = 'dev'
  if (await portOpen(fixture.port)) {
    check(fixture, phase, `port ${fixture.port} is free`, false, 'something is already listening')
    return
  }
  const started = Date.now()
  const server = run(fixture, fixture.script ?? 'dev', envWithout(), { capture: true })
  const origin = `http://localhost:${fixture.port}`
  const touched = fixture.touch && join(here, fixture.dir ?? fixture.name, fixture.touch)
  const original = touched && readFileSync(touched, 'utf8')
  try {
    const up = await waitForServer(origin, server)
    check(
      fixture,
      phase,
      'dev server starts',
      up,
      up ? `${Date.now() - started} ms` : server.output.slice(-1500),
    )
    if (!up) return

    await pageChecks(fixture, phase, browser, origin)

    if (touched) {
      writeFileSync(touched, `${original}\n`)
      await sleep(4000)
      await browser.waitUntil(`document.readyState === 'complete'`, 10_000)
      const after = (await browser.evaluate(headState(!!fixture.blockingOnly))).value ?? {}
      const raw = rawHtmlCheck(
        await (
          await fetch(`${origin}${fixture.paths?.[0] ?? '/'}`, { headers: { accept: 'text/html' } })
        ).text(),
        fixture.blockingOnly,
      )
      check(
        fixture,
        phase,
        'still injected once after a source change (HMR / rebuild)',
        after.count === 1 && raw.count === 1 && raw.firstIsHinano,
        `dom=${after.count} server=${raw.count}`,
      )
    }
  } finally {
    if (touched) writeFileSync(touched, original)
    await killTree(server)
    for (let i = 0; i < 40 && (await portOpen(fixture.port)); i++) await sleep(250)
  }
}

const TEXT_FILE = /\.(html|js|mjs|cjs|json)$/
function scan(root, dirs) {
  const found = { markers: [], hinanoFiles: [] }
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) {
        if (entry.name === 'cache' || entry.name === 'node_modules') continue
        walk(path)
        continue
      }
      const rel = relative(root, path).replace(/\\/g, '/')
      if (rel.includes('__hinano/')) found.hinanoFiles.push(rel)
      if (TEXT_FILE.test(entry.name) && statSync(path).size < 5_000_000) {
        if (readFileSync(path, 'utf8').includes(MARKER)) found.markers.push(rel)
      }
    }
  }
  for (const dir of dirs) if (existsSync(join(root, dir))) walk(join(root, dir))
  return found
}

async function build(fixture, env) {
  const child = run(fixture, fixture.buildScript ?? 'build:app', env, { capture: true })
  const started = Date.now()
  const code = await new Promise((resolve) => child.on('exit', resolve))
  return { code, output: child.output, ms: Date.now() - started }
}

async function buildPhase(fixture, browser) {
  const root = join(here, fixture.dir ?? fixture.name)
  const clean = () => {
    for (const dir of [...fixture.out, ...(fixture.clean ?? [])]) {
      if (dir !== 'public') rmSync(join(root, dir), { recursive: true, force: true })
    }
  }

  clean()
  const off = await build(fixture, envWithout())
  check(
    fixture,
    'build',
    'production build succeeds',
    off.code === 0,
    off.code === 0 ? `${off.ms} ms` : off.output.slice(-1500),
  )
  if (off.code === 0) {
    const found = scan(root, fixture.out)
    check(
      fixture,
      'prod-off',
      'no hinano script and no __hinano files by default',
      found.markers.length === 0 && found.hinanoFiles.length === 0,
      [...found.markers, ...found.hinanoFiles].slice(0, 5).join(', '),
    )
  }

  clean()
  const forced = await build(fixture, envWithout({ HINANO: 'true' }))
  check(
    fixture,
    'prod-forced',
    'HINANO=true build succeeds',
    forced.code === 0,
    forced.code === 0 ? `${forced.ms} ms` : forced.output.slice(-1500),
  )
  if (forced.code === 0) {
    const found = scan(root, fixture.out)
    check(
      fixture,
      'prod-forced',
      'HINANO=true build has the hinano script and __hinano/hinano.js',
      found.markers.length > 0 &&
        found.hinanoFiles.some((file) => file.endsWith('__hinano/hinano.js')),
      `markers=${found.markers.slice(0, 3).join(', ')} files=${found.hinanoFiles.length}`,
    )
    if (browser) await prodBrowserChecks(fixture, browser)
  }
  clean()
}

const browser = await chrome()
try {
  for (const fixture of selected) {
    console.log(`\n== ${fixture.name}`)
    if (runDev) await devPhase(fixture, browser)
    if (runBuild && fixture.out) await buildPhase(fixture, browser)
  }
} finally {
  await browser.close()
}

console.log('\nfixture        dev    build  prod-off  prod-forced')
const cell = (value) => (value === undefined ? '-' : value ? 'PASS' : 'FAIL')
for (const fixture of selected) {
  const row = summary.get(fixture.name) ?? {}
  console.log(
    `${fixture.name.padEnd(14)} ${cell(row.dev).padEnd(6)} ${cell(row.build).padEnd(6)} ${cell(row['prod-off']).padEnd(9)} ${cell(row['prod-forced'])}`,
  )
}
const failed = results.filter((r) => !r.ok).length
console.log(`\n${results.length - failed}/${results.length} checks passed`)
process.exit(failed === 0 ? 0 : 1)
