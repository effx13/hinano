// End-to-end check of the Vue, Preact, Solid, Svelte and GraphQL plugins, using touch input.
// Usage: start `pnpm dev frameworks`, then `node examples/frameworks/e2e/run.mjs [vue preact ...]`.
// Env: ORIGIN (default http://localhost:5310), SHOTS (dir).
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { retrying } from '../../../scripts/chrome.mjs'
import { launch, PAGE_HELPERS } from '../../tanstack/e2e/cdp.mjs'

const origin = process.env.ORIGIN ?? 'http://localhost:5310'
const shots = process.env.SHOTS ?? join(tmpdir(), 'hinano-frameworks-e2e')
mkdirSync(shots, { recursive: true })

let failures = 0
const check = retrying((name, ok, detail = '') => {
  if (!ok) failures += 1
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`)
})

const browser = await launch({ shots })
const { evaluate, tap, waitFor, screenshot, settle } = browser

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
  await settle(300)
}

async function selectRow(name, index = 0) {
  const point = await waitFor(
    `__center([...__hinano().querySelectorAll('.inspector-row')].filter((e) => e.querySelector('.inspector-name').textContent === '${name}')[${index}])`,
  )
  await tap(point)
  await settle(150)
}

async function edit(key, value) {
  await waitFor(`(() => {
    const entry = [...__hinano().querySelectorAll('.inspector-entry')].find((e) => e.querySelector('dt')?.textContent === ${JSON.stringify(key)})
    const input = entry.querySelector('input')
    input.focus()
    input.value = ${JSON.stringify(String(value))}
    input.dispatchEvent(new Event('change'))
    input.blur()
    return true
  })()`)
  await settle(250)
}

async function pick(selector) {
  await tap(await waitFor(`__inHinano('[aria-label="Pick a component on the page"]')`))
  await settle(150)
  await tap(await evaluate(`__center(document.querySelector('${selector}'))`))
  await settle(400)
  const status = await evaluate(`__hinano().querySelector('.inspector-status')?.textContent`)
  if (status) console.log(`  pick status: ${status}`)
}

const suites = {
  async vue() {
    await open('vue', 'Vue')
    await waitFor(`__inHinano('.inspector-row')`)
    await check(
      'vue: tree',
      async () => (await rows()).join() === 'App,TodoList,TodoItem,TodoItem',
      async () => (await rows()).join(),
    )
    await selectRow('App')
    await check(
      'vue: pinia store on the app',
      async () => (await detail()).includes('Pinia · cart') && (await detail()).includes('HINANO'),
    )
    await selectRow('TodoList')
    await check(
      'vue: setup state',
      async () => (await detail()).includes('Groceries'),
      async () => (await detail()).slice(0, 160),
    )
    await edit('title', 'Shopping')
    await check(
      'vue: edits setup state',
      async () => (await text('#title')) === 'Shopping',
      async () => await text('#title'),
    )
    await pick('.todo')
    await check(
      'vue: picks a component',
      async () => (await selectedRow()) === 'TodoItem',
      async () => await selectedRow(),
    )
    await check('vue: shows its props', async () => (await detail()).includes('milk'))
    await screenshot('vue')
  },

  async preact() {
    await open('preact', 'Preact')
    await waitFor(`__inHinano('.inspector-row')`)
    await check(
      'preact: tree',
      async () => (await rows()).join() === 'App,Counter',
      async () => (await rows()).join(),
    )
    await pick('#counter')
    await check(
      'preact: picks a component',
      async () => (await selectedRow()) === 'Counter',
      async () => await selectedRow(),
    )
    await check(
      'preact: props and hooks',
      async () => (await detail()).includes('Clicks') && (await detail()).includes('State hooks'),
    )
    await edit('#0', 7)
    await check(
      'preact: edits a state hook',
      async () => (await text('#counter')) === 'Clicks: 7',
      async () => await text('#counter'),
    )
    await screenshot('preact')
  },

  async solid() {
    await open('solid', 'Solid')
    await waitFor(`__inHinano('.inspector-row')`)
    await check(
      'solid: tree',
      async () => (await rows()).join() === 'Root,App,Counter',
      async () => (await rows()).join(),
    )
    await selectRow('Counter')
    await check(
      'solid: props and signals',
      async () => (await detail()).includes('Clicks') && (await detail()).includes('Signals'),
    )
    await edit('count', 9)
    await check(
      'solid: writes a signal',
      async () => (await text('#counter')) === 'Clicks: 9',
      async () => await text('#counter'),
    )
    await pick('#counter')
    await check(
      'solid: picks a component',
      async () => (await selectedRow()) === 'Counter',
      async () => await selectedRow(),
    )
    await screenshot('solid')
  },

  async svelte() {
    await open('svelte', 'Svelte')
    await waitFor(`__inHinano('.inspector-row')`)
    await check(
      'svelte: tree',
      async () => (await rows()).join() === 'App,Counter',
      async () => (await rows()).join(),
    )
    await pick('#counter')
    await check(
      'svelte: picks a component',
      async () => (await selectedRow()) === 'Counter',
      async () => await selectedRow(),
    )
    let details = ''
    await check(
      'svelte: props and source',
      async () =>
        (details = await detail()).includes('Clicks') && details.includes('Counter.svelte'),
      () => details.slice(0, 160),
    )
    await screenshot('svelte')
  },

  async graphql() {
    await open('graphql', 'GraphQL')
    await evaluate(
      `document.getElementById('add').click(); document.getElementById('broken').click()`,
    )
    await waitFor(`__hinano().querySelectorAll('.gql-row').length >= 3`)
    let names = []
    const readNames = () =>
      evaluate(`[...__hinano().querySelectorAll('.gql-name')].map((e) => e.textContent)`)
    await check(
      'graphql: operations',
      async () => {
        names = await readNames()
        return ['Books', 'AddBook', 'Broken'].every((name) => names.includes(name))
      },
      () => names.join(),
    )
    await waitFor(`__inHinano('.gql-errors')`)
    await check(
      'graphql: errors in a 200 response',
      async () =>
        (await evaluate(`__hinano().querySelector('.gql-errors').textContent`)) === '1 error',
    )

    await tap(await waitFor(`__inHinano('.gql-name', 'AddBook')`))
    await settle(150)
    await check('graphql: mutation document', async () =>
      (await evaluate(`__hinano().querySelector('.gql-body').textContent`)).includes(
        'addBook(title: $title)',
      ),
    )
    await tap(await waitFor(`__inHinano('.subtab', 'Variables')`))
    await check('graphql: variables', async () =>
      (await evaluate(`__hinano().querySelector('.gql-body').textContent`)).includes('Ubik'),
    )
    await screenshot('graphql')

    await tap(await waitFor(`__inHinano('.subtab', 'Apollo')`))
    await settle(300)
    await check(
      'graphql: apollo watched queries',
      async () =>
        (await evaluate(
          `__hinano().querySelector('.gql-pane:not([hidden]) .gql-name')?.textContent`,
        )) === 'Books',
    )
    await tap(await waitFor(`__inHinano('.subtab', 'Cache')`))
    await settle(200)
    await check('graphql: apollo cache', async () =>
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
