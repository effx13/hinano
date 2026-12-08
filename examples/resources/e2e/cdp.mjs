import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const ORIGIN = 'http://localhost:5303'
const DEBUG_PORT = 9403
const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const here = dirname(fileURLToPath(import.meta.url))
export const SHOTS = process.env.SHOTS ?? join(tmpdir(), 'hinano-resources-e2e')

export const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

function killTree(child) {
  if (!child || child.exitCode !== null) return
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
  } else {
    child.kill('SIGKILL')
  }
}

async function waitForHttp(url, tries = 100) {
  for (let i = 0; i < tries; i++) {
    try {
      const response = await fetch(url)
      if (response.ok) return response
    } catch {}
    await sleep(200)
  }
  throw new Error(`timed out waiting for ${url}`)
}

/** Starts Vite and headless Chrome at a 390×844 touch viewport and returns page helpers. */
export async function launch() {
  mkdirSync(SHOTS, { recursive: true })
  const vite = spawn(process.execPath, [resolve(here, '../node_modules/vite/bin/vite.js')], {
    cwd: resolve(here, '..'),
    stdio: 'ignore',
  })
  const profile = mkdtempSync(join(tmpdir(), 'hinano-resources-e2e-'))
  const chrome = spawn(CHROME, [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    `--user-data-dir=${profile}`,
    '--no-first-run',
    'about:blank',
  ])
  const close = () => {
    killTree(chrome)
    killTree(vite)
  }

  try {
    await waitForHttp(`${ORIGIN}/hinano.js`)
    const targets = await (await waitForHttp(`http://127.0.0.1:${DEBUG_PORT}/json`)).json()
    const page = targets.find((target) => target.type === 'page')
    const ws = new WebSocket(page.webSocketDebuggerUrl)
    await new Promise((done) => ws.addEventListener('open', done))
    return { ...helpers(ws), close }
  } catch (error) {
    close()
    throw error
  }
}

function helpers(ws) {
  let nextId = 0
  const pending = new Map()
  const failures = []

  ws.addEventListener('message', (event) => {
    const message = JSON.parse(event.data)
    if (message.id && pending.has(message.id)) {
      pending.get(message.id)(message)
      pending.delete(message.id)
    }
  })

  const send = (method, params = {}) =>
    new Promise((done) => {
      const id = ++nextId
      pending.set(id, done)
      ws.send(JSON.stringify({ id, method, params }))
    })

  const evaluate = async (expression) => {
    const response = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    })
    if (response.result?.exceptionDetails) {
      throw new Error(
        `${expression.slice(0, 80)}: ${response.result.exceptionDetails.exception?.description}`,
      )
    }
    return response.result?.result.value
  }

  const root = `document.querySelector('hinano-devtools').shadowRoot`

  const waitFor = async (expression, timeout = 5000) => {
    const end = Date.now() + timeout
    while (Date.now() < end) {
      try {
        const value = await evaluate(expression)
        if (value) return value
      } catch {}
      await sleep(100)
    }
    return false
  }

  const touch = (type, x, y) =>
    send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
    })

  const center = (selector, text, scope = root) =>
    evaluate(`(() => {
      const nodes = [...${scope}.querySelectorAll(${JSON.stringify(selector)})]
      const text = ${JSON.stringify(text ?? null)}
      const node = text === null ? nodes[0] : nodes.find((item) => item.textContent.trim() === text || item.getAttribute('aria-label') === text)
      if (!node) return null
      node.scrollIntoView({ block: 'center', inline: 'nearest' })
      const rect = node.getBoundingClientRect()
      return [rect.x + rect.width / 2, rect.y + rect.height / 2]
    })()`)

  const tap = async (selector, text, scope) => {
    const point = await center(selector, text, scope)
    if (!point) throw new Error(`nothing to tap for ${selector} ${text ?? ''}`)
    await touch('touchStart', point[0], point[1])
    await touch('touchEnd', point[0], point[1])
    await sleep(250)
  }

  const type = async (text) => {
    await send('Input.insertText', { text })
    await sleep(100)
  }

  const key = async (keyName, code = keyName, keyCode = 13) => {
    const base = { key: keyName, code, windowsVirtualKeyCode: keyCode }
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base })
    if (keyName === 'Enter') await send('Input.dispatchKeyEvent', { type: 'char', text: '\r' })
    await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base })
    await sleep(150)
  }

  const selectAll = async () => {
    const modifiers = process.platform === 'darwin' ? 4 : 2
    await send('Input.dispatchKeyEvent', {
      type: 'rawKeyDown',
      key: 'a',
      code: 'KeyA',
      windowsVirtualKeyCode: 65,
      modifiers,
    })
    await send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: 'a',
      code: 'KeyA',
      windowsVirtualKeyCode: 65,
      modifiers,
    })
  }

  const screenshot = async (name) => {
    const shot = await send('Page.captureScreenshot', { format: 'png' })
    const path = join(SHOTS, `${name}.png`)
    writeFileSync(path, Buffer.from(shot.result.data, 'base64'))
    console.log(`  screenshot ${path}`)
    return path
  }

  const check = (name, ok, detail = '') => {
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
    if (!ok) failures.push(name)
  }

  const open = async (path) => {
    await send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    })
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
    await send('Browser.grantPermissions', {
      origin: ORIGIN,
      permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'],
    })
    await send('Runtime.enable')
    await send('Page.enable')
    await send('Page.navigate', { url: `${ORIGIN}${path}` })
    await waitFor(`!!document.querySelector('hinano-devtools')`, 10_000)
  }

  const showPanel = async (name) => {
    await evaluate(`Hinano.get().show()`)
    await sleep(200)
    await tap('.tab', name)
    await sleep(300)
  }

  const tapPage = (selector, label) => tap(selector, label, 'document')

  const texts = (selector) =>
    evaluate(
      `[...${root}.querySelectorAll(${JSON.stringify(selector)})].map((node) => node.textContent.trim())`,
    )

  return {
    send,
    evaluate,
    waitFor,
    tap,
    tapPage,
    texts,
    type,
    key,
    selectAll,
    screenshot,
    check,
    open,
    showPanel,
    root,
    failures,
  }
}
