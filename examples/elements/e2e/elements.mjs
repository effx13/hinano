// Real-browser check of the Elements panel at a phone viewport with touch input.
// Usage: start `pnpm dev elements`, then `node examples/elements/e2e/elements.mjs`.
// Env: ORIGIN (default http://localhost:5301), SHOTS (dir).
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startChrome } from '../../../scripts/chrome.mjs'

const origin = process.env.ORIGIN ?? 'http://localhost:5301'
const shots = process.env.SHOTS ?? join(tmpdir(), 'hinano-elements-e2e')
mkdirSync(shots, { recursive: true })
const PORT = 9401
const chrome = startChrome(PORT, 'elements-e2e')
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
  const entry = message.params?.entry
  if (
    message.method === 'Log.entryAdded' &&
    entry.level === 'error' &&
    !entry.url?.endsWith('/favicon.ico')
  ) {
    consoleErrors.push(`${entry.text} ${entry.url ?? ''}`)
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

const root = `document.querySelector('hinano-devtools').shadowRoot`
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
const crumbs = () =>
  ev(`[...${root}.querySelectorAll('.el-crumb')].map((c) => c.textContent).join(' > ')`)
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

// 1. Open the panel on the demo page.
await send('Page.navigate', { url: `${origin}/index.html` })
await sleep(1500)
await ev(`Hinano.get().show('elements')`)
await sleep(800)
const rows = await ev(`${root}.querySelectorAll('.el-row').length`)
check('tree renders', rows > 5, `${rows} rows, selected ${await selectedRow()}`)
check(
  'hinano host hidden from tree',
  !(await ev(`${root}.querySelector('.el-tree').textContent.includes('hinano-devtools')`)),
)
await shot('01-tree')

// 2. Touch picking: tap the toolbar picker, then tap the page button.
await tapOn('[aria-label="Select an element in the page"]')
console.log(
  'picker pressed:',
  await ev(
    `${root}.querySelector('[aria-label="Select an element in the page"]').getAttribute('aria-pressed')`,
  ),
)
const [bx, by] = await center('#target', '', 'document')
await tap(bx, by, 600)
check(
  'pick did not click the page',
  (await ev(`document.getElementById('clicks').textContent`)) === '0',
)
const picked = await selectedRow()
check('picked node selected', /<button id="target"/.test(picked ?? ''), picked)
check('breadcrumbs follow selection', (await crumbs()).endsWith('button#target'), await crumbs())
const overlay = await ev(`(() => {
  const host = document.querySelector('hinano-overlay')
  if (!host) return null
  const boxes = [...host.shadowRoot.children].map((e) => e.getBoundingClientRect())
  return { display: host.style.display, content: [Math.round(boxes[3].width), Math.round(boxes[3].height)], label: host.shadowRoot.lastChild.textContent }
})()`)
check(
  'overlay highlights picked node',
  overlay?.display === 'block' && overlay.content[0] > 100,
  JSON.stringify(overlay),
)
await shot('02-picked')
await tap(bx, by)
check(
  'page clicks work after picking',
  (await ev(`document.getElementById('clicks').textContent`)) === '1',
)
check('$0 points at the selection', (await ev(`$0 && $0.id`)) === 'target')

// 3. Edit an attribute by tapping it on the selected row.
await tapOn('.el-row.selected .el-attr', 'type')
check('attribute editor opens', !!(await ev(`${root}.querySelector('.el-editor input')`)))
await ev(
  `(() => { const input = ${root}.querySelector('.el-editor input'); input.focus(); input.setSelectionRange(input.value.length, input.value.length) })()`,
)
await send('Input.insertText', { text: ' data-e2e="yes"' })
await tapOn('.el-editor button[type=submit]')
await sleep(300)
check(
  'attribute edited in page',
  (await ev(`document.getElementById('target').dataset.e2e`)) === 'yes',
)
check(
  'tree shows edited attribute',
  (await selectedRow())?.includes('data-e2e="yes"'),
  await selectedRow(),
)

// 4. Search reveals and selects a node.
await tapOn('.el-search')
await send('Input.insertText', { text: '#items' })
await sleep(900)
check(
  'search reveals node',
  (await selectedRow())?.startsWith('<ul class="items" id="items">'),
  await selectedRow(),
)
check(
  'search count shown',
  (await ev(`${root}.querySelector('.el-search-count')?.textContent`)) === '1/1',
)

// 5. Live mutations show up in the expanded tree.
const expanded = await ev(`${root}.querySelector('.el-row.selected').getAttribute('aria-expanded')`)
if (expanded !== 'true') await tapOn('.el-row.selected .el-twisty')
await sleep(300)
await ev(
  `(() => { const li = document.createElement('li'); li.textContent = 'live-item'; document.getElementById('items').append(li) })()`,
)
await sleep(400)
check(
  'live insertion appears',
  await ev(
    `[...${root}.querySelectorAll('.el-row')].some((r) => r.textContent.includes('live-item'))`,
  ),
)
await ev(`document.getElementById('items').firstElementChild.textContent = 'renamed'`)
await sleep(400)
check(
  'live text change appears',
  await ev(
    `[...${root}.querySelectorAll('.el-row')].some((r) => r.textContent.includes('renamed'))`,
  ),
)

// 6. Long press opens the action sheet; delete a node.
const before = await ev(`document.querySelectorAll('#items li').length`)
await ev(
  `[...${root}.querySelectorAll('.el-row')].find((r) => r.textContent.includes('live-item')).scrollIntoView({ block: 'center' })`,
)
await sleep(200)
const liRow = await center('.el-row', 'live-item')
console.log('li row at', liRow)
await longPress(liRow[0], liRow[1])
check(
  'long press opens action sheet',
  !!(await ev(`${root}.querySelector('.el-sheet[role=menu]')`)),
)
await shot('03-actions')
await tapOn('.el-sheet-item', 'Delete node')
await sleep(400)
const after = await ev(`document.querySelectorAll('#items li').length`)
check('delete node removes it from page', after === before - 1, `${before} -> ${after}`)
check(
  'deleted row gone',
  !(await ev(
    `[...${root}.querySelectorAll('.el-row')].some((r) => r.textContent.includes('live-item'))`,
  )),
)

// 7. Styles and box model for a selected node.
await tapOn('.el-search')
await ev(`(() => { const i = ${root}.querySelector('.el-search'); i.select() })()`)
await send('Input.insertText', { text: 'h1' })
await sleep(900)
await sleep(400)
const styles = await ev(`${root}.querySelector('.el-styles')?.textContent ?? ''`)
check(
  'matched rules listed',
  styles.includes('#title.big') && styles.includes('font-size'),
  styles.slice(0, 120),
)
await shot('04-styles')
await tapOn('.subtab', 'Layout')
await sleep(400)
check(
  'box model shown',
  /×/.test((await ev(`${root}.querySelector('.el-box-content')?.textContent`)) ?? ''),
)
await shot('05-box')
await tapOn('.subtab', 'Styles')

// 8. Reveal a node logged in the console.
await ev(`Hinano.get().show('console')`)
await sleep(300)
await ev(
  `console.log(document.querySelector('#shadow-host').shadowRoot.getElementById('in-shadow'))`,
)
await sleep(400)
await shot('06-console')
const links = await ev(`${root}.querySelectorAll('.v-node-link').length`)
check('console node value has reveal button', links > 0, `${links}`)
const linkPoint = await ev(
  `(() => { const all = ${root}.querySelectorAll('.v-node-link'); const r = all[all.length - 1].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })()`,
)
await tap(linkPoint[0], linkPoint[1], 800)
check(
  'elements tab active after reveal',
  (await ev(`${root}.querySelector('.tab[aria-selected=true]')?.textContent`)) === 'Elements',
)
check(
  'revealed node inside shadow root',
  /p id="in-shadow"/.test((await selectedRow()) ?? ''),
  await selectedRow(),
)
await shot('07-revealed')

// 9. Strict CSP page: picker and overlay still work.
await send('Page.navigate', { url: `${origin}/csp.html` })
await sleep(1500)
await ev(`Hinano.get().show('elements')`)
await sleep(800)
await tapOn('[aria-label="Select an element in the page"]')
const [cx, cy] = await center('#target', '', 'document')
await tap(cx, cy, 600)
const cspOverlay = await ev(
  `(() => { const h = document.querySelector('hinano-overlay'); const r = h.shadowRoot.children[3].getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), getComputedStyle(h.shadowRoot.children[3]).backgroundColor] })()`,
)
check('CSP page: overlay drawn', cspOverlay?.[0] > 100, JSON.stringify(cspOverlay))
check('CSP page: picked node selected', /<button id="target"/.test((await selectedRow()) ?? ''))
check(
  'CSP page: panel styled',
  (await ev(`getComputedStyle(${root}.querySelector('.el-toolbar')).display`)) === 'flex',
)
await shot('08-csp')

check('no page errors', consoleErrors.length === 0, consoleErrors.join(' | '))
const failed = results.filter((result) => !result.ok)
console.log(`${results.length - failed.length}/${results.length} passed`)
ws.close()
chrome.kill()
process.exit(failed.length ? 1 : 0)
