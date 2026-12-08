// End-to-end check of the Vue, Preact, Solid, Svelte and GraphQL plugins, using touch input.
// Usage: start `pnpm dev frameworks`, then `node examples/frameworks/e2e/run.mjs [vue preact ...]`.
// Env: ORIGIN (default http://localhost:5310), PORT (Chrome debugging, default 9410), SHOTS (dir).
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, PAGE_HELPERS, sleep } from '../../tanstack/e2e/cdp.mjs'

const origin = process.env.ORIGIN ?? 'http://localhost:5310'
const shots = process.env.SHOTS ?? join(tmpdir(), 'hinano-frameworks-e2e')
mkdirSync(shots, { recursive: true })

let failures = 0
const check = (name, ok, detail = '') => {
  if (!ok) failures += 1
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`)
}

const browser = await launch({ port: Number(process.env.PORT ?? 9410), shots })
const { evaluate, tap, waitFor, screenshot } = browser

const rows = () =>
  evaluate(
    `[...__hinano().querySelectorAll('.inspector-row')].filter((e) => e.offsetParent).map((e) => e.querySelector('.inspector-name').textContent)`,
  )
const selectedRow = () =>
  evaluate(
    `__hinano().querySelector('.inspector-row[aria-selected="true"] .inspector-name')?.textContent`,
  )
const detail = () =>
  evaluate(`(() => {
    const root = __hinano().querySelector('.inspector-detail')
    if (!root) return ''
    const inputs = [...root.querySelectorAll('input')].map((input) => input.value)
    return [root.textContent, ...inputs].join(' ')
  })()`)
const text = (selector) => evaluate(`document.querySelector('${selector}')?.textContent`)

async function open(page, tabLabel) {
  await browser.goto(`${origin}/${page}.html`)
  await evaluate(PAGE_HELPERS)
  await waitFor(`Hinano.get() && Hinano.get().plugins.isLoaded('${page}')`)
  await waitFor(`__hinano().querySelector('.launcher, .tab')`)
  const launcher = await evaluate(`__inHinano('.launcher')`)
  if (launcher) await tap(launcher)
  let tab = await waitFor(`__inHinano('.tab', '${tabLabel}')`)
  for (let i = 0; i < 8 && (tab[0] < 8 || tab[0] > 330); i++) {
    const bar = await evaluate(`__inHinano('.tab')`)
    await browser.swipe([300, bar[1]], [tab[0] > 330 ? -200 : 200, 0])
    tab = await evaluate(`__inHinano('.tab', '${tabLabel}')`)
  }
  await tap(tab)
  await sleep(300)
}

async function selectRow(name, index = 0) {
  const point = await waitFor(
    `__center([...__hinano().querySelectorAll('.inspector-row')].filter((e) => e.querySelector('.inspector-name').textContent === '${name}')[${index}])`,
  )
  await tap(point)
  await sleep(150)
}

async function edit(key, value) {
  await evaluate(`(() => {
    const entry = [...__hinano().querySelectorAll('.inspector-entry')].find((e) => e.querySelector('dt')?.textContent === ${JSON.stringify(key)})
    const input = entry.querySelector('input')
    input.focus()
    input.value = ${JSON.stringify(String(value))}
    input.dispatchEvent(new Event('change'))
    input.blur()
  })()`)
  await sleep(250)
}

async function pick(selector) {
  await tap(await waitFor(`__inHinano('[aria-label="Pick a component on the page"]')`))
  await sleep(150)
  await tap(await evaluate(`__center(document.querySelector('${selector}'))`))
  await sleep(400)
  const status = await evaluate(`__hinano().querySelector('.inspector-status')?.textContent`)
  if (status) console.log(`  pick status: ${status}`)
}

const suites = {
  async vue() {
    await open('vue', 'Vue')
    await waitFor(`__inHinano('.inspector-row')`)
    check(
      'vue: tree',
      (await rows()).join() === 'App,TodoList,TodoItem,TodoItem',
      (await rows()).join(),
    )
    await selectRow('App')
    check(
      'vue: pinia store on the app',
      (await detail()).includes('Pinia · cart') && (await detail()).includes('HINANO'),
    )
    await selectRow('TodoList')
    const details = await detail()
    check('vue: setup state', details.includes('Groceries'), details.slice(0, 160))
    await edit('title', 'Shopping')
    check('vue: edits setup state', (await text('#title')) === 'Shopping', await text('#title'))
    await pick('.todo')
    check('vue: picks a component', (await selectedRow()) === 'TodoItem', await selectedRow())
    check('vue: shows its props', (await detail()).includes('milk'))
    await screenshot('vue')
  },

  async preact() {
    await open('preact', 'Preact')
    await waitFor(`__inHinano('.inspector-row')`)
    check('preact: tree', (await rows()).join() === 'App,Counter', (await rows()).join())
    await pick('#counter')
    check('preact: picks a component', (await selectedRow()) === 'Counter', await selectedRow())
    check(
      'preact: props and hooks',
      (await detail()).includes('Clicks') && (await detail()).includes('State hooks'),
    )
    await edit('#0', 7)
    check(
      'preact: edits a state hook',
      (await text('#counter')) === 'Clicks: 7',
      await text('#counter'),
    )
    await screenshot('preact')
  },

  async solid() {
    await open('solid', 'Solid')
    await waitFor(`__inHinano('.inspector-row')`)
    check('solid: tree', (await rows()).join() === 'Root,App,Counter', (await rows()).join())
    await selectRow('Counter')
    check(
      'solid: props and signals',
      (await detail()).includes('Clicks') && (await detail()).includes('Signals'),
    )
    await edit('count', 9)
    check(
      'solid: writes a signal',
      (await text('#counter')) === 'Clicks: 9',
      await text('#counter'),
    )
    await pick('#counter')
    check('solid: picks a component', (await selectedRow()) === 'Counter', await selectedRow())
    await screenshot('solid')
  },

  async svelte() {
    await open('svelte', 'Svelte')
    await waitFor(`__inHinano('.inspector-row')`)
    check('svelte: tree', (await rows()).join() === 'App,Counter', (await rows()).join())
    await pick('#counter')
    check('svelte: picks a component', (await selectedRow()) === 'Counter', await selectedRow())
    const details = await detail()
    check(
      'svelte: props and source',
      details.includes('Clicks') && details.includes('Counter.svelte'),
      details.slice(0, 160),
    )
    await screenshot('svelte')
  },

  async graphql() {
    await open('graphql', 'GraphQL')
    await evaluate(
      `document.getElementById('add').click(); document.getElementById('broken').click()`,
    )
    await waitFor(`__hinano().querySelectorAll('.gql-row').length >= 3`)
    const names = await evaluate(
      `[...__hinano().querySelectorAll('.gql-name')].map((e) => e.textContent)`,
    )
    check(
      'graphql: operations',
      ['Books', 'AddBook', 'Broken'].every((name) => names.includes(name)),
      names.join(),
    )
    await waitFor(`__inHinano('.gql-errors')`)
    check(
      'graphql: errors in a 200 response',
      (await evaluate(`__hinano().querySelector('.gql-errors').textContent`)) === '1 error',
    )

    await tap(await evaluate(`__inHinano('.gql-name', 'AddBook')`))
    await sleep(150)
    check(
      'graphql: mutation document',
      (await evaluate(`__hinano().querySelector('.gql-body').textContent`)).includes(
        'addBook(title: $title)',
      ),
    )
    await tap(await waitFor(`__inHinano('.subtab', 'Variables')`))
    check(
      'graphql: variables',
      (await evaluate(`__hinano().querySelector('.gql-body').textContent`)).includes('Ubik'),
    )
    await screenshot('graphql')

    await tap(await waitFor(`__inHinano('.subtab', 'Apollo')`))
    await sleep(300)
    check(
      'graphql: apollo watched queries',
      (await evaluate(
        `__hinano().querySelector('.gql-pane:not([hidden]) .gql-name')?.textContent`,
      )) === 'Books',
    )
    await tap(await waitFor(`__inHinano('.subtab', 'Cache')`))
    await sleep(200)
    check(
      'graphql: apollo cache',
      (await evaluate(`__hinano().querySelector('.gql-cache').textContent`)).includes('Book:1'),
    )
    await screenshot('apollo')
  },
}

const selected = process.argv.slice(2)
try {
  for (const [name, run] of Object.entries(suites)) {
    if (selected.length && !selected.includes(name)) continue
    try {
      await run()
    } catch (error) {
      failures += 1
      console.log(`FAIL ${name}:`, error.message)
      await screenshot(`${name}-error`).catch(() => undefined)
    }
  }
} finally {
  await browser.close()
}

console.log(failures ? `${failures} failed` : 'all passed')
process.exit(failures ? 1 : 0)
