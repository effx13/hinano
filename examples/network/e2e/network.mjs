// End-to-end check of the Network panel in headless Chrome at a phone viewport with touch input.
// Usage: start `vite --port 5302` in examples/network, then `node e2e/network.mjs [outDir]`.
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const ORIGIN = process.env.ORIGIN ?? 'http://localhost:5302'
const PORT = 9402
const outDir = resolve(process.argv[2] ?? 'e2e/out')
mkdirSync(outDir, { recursive: true })

const profile = mkdtempSync(join(tmpdir(), 'hinano-network-e2e-'))
const chrome = spawn(CHROME, [
  '--headless=new',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`,
  '--no-first-run',
  'about:blank',
])
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

let targets = []
for (let attempt = 0; attempt < 50; attempt++) {
  try {
    targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()
    if (targets.some((target) => target.type === 'page')) break
  } catch {}
  await sleep(200)
}

const ws = new WebSocket(targets.find((target) => target.type === 'page').webSocketDebuggerUrl)
await new Promise((done) => ws.addEventListener('open', done))
let nextId = 0
const pending = new Map()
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
const ev = async (expression) => {
  const response = await send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  })
  if (response.result.exceptionDetails) {
    throw new Error(
      `${expression}\n${JSON.stringify(response.result.exceptionDetails.exception?.description)}`,
    )
  }
  return response.result.result.value
}

let failures = 0
const check = (label, ok, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? ` — ${detail}` : ''}`)
}

const touch = (type, x, y) =>
  send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
const tapAt = async (x, y) => {
  await touch('touchStart', x, y)
  await touch('touchEnd', x, y)
  await sleep(350)
}
// `find` is an expression that returns an element; the tap goes to its center.
const tap = async (find) => {
  const point = await ev(`(() => {
    const el = ${find}
    if (!el) return null
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    const r = el.getBoundingClientRect()
    return [r.x + r.width / 2, r.y + r.height / 2]
  })()`)
  if (!point) throw new Error(`Nothing to tap: ${find}`)
  await tapAt(point[0], point[1])
}
const shot = async (name) => {
  const result = await send('Page.captureScreenshot', { format: 'png' })
  const file = join(outDir, `${name}.png`)
  writeFileSync(file, Buffer.from(result.result.data, 'base64'))
  console.log(`     screenshot ${file}`)
}

const root = `document.querySelector('hinano-devtools').shadowRoot`
const byText = (selector, text) =>
  `[...${root}.querySelectorAll('${selector}')].find((el) => el.textContent.trim() === ${JSON.stringify(text)})`
const row = (name) =>
  `[...${root}.querySelectorAll('.network .grid tbody tr')].reverse().find((tr) => tr.querySelector('.request-name')?.textContent.endsWith(${JSON.stringify(name)}))`
const pageButton = (action) => `document.querySelector('[data-action="${action}"]')`

await send('Emulation.setDeviceMetricsOverride', {
  width: 390,
  height: 844,
  deviceScaleFactor: 2,
  mobile: true,
})
await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
await send('Page.enable')
await send('Runtime.enable')
await send('Page.addScriptToEvaluateOnNewDocument', {
  source: `window.__copied = []; navigator.clipboard.writeText = async (text) => { window.__copied.push(text) }`,
})
await send('Page.navigate', { url: `${ORIGIN}/` })
await sleep(1500)

// Page-side transparency, before the devtools UI is opened.
check(
  'streamed body read by the page is intact',
  await ev(`(async () => {
    const response = await fetch('/api/json?stream=1')
    const reader = response.body.getReader()
    const chunks = []
    for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(...value) }
    const text = new TextDecoder().decode(new Uint8Array(chunks))
    return text === JSON.stringify({ users: [{ id: 1, name: 'Ada' }, { id: 2, name: 'Linus' }], total: 2 })
  })()`),
)
check(
  'detached fetch call works',
  await ev(`(async () => { const f = fetch; return (await f('/api/json?detached=1')).ok })()`),
)
check(
  'WebSocket and EventSource keep their identity',
  await ev(`(() => {
    const socket = new WebSocket('ws://' + location.host + '/ws-echo')
    const ok = socket instanceof WebSocket && WebSocket.OPEN === 1 && WebSocket.name === 'WebSocket'
    socket.close()
    return ok && EventSource.prototype.constructor === EventSource
  })()`),
)
check(
  'unhandled fetch rejections still reach the page',
  await ev(`new Promise((done) => {
    const listener = () => { removeEventListener('unhandledrejection', listener); done(true) }
    addEventListener('unhandledrejection', listener)
    fetch('http://127.0.0.1:1/unhandled')
    setTimeout(() => done(false), 3000)
  })`),
)
await ev(`Hinano.get().load('tanstack-query').then(() => true, () => false)`)
await sleep(300)
check(
  'XMLHttpRequest prototype is intact',
  await ev(`new XMLHttpRequest() instanceof XMLHttpRequest`),
)

