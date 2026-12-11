// Real-browser check of the Elements panel at a phone viewport with touch input.
// Usage: start `pnpm dev elements`, then `node examples/elements/e2e/elements.mjs`.
// Env: ORIGIN (default http://localhost:5301), SHOTS (dir).
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { IDLE, openChrome, retrying, until } from '../../../scripts/chrome.mjs'

const origin = process.env.ORIGIN ?? 'http://localhost:5301'
const shots = process.env.SHOTS ?? join(tmpdir(), 'hinano-elements-e2e')
mkdirSync(shots, { recursive: true })
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const { ws, close } = await openChrome('elements-e2e')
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

// Sleeps, then waits for the page to catch up.
const settle = async (ms) => {
  await sleep(ms)
  await ev(IDLE)
}

const touch = (type, x, y) =>
  send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
const tap = async (x, y, wait = 350) => {
  await touch('touchStart', x, y)
  await touch('touchEnd', x, y)
  await settle(wait)
}
const longPress = async (x, y) => {
  await touch('touchStart', x, y)
  await sleep(700)
  await touch('touchEnd', x, y)
  await settle(350)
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
  const point = await until(() => center(selector, text, scope))
  if (!point) throw new Error(`nothing to tap: ${selector} ${text}`)
  await tap(point[0], point[1])
}
const selectedRow = () => ev(`${root}.querySelector('.el-row.selected')?.textContent ?? null`)
const crumbs = () =>
  ev(`[...${root}.querySelectorAll('.el-crumb')].map((c) => c.textContent).join(' > ')`)
const results = []
const check = retrying((name, ok, detail = '') => {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
})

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

const showElements = async () => {
  await settle(500)
  await until(async () => (await ev(`!!Hinano.get()`)) === true)
  await ev(`Hinano.get().show('elements')`)
  await until(async () => (await ev(`${root}.querySelectorAll('.el-row').length`)) > 5)
  await settle(300)
}

