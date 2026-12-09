// End-to-end check of the TanStack Query and Router plugins with real touch input.
// Usage: start `pnpm --filter @hinano-examples/tanstack dev`, then `node e2e/run.mjs`.
// Env: ORIGIN (default http://localhost:5307), SHOTS (dir).
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { retrying } from '../../../scripts/chrome.mjs'
import { launch, PAGE_HELPERS } from './cdp.mjs'

const origin = process.env.ORIGIN ?? 'http://localhost:5307'
const shots = process.env.SHOTS ?? join(tmpdir(), 'hinano-tanstack-e2e')
mkdirSync(shots, { recursive: true })

let failures = 0
const check = retrying((name, ok, detail = '') => {
  if (!ok) failures += 1
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`)
})

const browser = await launch({ shots })
const { evaluate, tap, waitFor, screenshot, settle } = browser

const text = (id) => evaluate(`document.getElementById('${id}').textContent`)
const frameText = () => evaluate(`__frame() ? __frame().contentDocument.body.innerText : ''`)
const frameRows = () =>
  evaluate(
    `[...__frame().contentDocument.querySelectorAll('.tsqd-query-hash')].map((e) => e.textContent.trim())`,
  )

async function open(page) {
  await browser.goto(`${origin}/${page}`)
  await evaluate(PAGE_HELPERS)
  // A probe plugin exposes the plugin context so the test can flip the theme.
  await evaluate(
    `Hinano.init().then((hinano) => hinano.add({ id: 'probe', name: 'probe', setup(ctx) { window.__ctx = ctx } }))`,
  )
}

async function openTab(id, label, framed = true) {
  if (!(await evaluate(`Hinano.get().plugins.isLoaded('${id}')`))) {
    await evaluate(`Hinano.get().load('${id}')`)
  }
  if (await evaluate(`__hinano().querySelector('.panel').hidden`)) {
    await tap(await evaluate(`__inHinano('.launcher')`))
  }
  // The tab bar scrolls sideways on phones: swipe it until the tab is on screen.
  let tab = await waitFor(`__inHinano('.tab', '${label}')`)
  for (let i = 0; i < 6 && (tab[0] < 8 || tab[0] > 330); i++) {
    const bar = await evaluate(`__inHinano('.tab')`)
    await browser.swipe([300, bar[1]], [tab[0] > 330 ? -200 : 200, 0])
    tab = await evaluate(`__inHinano('.tab', '${label}')`)
  }
  await tap(tab)
  if (framed) await waitFor(`__frame() && __frame().contentWindow.__HINANO_FRAME__.dispose`)
  await settle(600)
}

// Swipes the panel content up until the element is on screen, then returns its center.
async function reveal(selector, label) {
  const find = `__inFrame(${JSON.stringify(selector)}${label ? `, ${JSON.stringify(label)}` : ''})`
  let point = await waitFor(find)
  for (let i = 0; i < 8 && point[1] > 820; i++) {
    await browser.swipe([200, 800], [0, -Math.min(120, point[1] - 760)])
    point = await evaluate(find)
  }
  return point
}

async function listenerBaseline() {
  return evaluate(`({
    query: __TANSTACK_QUERY_CLIENT__.getQueryCache().listeners.size,
    mutations: __TANSTACK_QUERY_CLIENT__.getMutationCache().listeners.size,
    router: __TSR_ROUTER__.subscribers.size,
  })`)
}

try {
  // ---------- Query ----------
  await open('index.html')
  await waitFor(`document.querySelectorAll('#queries li').length === 4`, 30_000)
  const baseline = await listenerBaseline()

  await openTab('tanstack-query', 'TanStack Query')
  await waitFor(`__frame().contentDocument.querySelectorAll('.tsqd-query-hash').length === 4`)
  const rows = await frameRows()
  await check(
    'query: lists the page queries',
    ['["todos"]', '["stats"]', '["user",42]', '["failing"]'].every((k) => rows.includes(k)),
    rows.join(' '),
  )

  const overflow = await evaluate(
    `(() => { const d = __frame().contentDocument.documentElement; return [d.scrollWidth, d.clientWidth] })()`,
  )
  await check(
    'query: no horizontal overflow at 390px',
    overflow[0] <= overflow[1],
    overflow.join(' <= '),
  )

  const failingColor = await evaluate(
    `(() => { const row = [...__frame().contentDocument.querySelectorAll('.tsqd-query-row')].find((r) => r.textContent.includes('failing')); return getComputedStyle(row.firstElementChild).backgroundColor })()`,
  )
  await check(
    'query: rows are styled by goober',
    failingColor && failingColor !== 'rgba(0, 0, 0, 0)',
    failingColor,
  )
  console.log('screenshot', await screenshot('query-1-list'))

  await tap(await waitFor(`__inFrame('.tsqd-query-hash', '["stats"]')`))
  await waitFor(`__frame().contentDocument.querySelector('.tsqd-query-details-container')`)
  const before = await text('queries')
  await tap(await reveal('.tsqd-query-details-action-refetch'))
  await waitFor(
    `document.querySelector('[data-query=stats]').textContent.includes('fetched 2 times')`,
  )
  await check(
    'query: Refetch in devtools refetches on the page',
    true,
    before.match(/stats[^·]*· \w+ fetched \d/)?.[0],
  )
  console.log('screenshot', await screenshot('query-2-details'))

  await tap(await reveal('.tsqd-query-details-action-invalidate'))
  await waitFor(
    `document.querySelector('[data-query=stats]').textContent.includes('fetched 3 times')`,
  )
  await check('query: Invalidate in devtools refetches the active query', true)

  // Deselect the query, then filter with the keyboard.
  await tap(await waitFor(`__inFrame('.tsqd-query-hash', '["stats"]')`))
  await settle(300)
  await tap(await waitFor(`__inFrame('.tsqd-query-filter-textfield')`))
  const inputFont = await evaluate(
    `getComputedStyle(__frame().contentDocument.querySelector('.tsqd-query-filter-textfield')).fontSize`,
  )
  await check('query: filter input is 16px on touch screens', inputFont === '16px', inputFont)
  await browser.type('user')
  await settle(500)
  let filtered = []
  await check(
    'query: typing filters the list',
    async () => (filtered = await frameRows()).length === 1 && filtered[0] === '["user",42]',
    () => filtered.join(' '),
  )
  await evaluate(
    `(() => { const input = __frame().contentDocument.querySelector('.tsqd-query-filter-textfield'); input.select() })()`,
  )
  await browser.send('Input.dispatchKeyEvent', {
    type: 'rawKeyDown',
    key: 'Backspace',
    windowsVirtualKeyCode: 8,
  })
  await browser.send('Input.dispatchKeyEvent', {
    type: 'keyUp',
    key: 'Backspace',
    windowsVirtualKeyCode: 8,
  })
  await settle(400)

  // Mutation from the page shows up in the Mutations view.
  await evaluate(`document.getElementById('add-todo').scrollIntoView({ block: 'center' })`)
  await tap(await evaluate(`__center(document.getElementById('add-todo'))`))
  await waitFor(`document.querySelectorAll('#todos li').length === 3`)
  await tap(await waitFor(`__inFrame('label', 'Mutations')`))
  await settle(500)
  await check('query: page mutation appears in Mutations', async () =>
    (await frameText()).includes('addTodo'),
  )
  console.log('screenshot', await screenshot('query-3-mutations'))
  await tap(await waitFor(`__inFrame('label', 'Queries')`))
  await settle(300)

  // Offline toggle drives the page's onlineManager through window events.
  await tap(await waitFor(`__inFrame('.tsqd-action-mock-offline-behavior')`))
  const offline = await evaluate(`__example.onlineManager.isOnline()`)
  await tap(await waitFor(`__inFrame('.tsqd-action-mock-offline-behavior')`))
  const online = await evaluate(`__example.onlineManager.isOnline()`)
  await check(
    'query: offline toggle reaches the page onlineManager',
    offline === false && online === true,
    `${offline} -> ${online}`,
  )

  // Theme follows hinano.
  const darkBg = await evaluate(
    `getComputedStyle(__frame().contentDocument.querySelector('.tsqd-main-panel')).backgroundColor`,
  )
  await evaluate(`__ctx.ui.setThemeSetting(__ctx.ui.theme() === 'dark' ? 'light' : 'dark')`)
  await settle(500)
  let lightBg
  const panelBg = () =>
    evaluate(
      `getComputedStyle(__frame().contentDocument.querySelector('.tsqd-main-panel')).backgroundColor`,
    )
  await check(
    'query: panel theme follows hinano',
    async () => darkBg !== (lightBg = await panelBg()),
    () => `${darkBg} -> ${lightBg}`,
  )
  console.log('screenshot', await screenshot('query-4-theme'))
  await evaluate(`__ctx.ui.setThemeSetting('dark')`)

  // ---------- Router ----------
  await openTab('tanstack-router', 'TanStack Router')
  await waitFor(`__frame().contentDocument.querySelector('[title="Navigate to /posts"]')`)
  await check('router: shows the route tree', async () => (await frameText()).includes('$postId'))
  console.log('screenshot', await screenshot('router-1-routes'))

  await tap(await waitFor(`__inFrame('[title="Navigate to /posts"]')`))
  await waitFor(`document.getElementById('route').textContent.startsWith('/posts · idle')`)
  await check(
    'router: navigate from devtools changes the page route',
    true,
    async () => await text('route'),
  )
  await waitFor(`__frame().contentDocument.body.innerText.includes('Pathname\\n/posts')`)
  await check('router: pathname updates after devtools navigation', true)

  await tap(
    await evaluate(
      `__center([...document.querySelectorAll('#nav button')].find((b) => b.textContent === 'Slow'))`,
    ),
  )
  await waitFor(
    `__TSR_ROUTER__.state.status === 'pending' && __frame().contentDocument.body.innerText.includes('/slow')`,
  )
  await check('router: page navigation shows up while pending', true)
  await tap(await waitFor(`__inFrame('button', 'Matches')`))
  await waitFor(`document.getElementById('route').textContent.startsWith('/slow · idle')`)
  await settle(800)
  await check('router: matches view lists the /slow match', async () =>
    (await frameText()).includes('/slow'),
  )
  console.log('screenshot', await screenshot('router-2-matches'))

  // ---------- Teardown ----------
  await evaluate(`Hinano.get().remove('tanstack-query'); Hinano.get().remove('tanstack-router')`)
  await settle(300)
  let after
  await check(
    'teardown: query and router listeners back to baseline',
    async () => JSON.stringify((after = await listenerBaseline())) === JSON.stringify(baseline),
    () => `${JSON.stringify(baseline)} -> ${JSON.stringify(after)}`,
  )
  const descriptors = await evaluate(
    `['__TANSTACK_QUERY_CLIENT__', '__TSR_ROUTER__'].map((name) => 'value' in Object.getOwnPropertyDescriptor(window, name))`,
  )
  await check('teardown: page globals restored to plain properties', descriptors.every(Boolean))
  await check(
    'teardown: frames removed',
    async () => (await evaluate(`__hinano().querySelectorAll('iframe').length`)) === 0,
  )

  // ---------- Late start, empty state, several clients ----------
  await open('late.html')
  await openTab('tanstack-query', 'TanStack Query', false)
  const emptyText = `__hinano().querySelector('.hinano-embed-empty:not([hidden])')?.innerText ?? ''`
  await check('empty: explains how to expose a QueryClient', async () =>
    (await evaluate(emptyText)).includes('__TANSTACK_QUERY_CLIENT__'),
  )
  console.log('screenshot', await screenshot('late-1-empty'))

  await tap(await evaluate(`__center(document.getElementById('start'))`))
  await waitFor(`__frame() && __frame().contentWindow.__HINANO_FRAME__.dispose`)
  await waitFor(`__frame().contentDocument.querySelectorAll('.tsqd-query-hash').length >= 3`)
  await check('late: panel appears once the app assigns its client', true)

  await evaluate(
    `window.__TANSTACK_QUERY_CLIENT__ = new __example.QueryClient(); __TANSTACK_QUERY_CLIENT__.setQueryData(['second'], 1)`,
  )
  await settle(300)
  let options = []
  const readOptions = () =>
    evaluate(
      `[...__hinano().querySelectorAll('.hinano-embed-bar option')].map((o) => o.textContent)`,
    )
  await check(
    'clients: picker lists both clients',
    async () => (options = await readOptions()).length === 2,
    () => options.join(', '),
  )
  await evaluate(
    `(() => { const s = __hinano().querySelector('.hinano-embed-bar select'); s.value = s.options[1].value; s.dispatchEvent(new Event('change')) })()`,
  )
  await settle(600)
  let second = []
  await check(
    'clients: switching shows the second client',
    async () => (second = await frameRows()).length === 1 && second[0] === '["second"]',
    () => second.join(' '),
  )
  console.log('screenshot', await screenshot('late-2-picker'))

  // ---------- Strict CSP ----------
  await open('csp.html')
  await waitFor(`document.querySelectorAll('#queries li').length === 4`, 30_000)
  const violationsBefore = browser.logs.filter((line) =>
    line.includes('Content Security Policy'),
  ).length
  await openTab('tanstack-query', 'TanStack Query')
  let cspQuery
  const readCspQuery = () =>
    evaluate(
      `(() => { const el = __frame().contentDocument.querySelector('.tsqd-main-panel'); const cs = getComputedStyle(el); return { bg: cs.backgroundColor, display: cs.display, goober: !!__frame().contentDocument.querySelector('style#_goober, style[nonce]') } })()`,
    )
  await check(
    'csp: query panel is styled',
    async () =>
      (cspQuery = await readCspQuery()).display === 'flex' && cspQuery.bg !== 'rgba(0, 0, 0, 0)',
    () => JSON.stringify(cspQuery),
  )
  console.log('screenshot', await screenshot('csp-1-query'))

  await openTab('tanstack-router', 'TanStack Router')
  // The router panel remembers the Matches tab picked earlier in this run.
  await tap(await waitFor(`__inFrame('button', 'Routes')`))
  await waitFor(`__frame().contentDocument.querySelector('[title="Navigate to /posts"]')`)
  let cspRouter
  const readCspRouter = () =>
    evaluate(
      `(() => { const doc = __frame().contentDocument; const sheet = doc.getElementById('_goober'); const button = doc.querySelector('[title="Navigate to /posts"]'); return { gooberRules: sheet ? sheet.sheet.cssRules.length : 0, nonce: sheet ? sheet.nonce : '', buttonBg: getComputedStyle(button).backgroundColor } })()`,
    )
  await check(
    'csp: router panel goober sheet carries the nonce',
    async () =>
      (cspRouter = await readCspRouter()).gooberRules > 20 && cspRouter.nonce === 'hinano',
    () => JSON.stringify(cspRouter),
  )
  console.log('screenshot', await screenshot('csp-2-router'))

  const violations = browser.logs
    .filter((line) => line.includes('Content Security Policy'))
    .slice(violationsBefore)
  const scriptViolations = violations.filter((line) => line.includes('script-src'))
  await check('csp: no script violations', scriptViolations.length === 0, scriptViolations[0])
  console.log(
    `info: ${violations.length} inline style attribute(s) blocked by CSP inside the upstream panels`,
  )
} catch (error) {
  failures += 1
  console.log('FAIL', error.message)
  console.log('screenshot', await screenshot('error').catch(() => ''))
} finally {
  const errors = browser.logs.filter(
    (line) => !line.includes('Content Security Policy') && !line.includes('404'),
  )
  if (errors.length) console.log(`page log:\n  ${errors.join('\n  ')}`)
  browser.close()
}

console.log(failures ? `${failures} check(s) failed` : 'all checks passed')
process.exit(failures ? 1 : 0)