for (const action of [
  'post',
  'xhr',
  'form',
  'html',
  'image',
  'websocket',
  'events',
  'beacon',
  'error',
  'abort',
]) {
  await tap(pageButton(action))
}
await sleep(2500)

const [lx, ly] = await ev(
  `(() => { const r = ${root}.querySelector('.launcher').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`,
)
await tapAt(lx, ly)
await tap(
  byText('.tab', 'Network') +
    ` ?? [...${root}.querySelectorAll('.tab')].find((el) => el.textContent.startsWith('Network'))`,
)
await sleep(300)

const badge = await ev(
  `[...${root}.querySelectorAll('.tab')].find((el) => el.textContent.startsWith('Network'))?.querySelector('.tab-badge')?.textContent`,
)
check('failed request badge on the Network tab', Number(badge) >= 2, `badge=${badge}`)

const names = await ev(
  `[...${root}.querySelectorAll('.network .request-name')].map((el) => el.textContent)`,
)
check(
  'requests from before the UI opened are listed',
  names.some((name) => name.endsWith('json?boot=1')),
  names.join(', '),
)
check(
  'resource timing entries are listed',
  names.some((name) => name.endsWith('image.png?from=markup')),
)
const urls = await ev(
  `[...${root}.querySelectorAll('.network .request-name')].map((el) => el.title)`,
)
check(
  'hinano UI and plugin files are not listed',
  (await ev(
    `['/plugins/tanstack-query.js', '/hinano-ui.js'].every((path) => performance.getEntriesByName(location.origin + path).length > 0)`,
  )) && !urls.some((url) => url.includes('/plugins/') || url.includes('/hinano-ui.js')),
)
check(
  'failed rows are marked',
  await ev(
    `${row('error?boot=1')}?.classList.contains('failed') && ${row('slow?ms=5000')}?.textContent.includes('(canceled)')`,
  ),
)
const rowHeight = await ev(`${row('json?boot=1')}.getBoundingClientRect().height`)
check('rows are touch sized', rowHeight >= 32, `${rowHeight}px`)
await shot('1-list')

await tap(row('json?boot=1'))
check(
  'details open full screen on a phone',
  await ev(`!!${root}.querySelector('.details-full') && !${root}.querySelector('.network .grid')`),
)
await tap(byText('.subtab', 'Preview'))
await sleep(300)
const preview = await ev(`${root}.querySelector('.details-body')?.textContent`)
check(
  'JSON preview renders a tree',
  (await ev(`!!${root}.querySelector('.details-body .tree')`)) && preview.includes('users'),
  preview?.slice(0, 80),
)
await shot('2-json-preview')
await tap(byText('.subtab', 'Headers'))
const headers = await ev(`${root}.querySelector('.details-body').textContent`)
check(
  'headers tab shows response headers',
  headers.includes('x-demo') && headers.includes('200 OK'),
)
await tap(`${root}.querySelector('[aria-label="Close details"]')`)

await tap(row('echo?source=button'))
await tap(byText('.action', 'Copy as cURL'))
const curl = await ev(`window.__copied.at(-1)`)
const expected = [
  `curl '${ORIGIN}/api/echo?source=button'`,
  `-H 'content-type: application/json'`,
  `-H 'x-request-id: demo-1'`,
  `--data-raw '{"query":"query Users { users { id } }","variables":{"first":10}}'`,
].join(' \\\n  ')
check('copy as cURL produces the expected command', curl === expected, curl)
await tap(byText('.action', 'Replay'))
await sleep(500)
await tap(`${root}.querySelector('[aria-label="Close details"]')`)
check(
  'replay issues the request again',
  (await ev(
    `[...${root}.querySelectorAll('.network .request-name')].filter((el) => el.textContent.endsWith('echo?source=button')).length`,
  )) === 2,
)
await tap(row('echo?source=button'))
await tap(byText('.subtab', 'Payload'))
const payload = await ev(`${root}.querySelector('.details-body').textContent`)
check(
  'payload tab shows query and JSON body',
  payload.includes('source') && payload.includes('variables'),
)
await shot('3-payload')
await tap(`${root}.querySelector('[aria-label="Close details"]')`)

await tap(row('ws-echo'))
await tap(
  `[...${root}.querySelectorAll('.subtab')].find((el) => el.textContent.startsWith('Messages'))`,
)
const frames = await ev(
  `[...${root}.querySelectorAll('.frame')].map((el) => el.className + ' ' + el.querySelector('.frame-data')?.textContent)`,
)
check(
  'WebSocket messages are listed in both directions',
  frames.some((text) => text.includes('frame-received') && text.includes('welcome')) &&
    frames.some((text) => text.includes('frame-sent') && text.includes('{"hello":"server"}')) &&
    frames.some((text) => text.includes('echo: {"hello":"server"}')),
  JSON.stringify(frames),
)
await shot('4-websocket')
await tap(`${root}.querySelector('[aria-label="Close details"]')`)

