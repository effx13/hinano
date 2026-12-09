// Usage: start `pnpm dev react`, then `node examples/react/e2e/e2e.mjs [origin] [shots dir] [tag]`.
// Env: ORIGIN (default http://localhost:5304), SHOTS (dir), used when the arguments are omitted.
// Real touch input at 390x844: load the React integration from Settings, inspect a component,
// update state from the page, record a profile, switch theme, remove and re-add the plugin.
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from './cdp.mjs'

const origin = process.argv[2] ?? process.env.ORIGIN ?? 'http://localhost:5304'
const out = process.argv[3] ?? process.env.SHOTS ?? join(tmpdir(), 'hinano-react-e2e')
const tag = process.argv[4] ?? 'dev'
mkdirSync(out, { recursive: true })

const b = await launch()
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`)
}

const ROOT = `document.querySelector('hinano-devtools').shadowRoot`
const FRAME = `${ROOT}.querySelector('iframe[title="React DevTools"]')`
const FDOC = `${FRAME}.contentDocument`

const center = (expr) =>
  b.evaluate(`(() => {
    const el = ${expr}
    if (!el) return null
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    const r = el.getBoundingClientRect()
    return [r.x + r.width / 2, r.y + r.height / 2]
  })()`)

// Same as center(), for an element inside the DevTools frame, in page coordinates.
const frameCenter = (expr) =>
  b.evaluate(`(() => {
    const doc = ${FDOC}
    const el = (${expr})(doc)
    if (!el) return null
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    const f = ${FRAME}.getBoundingClientRect()
    const r = el.getBoundingClientRect()
    return [f.x + r.x + Math.min(r.width / 2, 40), f.y + r.y + r.height / 2]
  })()`)

const tapAt = async (point, label) => {
  if (!point) return console.log(`nothing to tap: ${label}`)
  await b.tap(point[0], point[1])
}

const byText = (selector, text) =>
  `(doc) => [...doc.querySelectorAll('${selector}')].find((el) => el.textContent.trim() === ${JSON.stringify(text)})`

// Visible text plus input values (DevTools renders editable props and hooks as inputs), in order.
const frameText = () =>
  b.evaluate(`(() => {
    const doc = ${FDOC}
    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
    const parts = []
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if ((node.nodeType === 3 ? node.parentElement : node).closest('[hidden]')) continue
      if (node.nodeType === 3 && !/^(SCRIPT|STYLE)$/.test(node.parentElement.tagName)) {
        parts.push(node.textContent)
      } else if (node.tagName === 'INPUT') {
        parts.push(node.value)
      }
    }
    return parts.join(' ').replace(/\\s+/g, ' ')
  })()`)

process.on('unhandledRejection', async (error) => {
  console.log('ERROR', error.message)
  console.log(
    'notice:',
    await b.evaluate(`${ROOT}.querySelector('.hinano-react-notice')?.textContent`),
  )
  console.log('frame:', await b.evaluate(`${FDOC}?.body.innerText.slice(0, 300)`))
  console.log(b.logs.join('\n'))
  await b.screenshot(`${out}/${tag}-error.png`)
  b.close()
  process.exit(1)
})

await b.send('Page.navigate', { url: origin })
await b.waitUntil(`!!document.getElementById('increment') && !!window.Hinano?.get()`)

check(
  'stub hook detected React before the plugin loaded',
  (await b.evaluate(`Hinano.get().plugins.detectedHooks().includes('react')`)) === true,
)
check(
  'page hook is hinano stub',
  await b.evaluate(`window.__REACT_DEVTOOLS_GLOBAL_HOOK__ === __HINANO_HOOKS__.react.stub`),
)

const launcher = await center(`${ROOT}.querySelector('.launcher')`)
await tapAt(launcher, 'launcher')
await tapAt(
  await center(
    `[...${ROOT}.querySelectorAll('.tab')].find((t) => t.textContent.trim() === 'Settings')`,
  ),
  'settings tab',
)
const integration = `[...${ROOT}.querySelectorAll('.integration')].find((el) => el.querySelector('.integration-name')?.textContent.startsWith('React'))`
check(
  'Integrations lists React as detected',
  await b.evaluate(`!!${integration}?.querySelector('.badge')`),
)
await b.screenshot(`${out}/${tag}-1-integrations.png`)

await tapAt(await center(`${integration}.querySelector('button')`), 'load react')
await b.waitUntil(`Hinano.get().plugins.isLoaded('react')`)
await tapAt(
  await center(
    `[...${ROOT}.querySelectorAll('.tab')].find((t) => t.textContent.trim() === 'React')`,
  ),
  'react tab',
)

await b.waitUntil(`${FDOC}?.body.innerText.includes('Counter')`, 15_000)
const tree = await frameText()
check(
  'component tree shows App, Counter, TodoList, memo TodoItems, DoneCount',
  ['App', 'Counter', 'TodoList', 'TodoItem', 'Memo', 'DoneCount'].every((name) =>
    tree.includes(name),
  ),
)
check(
  'real hook replaced the stub, stub forwards',
  await b.evaluate(
    `window.__REACT_DEVTOOLS_GLOBAL_HOOK__ !== __HINANO_HOOKS__.react.stub && __HINANO_HOOKS__.react.stub.target === window.__REACT_DEVTOOLS_GLOBAL_HOOK__`,
  ),
)
await b.screenshot(`${out}/${tag}-2-tree.png`)

await tapAt(
  await frameCenter(byText('[data-testname="ComponentTreeListItem"]', 'Counter')),
  'Counter row',
)
await b.waitUntil(`${FDOC}.body.innerText.includes('hooks')`)
await sleep(300)
let inspected = await frameText()
check(
  'selecting Counter shows props and hooks',
  /props[\s\S]*label[\s\S]*"Count"/.test(inspected) && /hooks[\s\S]*State[\s\S]*0/.test(inspected),
  inspected.slice(inspected.indexOf('props'), inspected.indexOf('props') + 120).replace(/\n/g, ' '),
)
await b.screenshot(`${out}/${tag}-3-inspected.png`)

const increment = await center(`document.getElementById('increment')`)
await tapAt(increment, 'increment')
await tapAt(increment, 'increment')
await sleep(500)
inspected = await frameText()
check(
  'page state change updates the inspected hooks',
  (await b.evaluate(`document.getElementById('increment').textContent`)) === 'Count: 2' &&
    /State[\s\S]{0,20}2/.test(inspected),
  inspected.slice(inspected.indexOf('hooks'), inspected.indexOf('hooks') + 60).replace(/\n/g, ' '),
)
await b.screenshot(`${out}/${tag}-4-updated.png`)

await tapAt(await frameCenter(byText('label', 'Profiler')), 'profiler tab')
await sleep(300)
await tapAt(
  await frameCenter(`(doc) => doc.querySelector('button[class*="InactiveRecordToggle"]')`),
  'record',
)
await sleep(300)
await tapAt(increment, 'increment while profiling')
await tapAt(
  await frameCenter(
    `(doc) => doc.querySelector('button[class*="ActiveRecordToggle"]:not([class*="Inactive"])')`,
  ),
  'stop',
)
await sleep(800)
const profile = await b.evaluate(`${FDOC}.body.innerText`)
check(
  'Profiler recorded a commit that rendered Counter',
  /Counter/.test(profile) && !/No profiling data|Click the record button/i.test(profile),
  profile.replace(/\s+/g, ' ').slice(0, 160),
)
await b.screenshot(`${out}/${tag}-5-profiler.png`)

const BACKGROUND = `getComputedStyle(${FDOC}.querySelector('[class^="DevTools"]')).backgroundColor`
const themeBefore = await b.evaluate(BACKGROUND)
await b.evaluate(
  `window.__nextTheme = ${FDOC}.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'`,
)
await tapAt(
  await center(
    `[...${ROOT}.querySelectorAll('.tab')].find((t) => t.textContent.trim() === 'Settings')`,
  ),
  'settings tab',
)
await b.evaluate(`(() => {
  const select = ${ROOT}.querySelector('.settings select')
  select.value = window.__nextTheme
  select.dispatchEvent(new Event('change', { bubbles: true }))
})()`)
await tapAt(
  await center(
    `[...${ROOT}.querySelectorAll('.tab')].find((t) => t.textContent.trim() === 'React')`,
  ),
  'react tab',
)
await sleep(300)
const themeAfter = await b.evaluate(BACKGROUND)
check(
  'DevTools follows the hinano theme',
  themeBefore !== themeAfter &&
    (await b.evaluate(`${FDOC}.documentElement.dataset.theme`)) ===
      (await b.evaluate('window.__nextTheme')),
  `${themeBefore} -> ${themeAfter}`,
)
await b.screenshot(`${out}/${tag}-6-theme.png`)

