// End-to-end check of the Network panel in headless Chrome at a phone viewport with touch input.
// Usage: start `pnpm dev network`, then `node examples/network/e2e/network.mjs [outDir]`.
// Env: ORIGIN (default http://localhost:5302), SHOTS (dir, when no outDir is given).
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { IDLE, openChrome, retrying, until } from '../../../scripts/chrome.mjs'

const ORIGIN = process.env.ORIGIN ?? 'http://localhost:5302'
const outDir = resolve(process.argv[2] ?? process.env.SHOTS ?? join(tmpdir(), 'hinano-network-e2e'))
mkdirSync(outDir, { recursive: true })

const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

const { ws, close } = await openChrome('network-e2e')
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
const check = retrying((label, ok, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? ` — ${detail}` : ''}`)
})

// Sleeps, then waits for the page to catch up.
const settle = async (ms) => {
  await sleep(ms)
  await ev(IDLE).catch(() => undefined)
}

const touch = (type, x, y) =>
  send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
const tapAt = async (x, y) => {
  await touch('touchStart', x, y)
  await touch('touchEnd', x, y)
  await settle(350)
}
// `find` is an expression that returns an element; the tap goes to its center.
const tap = async (find) => {
  const point = await until(() =>
    ev(`(() => {
    const el = ${find}
    if (!el) return null
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    const r = el.getBoundingClientRect()
    return [r.x + r.width / 2, r.y + r.height / 2]
  })()`),
  )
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
  source: `window.__copied = []; const url = URL.createObjectURL; URL.createObjectURL = (blob) => { window.__har = blob; return url(blob) }; navigator.clipboard.writeText = async (text) => { window.__copied.push(text) }`,
})
await send('Page.navigate', { url: `${ORIGIN}/` })
await until(() => ev(`document.readyState === 'complete' && !!Hinano.get()`))
await settle(1500)

// Page-side transparency, before the devtools UI is opened.
await check(
  'streamed body read by the page is intact',
  async () =>
    await ev(`(async () => {
    const response = await fetch('/api/json?stream=1')
    const reader = response.body.getReader()
    const chunks = []
    for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(...value) }
    const text = new TextDecoder().decode(new Uint8Array(chunks))
    return text === JSON.stringify({ users: [{ id: 1, name: 'Ada' }, { id: 2, name: 'Linus' }], total: 2 })
  })()`),
)
await check(
  'detached fetch call works',
  async () =>
    await ev(`(async () => { const f = fetch; return (await f('/api/json?detached=1')).ok })()`),
)
await check(
  'WebSocket and EventSource keep their identity',
  async () =>
    await ev(`(() => {
    const socket = new WebSocket('ws://' + location.host + '/ws-echo')
    const ok = socket instanceof WebSocket && WebSocket.OPEN === 1 && WebSocket.name === 'WebSocket'
    socket.close()
    return ok && EventSource.prototype.constructor === EventSource
  })()`),
)
await check(
  'unhandled fetch rejections still reach the page',
  async () =>
    await ev(`new Promise((done) => {
    const listener = () => { removeEventListener('unhandledrejection', listener); done(true) }
    addEventListener('unhandledrejection', listener)
    fetch('http://127.0.0.1:1/unhandled')
    setTimeout(() => done(false), 3000)
  })`),
)
await ev(`Hinano.get().load('tanstack-query').then(() => true, () => false)`)
await settle(300)
await check(
  'XMLHttpRequest prototype is intact',
  async () => await ev(`new XMLHttpRequest() instanceof XMLHttpRequest`),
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
await settle(2500)

const [lx, ly] = await ev(
  `(() => { const r = ${root}.querySelector('.launcher').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`,
)
await tapAt(lx, ly)
await tap(
  byText('.tab', 'Network') +
    ` ?? [...${root}.querySelectorAll('.tab')].find((el) => el.textContent.startsWith('Network'))`,
)
await settle(300)

const badge = () =>
  ev(
    `[...${root}.querySelectorAll('.tab')].find((el) => el.textContent.startsWith('Network'))?.querySelector('.tab-badge')?.textContent`,
  )
await check(
  'failed request badge on the Network tab',
  async () => Number(await badge()) >= 2,
  async () => `badge=${await badge()}`,
)

let names = []
const readNames = () =>
  ev(`[...${root}.querySelectorAll('.network .request-name')].map((el) => el.textContent)`)
await check(
  'requests from before the UI opened are listed',
  async () => (names = await readNames()).some((name) => name.endsWith('json?boot=1')),
  () => names.join(', '),
)
await check('resource timing entries are listed', async () =>
  (await readNames()).some((name) => name.endsWith('image.png?from=markup')),
)
const urls = await ev(
  `[...${root}.querySelectorAll('.network .request-name')].map((el) => el.title)`,
)
await check(
  'hinano UI and plugin files are not listed',
  async () =>
    (await ev(
      `['/plugins/tanstack-query.js', '/hinano-ui.js'].every((path) => performance.getEntriesByName(location.origin + path).length > 0)`,
    )) && !urls.some((url) => url.includes('/plugins/') || url.includes('/hinano-ui.js')),
)
await check(
  'failed rows are marked',
  async () =>
    await ev(
      `${row('error?boot=1')}?.classList.contains('failed') && ${row('slow?ms=5000')}?.textContent.includes('(canceled)')`,
    ),
)
const rowHeight = await ev(`${row('json?boot=1')}.getBoundingClientRect().height`)
await check('rows are touch sized', rowHeight >= 30, `${rowHeight}px`)
await shot('1-list')

await tap(row('json?boot=1'))
await check(
  'details open full screen on a phone',
  async () =>
    await ev(
      `!!${root}.querySelector('.details-full') && !${root}.querySelector('.network .grid')`,
    ),
)
await tap(byText('.subtab', 'Preview'))
await settle(300)
let preview = ''
await check(
  'JSON preview renders a tree',
  async () =>
    (await ev(`!!${root}.querySelector('.details-body .tree')`)) &&
    (preview = await ev(`${root}.querySelector('.details-body')?.textContent`)).includes('users'),
  () => preview.slice(0, 80),
)
await shot('2-json-preview')
await tap(byText('.subtab', 'Headers'))
let headers = ''
await check(
  'headers tab shows response headers',
  async () =>
    (headers = await ev(`${root}.querySelector('.details-body').textContent`)).includes('x-demo') &&
    headers.includes('200 OK'),
)
await tap(`${root}.querySelector('[aria-label="Close details"]')`)

await tap(row('echo?source=button'))
await tap(byText('.action', 'Copy as cURL'))
let curl
const expected = [
  `curl '${ORIGIN}/api/echo?source=button'`,
  `-H 'content-type: application/json'`,
  `-H 'x-request-id: demo-1'`,
  `--data-raw '{"query":"query Users { users { id } }","variables":{"first":10}}'`,
].join(' \\\n  ')
await check(
  'copy as cURL produces the expected command',
  async () => (curl = await ev(`window.__copied.at(-1)`)) === expected,
  () => curl,
)
await tap(byText('.action', 'Replay'))
await settle(500)
await tap(`${root}.querySelector('[aria-label="Close details"]')`)
await check(
  'replay issues the request again',
  async () =>
    (await ev(
      `[...${root}.querySelectorAll('.network .request-name')].filter((el) => el.textContent.endsWith('echo?source=button')).length`,
    )) === 2,
)
await tap(row('echo?source=button'))
await tap(byText('.subtab', 'Payload'))
let payload = ''
await check(
  'payload tab shows query and JSON body',
  async () =>
    (payload = await ev(`${root}.querySelector('.details-body').textContent`)).includes('source') &&
    payload.includes('variables'),
)
await shot('3-payload')
await tap(`${root}.querySelector('[aria-label="Close details"]')`)

await tap(row('ws-echo'))
await tap(
  `[...${root}.querySelectorAll('.subtab')].find((el) => el.textContent.startsWith('Messages'))`,
)
let frames = []
const readFrames = () =>
  ev(
    `[...${root}.querySelectorAll('.frame')].map((el) => el.className + ' ' + el.querySelector('.frame-data')?.textContent)`,
  )
await check(
  'WebSocket messages are listed in both directions',
  async () =>
    (frames = await readFrames()).some(
      (text) => text.includes('frame-received') && text.includes('welcome'),
    ) &&
    frames.some((text) => text.includes('frame-sent') && text.includes('{"hello":"server"}')) &&
    frames.some((text) => text.includes('echo: {"hello":"server"}')),
  () => JSON.stringify(frames),
)
await shot('4-websocket')
await tap(`${root}.querySelector('[aria-label="Close details"]')`)

await tap(row('events'))
await tap(
  `[...${root}.querySelectorAll('.subtab')].find((el) => el.textContent.startsWith('Messages'))`,
)
let events = ''
await check(
  'EventSource messages include named events',
  async () =>
    (events = await ev(`${root}.querySelector('.details-body').textContent`)).includes('tick 1') &&
    events.includes('tock tock 2'),
  () => events,
)
await tap(`${root}.querySelector('[aria-label="Close details"]')`)

await tap(row('html'))
await tap(byText('.subtab', 'Preview'))
await settle(300)
await check(
  'HTML preview is a sandboxed iframe without scripts',
  async () =>
    await ev(
      `(() => { const f = ${root}.querySelector('iframe.html-preview'); return !!f && f.getAttribute('sandbox') === '' && window.hacked === undefined })()`,
    ),
)
await shot('5-html-preview')
await tap(`${root}.querySelector('[aria-label="Close details"]')`)

await tap(row('image.png'))
await tap(byText('.subtab', 'Preview'))
await settle(300)
await check(
  'image preview renders',
  async () => await ev(`${root}.querySelector('.image-preview img')?.naturalWidth === 1`),
)
await tap(`${root}.querySelector('[aria-label="Close details"]')`)

await tap(byText('.chip', 'WS'))
let wsOnly = []
const readWsOnly = () =>
  ev(`[...${root}.querySelectorAll('.network .request-name')].map((el) => el.textContent)`)
await check(
  'type chips filter the list',
  async () =>
    (wsOnly = await readWsOnly()).length >= 1 &&
    wsOnly.some((name) => name.startsWith('ws-echo')) &&
    !wsOnly.some((name) => /json|echo\?/.test(name)),
  () => JSON.stringify(wsOnly),
)
await tap(byText('.chip', 'All'))

const filterBy = (text) =>
  ev(`(() => {
    const input = ${root}.querySelector('[aria-label="Filter requests"]')
    input.value = ${JSON.stringify(text)}
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })()`)
let filtered = []
await filterBy('method:POST echo -/source/')
await check(
  'the filter takes several terms, properties and regular expressions',
  async () => {
    filtered = await readNames()
    return filtered.length > 0 && filtered.every((name) => name.endsWith('POSTecho'))
  },
  () => JSON.stringify(filtered),
)
await filterBy('')
await settle(300)

let har
await tap(`${root}.querySelector('[aria-label^="Export HAR"]')`)
await check(
  'exports the requests as HAR with the bodies that were captured',
  async () => {
    har = JSON.parse((await ev(`window.__har?.text()`)) ?? '{}')
    const entries = har.log?.entries ?? []
    const echo = entries.find(({ request }) => request.url.endsWith('/api/echo?source=button'))
    return (
      entries.length === (await readNames()).length &&
      echo?.request.postData.text.includes('query Users') &&
      echo.response.content.text.includes('"method":"POST"') &&
      echo.timings.wait > 0
    )
  },
  () => `${har?.log?.entries.length} entries`,
)

const before = await ev(`${root}.querySelectorAll('.network .grid tbody tr').length`)
await tap(`${root}.querySelector('[aria-label="Stop recording"]')`)
await ev(`fetch('/api/json?while=paused')`)
await settle(300)
await check(
  'paused recording ignores new requests',
  async () => !(await ev(`!!${row('json?while=paused')}`)),
)
await tap(`${root}.querySelector('[aria-label="Record network log"]')`)

await send('Emulation.setDeviceMetricsOverride', {
  width: 1100,
  height: 800,
  deviceScaleFactor: 1,
  mobile: false,
})
await settle(400)
await ev(
  `[...${root}.querySelectorAll('.network .grid tbody tr')].find((tr) => tr.textContent.includes('json?boot=1')).click()`,
)
await settle(300)
await shot('6-desktop-split')
await check(
  'wide screens show list and details side by side',
  async () =>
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
await settle(300)
await tap(`${root}.querySelector('[aria-label="Close details"]')`)

await tap(
  `[...${root}.querySelectorAll('.tab')].find((el) => el.textContent.startsWith('Settings'))`,
)
await settle(300)
await check('preserve log is offered in Settings', async () =>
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
await settle(300)
await check(
  'preserve log keeps requests across in-page navigation',
  async () => (await ev(rowCount)) === kept,
)
await tap(settingsTab)
await tap(preserve)
await tap(networkTab)

await ev(`history.pushState({}, '', '?route=2')`)
await settle(300)
let after
await check(
  'in-page navigation clears the log when preserve log is off',
  async () => (after = await ev(rowCount)) < before,
  () => `${before} -> ${after}`,
)
await shot('7-after-navigation')

close()
console.log(failures ? `${failures} check(s) failed` : 'all checks passed')
process.exit(failures ? 1 : 0)
