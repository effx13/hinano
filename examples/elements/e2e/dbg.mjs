// Real-browser check of the Elements panel at a phone viewport with touch input.
// Usage: node e2e/elements.mjs <chrome> <origin> <screenshot dir>
import { spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const [, , chromePath, origin = 'http://localhost:5301', shots = '.'] = process.argv
const PORT = 9401
const profile = mkdtempSync(join(tmpdir(), 'noah-elements-'))
const chrome = spawn(chromePath, [
  '--headless=new',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`,
  '--no-first-run',
  'about:blank',
])
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

let targets = []
for (let attempt = 0; attempt < 50; attempt++) {
  try {
    targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()
    if (targets.some((target) => target.type === 'page')) break
  } catch {}
  await sleep(200)
}

const ws = new WebSocket(targets.find((target) => target.type === 'page').webSocketDebuggerUrl)
await new Promise((resolve) => ws.addEventListener('open', resolve))
let nextId = 0
const pending = new Map()
const consoleErrors = []
ws.addEventListener('message', (event) => {
  const message = JSON.parse(event.data)
  if (message.id && pending.has(message.id)) {
    pending.get(message.id)(message)
    pending.delete(message.id)
  }
  if (message.method === 'Runtime.exceptionThrown') {
    consoleErrors.push(message.params.exceptionDetails.exception?.description)
  }
  if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') {
    consoleErrors.push(message.params.entry.text)
  }
})
const send = (method, params = {}) =>
  new Promise((resolve) => {
    const id = ++nextId
    pending.set(id, resolve)
    ws.send(JSON.stringify({ id, method, params }))
  })
const ev = async (expression) => {
  const response = await send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  })
  if (response.result.exceptionDetails) {
    return `ERR ${response.result.exceptionDetails.exception?.description}`
  }
  return response.result.result.value
}

const touch = (type, x, y) =>
  send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
const tap = async (x, y, settle = 350) => {
  await touch('touchStart', x, y)
  await touch('touchEnd', x, y)
  await sleep(settle)
}
const longPress = async (x, y) => {
  await touch('touchStart', x, y)
  await sleep(700)
  await touch('touchEnd', x, y)
  await sleep(350)
}
const shot = async (name) => {
  const { result } = await send('Page.captureScreenshot', { format: 'png' })
  const file = join(shots, `${name}.png`)
  writeFileSync(file, Buffer.from(result.data, 'base64'))
  console.log('screenshot', file)
}

const root = `document.querySelector('noah-devtools').shadowRoot`
// Center of the first element matching a selector, optionally filtered by text.
const center = (selector, text = '', scope = root) =>
  ev(`(() => {
    const all = [...${scope}.querySelectorAll(${JSON.stringify(selector)})]
    const el = all.find((e) => e.textContent.includes(${JSON.stringify(text)}) && e.getClientRects().length)
    if (!el) return null
    const r = el.getBoundingClientRect()
    return [r.left + Math.min(r.width / 2, 60), r.top + r.height / 2]
  })()`)
const tapOn = async (selector, text = '', scope = root) => {
  const point = await center(selector, text, scope)
  if (!point) throw new Error(`nothing to tap: ${selector} ${text}`)
  await tap(point[0], point[1])
}
const selectedRow = () => ev(`${root}.querySelector('.el-row.selected')?.textContent ?? null`)
const crumbs = () => ev(`[...${root}.querySelectorAll('.el-crumb')].map((c) => c.textContent).join(' > ')`)
const results = []
const check = (name, ok, detail = '') => {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}

await send('Emulation.setDeviceMetricsOverride', {
  width: 390,
  height: 844,
  deviceScaleFactor: 2,
  mobile: true,
})
await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
await send('Runtime.enable')
await send('Log.enable')
await send('Page.enable')


await send('Page.navigate', { url: `${origin}/index.html` })
await sleep(1500)
await ev(`Noah.get().show('elements')`)
await sleep(800)
const p = await center('[aria-label="Select an element in the page"]')
console.log('point', p)
console.log('hit', await ev(`(() => { const r = ${root}; const e = r.elementFromPoint(${p[0]}, ${p[1]}); return e && (e.outerHTML.slice(0, 120)) })()`))
await ev(`window.__log = []; ${root}.addEventListener('click', (e) => __log.push('click ' + e.composedPath()[0].tagName), true); window.addEventListener('touchend', (e) => __log.push('touchend'), true); window.addEventListener('click', (e) => __log.push('wclick'), true)`)
await tap(p[0], p[1])
console.log('log', await ev('__log'))
const btn = `${root}.querySelector('[aria-label="Select an element in the page"]')`
console.log('pressed', await ev(`${btn}.getAttribute('aria-pressed')`))
console.log('prog', await ev(`(async () => { ${btn}.click(); const a = ${btn}.getAttribute('aria-pressed'); await new Promise(r => setTimeout(r, 300)); return [a, ${btn}.getAttribute('aria-pressed')] })()`))
console.log('errors', consoleErrors); console.log('cls', await ev(`${btn}.className`)); ws.close(); chrome.kill(); process.exit(0)