await b.evaluate(`Hinano.get().remove('react')`)
await sleep(200)
check(
  'removing the plugin stops forwarding and removes the frame',
  await b.evaluate(
    `__HINANO_HOOKS__.react.stub.target === null && !window.__REACT_DEVTOOLS_GLOBAL_HOOK__.reactDevtoolsAgent && !${FRAME}`,
  ),
)
await tapAt(increment, 'increment while detached')

await b.evaluate(`Hinano.get().load('react').then(() => Hinano.get().show('react'))`)
await b.waitUntil(
  `[...(${FDOC}?.querySelectorAll('label') ?? [])].some((l) => l.textContent.trim() === 'Components')`,
  15_000,
)
// DevTools remembers the last tab, which was the Profiler.
await tapAt(await frameCenter(byText('label', 'Components')), 'components tab')
await tapAt(
  await frameCenter(byText('[data-testname="ComponentTreeListItem"]', 'Counter')),
  'Counter row again',
)
await sleep(500)
const reattached = await frameText()
check(
  're-adding the plugin reattaches with current state',
  /State : 4/.test(reattached),
  reattached.slice(reattached.indexOf('hooks'), reattached.indexOf('hooks') + 30),
)
await b.screenshot(`${out}/${tag}-7-reattached.png`)

const errors = b.logs.filter((line) => !line.includes('favicon'))
check('no page errors', errors.length === 0, errors.join(' | ').slice(0, 300))

b.close()
console.log(`${results.filter(Boolean).length}/${results.length} passed`)
process.exit(results.every(Boolean) ? 0 : 1)