await tap(row('events'))
await tap(
  `[...${root}.querySelectorAll('.subtab')].find((el) => el.textContent.startsWith('Messages'))`,
)
const events = await ev(`${root}.querySelector('.details-body').textContent`)
check(
  'EventSource messages include named events',
  events.includes('tick 1') && events.includes('tock tock 2'),
  events,
)
await tap(`${root}.querySelector('[aria-label="Close details"]')`)

await tap(row('html'))
await tap(byText('.subtab', 'Preview'))
await sleep(300)
check(
  'HTML preview is a sandboxed iframe without scripts',
  await ev(
    `(() => { const f = ${root}.querySelector('iframe.html-preview'); return !!f && f.getAttribute('sandbox') === '' && window.hacked === undefined })()`,
  ),
)
await shot('5-html-preview')
await tap(`${root}.querySelector('[aria-label="Close details"]')`)

await tap(row('image.png'))
await tap(byText('.subtab', 'Preview'))
await sleep(300)
check(
  'image preview renders',
  await ev(`${root}.querySelector('.image-preview img')?.naturalWidth === 1`),
)
await tap(`${root}.querySelector('[aria-label="Close details"]')`)

await tap(byText('.chip', 'WS'))
const wsOnly = await ev(
  `[...${root}.querySelectorAll('.network .request-name')].map((el) => el.textContent)`,
)
check(
  'type chips filter the list',
  wsOnly.length >= 1 &&
    wsOnly.some((name) => name.startsWith('ws-echo')) &&
    !wsOnly.some((name) => /json|echo\?/.test(name)),
  JSON.stringify(wsOnly),
)
await tap(byText('.chip', 'All'))

const before = await ev(`${root}.querySelectorAll('.network .grid tbody tr').length`)
await tap(`${root}.querySelector('[aria-label="Stop recording"]')`)
await ev(`fetch('/api/json?while=paused')`)
await sleep(300)
check('paused recording ignores new requests', !(await ev(`!!${row('json?while=paused')}`)))
await tap(`${root}.querySelector('[aria-label="Record network log"]')`)

await send('Emulation.setDeviceMetricsOverride', {
  width: 1100,
  height: 800,
  deviceScaleFactor: 1,
  mobile: false,
})
await sleep(400)
await ev(
  `[...${root}.querySelectorAll('.network .grid tbody tr')].find((tr) => tr.textContent.includes('json?boot=1')).click()`,
)
await sleep(300)
await shot('6-desktop-split')
check(
  'wide screens show list and details side by side',
  await ev(
    `!!${root}.querySelector('.split .details') && !!${root}.querySelector('.network .grid')`,
  ),
)
await send('Emulation.setDeviceMetricsOverride', {
  width: 390,
  height: 844,
  deviceScaleFactor: 2,
  mobile: true,
})
await sleep(300)
await tap(`${root}.querySelector('[aria-label="Close details"]')`)

await tap(
  `[...${root}.querySelectorAll('.tab')].find((el) => el.textContent.startsWith('Settings'))`,
)
await sleep(300)
check(
  'preserve log is offered in Settings',
  (await ev(`${root}.querySelector('.settings')?.textContent ?? ''`)).includes('Preserve log'),
)
const networkTab = `[...${root}.querySelectorAll('.tab')].find((el) => el.textContent.startsWith('Network'))`
const settingsTab = `[...${root}.querySelectorAll('.tab')].find((el) => el.textContent.startsWith('Settings'))`
const preserve = `[...${root}.querySelectorAll('.settings label')].find((el) => el.textContent.includes('Preserve log')).querySelector('input')`
const rowCount = `${root}.querySelectorAll('.network .grid tbody tr').length`
await tap(preserve)
await tap(networkTab)
const kept = await ev(rowCount)
await ev(`history.pushState({}, '', '?route=1')`)
await sleep(300)
check('preserve log keeps requests across in-page navigation', (await ev(rowCount)) === kept)
await tap(settingsTab)
await tap(preserve)
await tap(networkTab)

await ev(`history.pushState({}, '', '?route=2')`)
await sleep(300)
const after = await ev(`${root}.querySelectorAll('.network .grid tbody tr').length`)
check(
  'in-page navigation clears the log when preserve log is off',
  after < before,
  `${before} -> ${after}`,
)
await shot('7-after-navigation')

ws.close()
chrome.kill()
console.log(failures ? `${failures} check(s) failed` : 'all checks passed')
process.exit(failures ? 1 : 0)