// 1. Open the panel on the demo page.
await send('Page.navigate', { url: `${origin}/index.html` })
await showElements()
let rows
await check(
  'tree renders',
  async () => (rows = await ev(`${root}.querySelectorAll('.el-row').length`)) > 5,
  async () => `${rows} rows, selected ${await selectedRow()}`,
)
await check(
  'hinano host hidden from tree',
  async () =>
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
await check(
  'pick did not click the page',
  async () => (await ev(`document.getElementById('clicks').textContent`)) === '0',
)
await check(
  'picked node selected',
  async () => /<button id="target"/.test((await selectedRow()) ?? ''),
  async () => await selectedRow(),
)
await check(
  'breadcrumbs follow selection',
  async () => (await crumbs()).endsWith('button#target'),
  async () => await crumbs(),
)
const readOverlay = () =>
  ev(`(() => {
  const host = document.querySelector('hinano-overlay')
  if (!host) return null
  const boxes = [...host.shadowRoot.children].map((e) => e.getBoundingClientRect())
  return { display: host.style.display, content: [Math.round(boxes[3].width), Math.round(boxes[3].height)], label: host.shadowRoot.lastChild.textContent }
})()`)
await check(
  'overlay highlights picked node',
  async () => {
    const overlay = await readOverlay()
    return overlay?.display === 'block' && overlay.content[0] > 100
  },
  async () => JSON.stringify(await readOverlay()),
)
await shot('02-picked')
await tap(bx, by)
await check(
  'page clicks work after picking',
  async () => (await ev(`document.getElementById('clicks').textContent`)) === '1',
)
await check('$0 points at the selection', async () => (await ev(`$0 && $0.id`)) === 'target')

// 3. Edit an attribute by tapping it on the selected row.
await tapOn('.el-row.selected .el-attr', 'type')
await check(
  'attribute editor opens',
  async () => !!(await ev(`${root}.querySelector('.el-editor textarea')`)),
)
await ev(
  `(() => { const input = ${root}.querySelector('.el-editor textarea'); input.focus(); input.setSelectionRange(input.value.length, input.value.length) })()`,
)
await send('Input.insertText', { text: ' data-e2e="yes"' })
await tapOn('.el-editor button[type=submit]')
await settle(300)
await check(
  'attribute edited in page',
  async () => (await ev(`document.getElementById('target').dataset.e2e`)) === 'yes',
)
await check(
  'tree shows edited attribute',
  async () => (await selectedRow())?.includes('data-e2e="yes"'),
  async () => await selectedRow(),
)

// 4. Search reveals and selects a node.
await tapOn('.el-search')
await send('Input.insertText', { text: '#items' })
await settle(900)
await check(
  'search reveals node',
  async () => (await selectedRow())?.startsWith('<ul class="items" id="items">'),
  async () => await selectedRow(),
)
await check(
  'search count shown',
  async () => (await ev(`${root}.querySelector('.el-search-count')?.textContent`)) === '1/1',
)

// 5. Live mutations show up in the expanded tree.
const expanded = await ev(`${root}.querySelector('.el-row.selected').getAttribute('aria-expanded')`)
if (expanded !== 'true') await tapOn('.el-row.selected .el-twisty')
await settle(300)
await ev(
  `(() => { const li = document.createElement('li'); li.textContent = 'live-item'; document.getElementById('items').append(li) })()`,
)
await settle(400)
await check(
  'live insertion appears',
  async () =>
    await ev(
      `[...${root}.querySelectorAll('.el-row')].some((r) => r.textContent.includes('live-item'))`,
    ),
)
await ev(`document.getElementById('items').firstElementChild.textContent = 'renamed'`)
await settle(400)
await check(
  'live text change appears',
  async () =>
    await ev(
      `[...${root}.querySelectorAll('.el-row')].some((r) => r.textContent.includes('renamed'))`,
    ),
)

// 6. Long press opens the action sheet; delete a node.
const before = await ev(`document.querySelectorAll('#items li').length`)
await ev(
  `[...${root}.querySelectorAll('.el-row')].find((r) => r.textContent.includes('live-item')).scrollIntoView({ block: 'center' })`,
)
await settle(200)
const liRow = await center('.el-row', 'live-item')
console.log('li row at', liRow)
await longPress(liRow[0], liRow[1])
await check(
  'long press opens action sheet',
  async () => !!(await ev(`${root}.querySelector('.el-sheet[role=menu]')`)),
)
await shot('03-actions')
await tapOn('.el-sheet-item', 'Delete node')
await settle(400)
const items = () => ev(`document.querySelectorAll('#items li').length`)
await check(
  'delete node removes it from page',
  async () => (await items()) === before - 1,
  async () => `${before} -> ${await items()}`,
)
await check(
  'deleted row gone',
  async () =>
    !(await ev(
      `[...${root}.querySelectorAll('.el-row')].some((r) => r.textContent.includes('live-item'))`,
    )),
)

// 7. Styles and box model for a selected node.
await tapOn('.el-search')
await ev(`(() => { const i = ${root}.querySelector('.el-search'); i.select() })()`)
await send('Input.insertText', { text: 'h1' })
await settle(900)
await settle(400)
let styles = ''
const readStyles = () => ev(`${root}.querySelector('.el-styles')?.textContent ?? ''`)
await check(
  'matched rules listed',
  async () => (styles = await readStyles()).includes('#title.big') && styles.includes('font-size'),
  () => styles.slice(0, 120),
)
await shot('04-styles')
await tapOn('.subtab', 'Layout')
await settle(400)
await check('box model shown', async () =>
  /×/.test((await ev(`${root}.querySelector('.el-box-content')?.textContent`)) ?? ''),
)
await shot('05-box')
await tapOn('.subtab', 'Styles')

// 8. Reveal a node logged in the console.
await ev(`Hinano.get().show('console')`)
await settle(300)
await ev(
  `console.log(document.querySelector('#shadow-host').shadowRoot.getElementById('in-shadow'))`,
)
await settle(400)
await shot('06-console')
await check(
  'console node value has reveal button',
  async () => (await ev(`${root}.querySelectorAll('.v-node-link').length`)) > 0,
)
const linkPoint = await ev(
  `(() => { const all = ${root}.querySelectorAll('.v-node-link'); const r = all[all.length - 1].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })()`,
)
await tap(linkPoint[0], linkPoint[1], 800)
await check(
  'elements tab active after reveal',
  async () =>
    (await ev(`${root}.querySelector('.tab[aria-selected=true]')?.textContent`)) === 'Elements',
)
await check(
  'revealed node inside shadow root',
  async () => /p id="in-shadow"/.test((await selectedRow()) ?? ''),
  async () => await selectedRow(),
)
await shot('07-revealed')

// 9. Cascade, and editing the declarations of rules.
await send('Page.navigate', { url: `${origin}/styles.html` })
await showElements()
await tapOn('.el-row', 'id="box"')
const blocks = () =>
  ev(`[...${root}.querySelectorAll('.el-rule')].map((rule) => ({
    text: rule.textContent,
    lost: [...rule.querySelectorAll('.overridden')].map((e) => e.textContent),
  }))`)
const boxStyle = (name) => ev(`getComputedStyle(document.getElementById('box')).${name}`)
let list = []
const lostIn = (text) => list[ruleAt(text)].lost.join()
const ruleAt = (text) => list.findIndex((block) => block.text.includes(text))
await check('rules follow layers and specificity', async () => {
  list = await blocks()
  const order = [':is(div', 'max-width', 'rgb(0, 128, 0)', '@layer theme', '@layer base']
  const found = order.map(ruleAt)
  return found.every((index, i) => index > (found[i - 1] ?? -1))
})
await check(
  'overridden declarations are struck through',
  () => {
    return (
      lostIn('rgb(0, 128, 0)') === 'letter-spacing: 2px !important;' &&
      lostIn('@layer theme') === 'color: rgb(1, 1, 1);' &&
      lostIn('@layer base') === 'color: rgb(2, 2, 2);'
    )
  },
  () => JSON.stringify(list.map((block) => block.lost)),
)
await check('nested rules are listed', () => ruleAt('&.on') >= 0 && ruleAt('opacity: 0.9') >= 0)
await check(
  'pseudo-elements and inherited styles have their own sections',
  async () =>
    (await ev(`[...${root}.querySelectorAll('.el-heading')].map((e) => e.textContent).join()`)) ===
    'Pseudo ::before element,Inherited from body,Inherited from html',
)
await shot('08-rules')

const bring = async (selector, text) => {
  await ev(
    `[...${root}.querySelectorAll('${selector}')].find((e) => e.textContent.includes('${text}'))?.scrollIntoView({ block: 'center' })`,
  )
  await settle(100)
}
const enter = async () => {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter' })
  await settle(400)
}
await bring('.el-prop', 'rgb(0, 128, 0)')
await tapOn('.el-prop', 'rgb(0, 128, 0)')
await send('Input.insertText', { text: 'rgb(200, 0, 0)' })
await enter()
await check(
  'a declaration of a rule can be edited',
  async () => (await boxStyle('color')) === 'rgb(200, 0, 0)',
)
await check(
  'the rest of the rule is kept',
  async () =>
    (await boxStyle('borderTopWidth')) === '2px' && (await boxStyle('borderBottomWidth')) === '0px',
)
const toggleWidth = async () => {
  await bring('.el-decl', 'width: 120px')
  await ev(
    `[...${root}.querySelectorAll('.el-decl')].find((e) => e.textContent.includes('width: 120px')).querySelector('.el-toggle').id = 'toggle'`,
  )
  await tapOn('#toggle')
  await settle(200)
}
await toggleWidth()
await check(
  'a declaration in an adopted stylesheet can be switched off',
  async () =>
    (await boxStyle('width')) !== '120px' &&
    (await blocks()).some((block) => block.lost.includes('width: 120px;')),
)
await toggleWidth()
await check('and on again', async () => (await boxStyle('width')) === '120px')
await ev(`${root}.querySelector('.el-details-body').scrollTop = 0`)
await tapOn('.el-add')
await send('Input.insertText', { text: 'padding-left: 33px; colr: nope' })
await enter()
await check(
  'properties can be added to element.style',
  async () => (await boxStyle('paddingLeft')) === '33px',
)
await check('an invalid property is marked', async () =>
  (await blocks())[0].lost.some((text) => text.includes('colr') && text.includes('Invalid')),
)
await shot('09-edited')

// 10. Strict CSP page: picker and overlay still work.
await send('Page.navigate', { url: `${origin}/csp.html` })
await showElements()
await tapOn('[aria-label="Select an element in the page"]')
const [cx, cy] = await center('#target', '', 'document')
await tap(cx, cy, 600)
const cspOverlay = () =>
  ev(
    `(() => { const h = document.querySelector('hinano-overlay'); const r = h.shadowRoot.children[3].getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), getComputedStyle(h.shadowRoot.children[3]).backgroundColor] })()`,
  )
await check(
  'CSP page: overlay drawn',
  async () => (await cspOverlay())?.[0] > 100,
  async () => JSON.stringify(await cspOverlay()),
)
await check('CSP page: picked node selected', async () =>
  /<button id="target"/.test((await selectedRow()) ?? ''),
)
await check(
  'CSP page: panel styled',
  async () =>
    (await ev(`getComputedStyle(${root}.querySelector('.el-toolbar')).display`)) === 'flex',
)
await shot('10-csp')

await check('no page errors', consoleErrors.length === 0, consoleErrors.join(' | '))
const failed = results.filter((result) => !result.ok)
console.log(`${results.length - failed.length}/${results.length} passed`)
close()
process.exit(failed.length ? 1 : 0)
process.exit(failed.length ? 1 : 0)
