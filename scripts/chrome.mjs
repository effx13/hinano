// Shared by the e2e suites: finds Chrome on Windows, macOS and Linux and starts it headless.
/* oxlint-disable no-await-in-loop */
// Env: CHROME (binary path, wins over the lookup), CHROME_FLAGS (extra space-separated flags),
// CPU_SLOWDOWN (how many times slower pages run, to find checks that depend on timing).
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'

function candidates() {
  if (process.platform === 'win32') {
    return [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA]
      .filter(Boolean)
      .flatMap((base) => [
        join(base, 'Google/Chrome/Application/chrome.exe'),
        join(base, 'Chromium/Application/chrome.exe'),
      ])
  }
  if (process.platform === 'darwin') {
    return ['/Applications', join(homedir(), 'Applications')].flatMap((base) => [
      join(base, 'Google Chrome.app/Contents/MacOS/Google Chrome'),
      join(base, 'Chromium.app/Contents/MacOS/Chromium'),
    ])
  }
  const dirs = (process.env.PATH ?? '').split(delimiter).filter(Boolean)
  return ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'].flatMap((name) =>
    dirs.map((dir) => join(dir, name)),
  )
}

/** Path of the Chrome binary: `CHROME` when set, otherwise the first install found for this OS. */
export function chromePath() {
  if (process.env.CHROME) return process.env.CHROME
  const found = candidates().find((path) => existsSync(path))
  if (!found) {
    throw new Error('Chrome not found. Install Chrome or set CHROME to the path of its binary.')
  }
  return found
}

/**
 * Headless Linux has no GPU, so WebGL needs the software renderer, and Chrome's sandbox cannot
 * start as root or on CI runners that restrict user namespaces.
 */
function linuxFlags() {
  if (process.platform !== 'linux') return []
  const flags = ['--disable-dev-shm-usage', '--enable-unsafe-swiftshader']
  if (process.getuid?.() === 0 || process.env.CI) flags.push('--no-sandbox')
  return flags
}

// Keeps Chrome from doing work of its own, or slowing the page down, while a suite runs.
const quietFlags = [
  '--no-first-run',
  '--no-default-browser-check',
  '--no-service-autorun',
  '--disable-background-networking',
  '--disable-background-timer-throttling',
  '--disable-backgrounding-occluded-windows',
  '--disable-renderer-backgrounding',
  '--disable-component-update',
  '--disable-default-apps',
  '--disable-sync',
  '--metrics-recording-only',
  '--password-store=basic',
  '--use-mock-keychain',
]

const START_TIMEOUT = 60_000
const ATTEMPTS = 3

const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

function startChrome(name) {
  const path = chromePath()
  const profile = mkdtempSync(join(tmpdir(), `hinano-${name}-`))
  const chrome = spawn(
    path,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      ...quietFlags,
      ...linuxFlags(),
      ...(process.env.CHROME_FLAGS ?? '').split(/\s+/).filter(Boolean),
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  )
  let stderr = ''
  let ended
  chrome.stderr.on('data', (chunk) => (stderr = (stderr + chunk).slice(-4000)))
  chrome.on('error', (error) => (ended = `could not start ${path}: ${error.message}`))
  chrome.on('exit', (code, signal) => (ended ??= `exited early (${code ?? signal})`))
  process.once('exit', () => {
    chrome.kill('SIGKILL')
    try {
      rmSync(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 })
    } catch {}
  })
  return { chrome, profile, stderr: () => stderr, ended: () => ended }
}

async function pageUrl({ profile, ended }) {
  const portFile = join(profile, 'DevToolsActivePort')
  const deadline = Date.now() + START_TIMEOUT
  let seen = 'no debugging port yet'
  while (Date.now() < deadline) {
    if (ended()) throw new Error(`Chrome ${ended()}`)
    try {
      const port = readFileSync(portFile, 'utf8').split('\n')[0]
      const response = await fetch(`http://127.0.0.1:${port}/json`, {
        signal: AbortSignal.timeout(5000),
      })
      const targets = await response.json()
      seen = `targets: ${targets.map(({ type, url }) => `${type} ${url}`).join(', ') || 'none'}`
      const page = targets.find(({ type }) => type === 'page')
      if (page) return page.webSocketDebuggerUrl
    } catch (error) {
      if (error.code !== 'ENOENT') seen = error.message
    }
    await sleep(100)
  }
  throw new Error(`Chrome had no page after ${START_TIMEOUT / 1000}s (${seen})`)
}

async function openSocket(url) {
  const ws = new WebSocket(url)
  await new Promise((done, fail) => {
    ws.addEventListener('open', done, { once: true })
    ws.addEventListener('error', () => fail(new Error(`Could not connect to ${url}`)), {
      once: true,
    })
  })
  return ws
}

/**
 * Starts headless Chrome with a throwaway profile and connects to its page. Chrome picks a free
 * debugging port, and is started again if it does not come up. The browser and its profile are
 * removed when this process exits, however it exits. Losing the connection ends the process,
 * since every pending command would wait forever.
 *
 * @param name - Goes into the name of the profile directory.
 * @returns The CDP socket of the page, and `close()`.
 */
export async function openChrome(name = 'e2e') {
  for (let attempt = 1; ; attempt++) {
    const started = startChrome(name)
    try {
      const ws = await openSocket(await pageUrl(started))
      let closing = false
      ws.addEventListener('close', () => {
        if (closing) return
        console.error(`FAIL Chrome ${started.ended() ?? 'closed the connection'}`)
        console.error(started.stderr())
        process.exit(1)
      })
      const close = () => {
        closing = true
        ws.close()
        started.chrome.kill()
      }
      if (process.env.CPU_SLOWDOWN) {
        const params = { rate: Number(process.env.CPU_SLOWDOWN) }
        ws.send(JSON.stringify({ id: 1e9, method: 'Emulation.setCPUThrottlingRate', params }))
      }
      return { ws, close }
    } catch (error) {
      started.chrome.kill('SIGKILL')
      console.error(`${error.message} (attempt ${attempt} of ${ATTEMPTS})\n${started.stderr()}`)
      if (attempt === ATTEMPTS) process.exit(1)
    }
  }
}

/**
 * Page expression that resolves once the page has drawn what was pending. A fixed delay says nothing
 * on a busy machine; this takes as long as the page does.
 */
export const IDLE = `new Promise((done) => {
  setTimeout(done, 5000)
  requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 50)))
})`

/**
 * Calls `probe` until it returns something truthy.
 *
 * @param probe - May be async. Errors count as "not yet".
 * @param timeout - Milliseconds to keep trying.
 * @returns The last value, falsy when time ran out.
 */
export async function until(probe, timeout = 15_000) {
  const deadline = Date.now() + timeout
  for (;;) {
    let value
    try {
      value = await probe()
    } catch {}
    if (value || Date.now() > deadline) return value
    await sleep(100)
  }
}

/**
 * Wraps a suite's `check(name, ok, detail)` so `ok` and `detail` may be functions: `ok` is retried
 * until it holds, and `detail` is read afterwards.
 */
export function retrying(check) {
  return async (name, ok, detail) => {
    const passed = typeof ok === 'function' ? await until(ok) : ok
    let note = detail
    if (typeof detail === 'function') note = await Promise.resolve(detail()).catch(() => '')
    check(name, !!passed, note ?? '')
  }
}
