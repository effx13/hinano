// End-to-end check of the Redux plugin with Redux Toolkit and Zustand, using touch input.
// Usage: start `pnpm dev state`, then `node examples/state/e2e/run.mjs`.
// Env: ORIGIN (default http://localhost:5308), SHOTS (dir).
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { retrying } from '../../../scripts/chrome.mjs'
import { launch, PAGE_HELPERS } from '../../tanstack/e2e/cdp.mjs'

const origin = process.env.ORIGIN ?? 'http://localhost:5308'
const shots = process.env.SHOTS ?? join(tmpdir(), 'hinano-state-e2e')
mkdirSync(shots, { recursive: true })

let failures = 0
const check = retrying((name, ok, detail = '') => {
  if (!ok) failures += 1
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`)
})

const browser = await launch({ shots })
const { evaluate, tap, waitFor, screenshot, settle } = browser

const text = (id) => evaluate(`document.getElementById('${id}').textContent`)
const rows = () =>
  evaluate(`[...__hinano().querySelectorAll('.redux-type')].map((e) => e.textContent)`)
const click = (id) => evaluate(`document.getElementById('${id}').click()`)

try {
  await browser.goto(`${origin}/`)
  await evaluate(PAGE_HELPERS)

  await click('inc')
  await click('inc')
  await click('add')
  await click('bear')

  await waitFor(`Hinano.get() && Hinano.get().plugins.isLoaded('redux')`)
  await check(
    'the redux hook saw both stores',
    async () =>
      (await evaluate(`__HINANO_HOOKS__.redux.stores.map((s) => s.name).join()`)) === 'app,bears',
  )

  await tap(await waitFor(`__inHinano('.launcher')`))
  let tab = await waitFor(`__inHinano('.tab', 'Redux')`)
  for (let i = 0; i < 6 && (tab[0] < 8 || tab[0] > 330); i++) {
    const bar = await evaluate(`__inHinano('.tab')`)
    await browser.swipe([300, bar[1]], [tab[0] > 330 ? -200 : 200, 0])
    tab = await evaluate(`__inHinano('.tab', 'Redux')`)
  }
  await tap(tab)
  await waitFor(`__inHinano('.redux-type')`)
  let actions = []
  await check(
    'lists the actions newest first',
    async () =>
      (actions = await rows()).join() === 'todos/add,counter/increment,counter/increment,@@INIT',
    () => actions.join(),
  )
  await screenshot('list')

  await tap(await waitFor(`__center(__hinano().querySelectorAll('.redux-row')[2])`))
  await tap(await waitFor(`__inHinano('.redux-jump')`))
  await settle(200)
  await check(
    'jumping restores the counter',
    async () => (await text('count')) === '1',
    async () => await text('count'),
  )
  await check(
    'jumping restores the todos',
    async () => (await text('todos')) === '',
    async () => await text('todos'),
  )
  await check(
    'later actions are dimmed',
    async () => (await evaluate(`__hinano().querySelectorAll('.redux-future').length`)) === 2,
  )

  await tap(await waitFor(`__inHinano('.subtab', 'Diff')`))
  let diff = ''
  await check(
    'shows what the action changed',
    async () =>
      (diff = await evaluate(
        `__hinano().querySelector('.redux-diff')?.textContent ?? ''`,
      )).includes('counter.value') && diff.includes('01'),
    () => diff,
  )
  await screenshot('diff')

  await tap(await waitFor(`__inHinano('.subtab', 'Dispatch')`))
  await evaluate(`(() => {
    const input = __hinano().querySelector('.redux-input')
    input.value = '{ "type": "counter/increment" }'
    input.dispatchEvent(new Event('input'))
  })()`)
  await tap(await waitFor(`__inHinano('.redux-dispatch .button', 'Dispatch')`))
  await settle(200)
  await screenshot('dispatch')
  await check(
    'dispatches typed actions',
    async () => (await text('count')) === '2',
    async () => await text('count'),
  )
  await check(
    'the new action is recorded and live again',
    async () => (await rows())[0] === 'counter/increment',
  )
  await check(
    'nothing is dimmed after a new action',
    async () => (await evaluate(`__hinano().querySelectorAll('.redux-future').length`)) === 0,
  )

  await evaluate(`(() => {
    const select = __hinano().querySelector('.redux .select')
    select.value = '2'
    select.dispatchEvent(new Event('change'))
  })()`)
  await settle(200)
  await check(
    'switches to the Zustand store',
    async () => (await rows()).join() === 'bears/add,@@INIT',
    async () => (await rows()).join(),
  )
  await tap(await waitFor(`__center(__hinano().querySelectorAll('.redux-row')[1])`))
  await tap(await waitFor(`__inHinano('.redux-jump')`))
  await settle(200)
  await check(
    'jumping works through connect()',
    async () => (await text('bears')) === '0',
    async () => await text('bears'),
  )
  await screenshot('zustand')
} catch (error) {
  failures += 1
  console.log('FAIL', error)
  await screenshot('error').catch(() => undefined)
} finally {
  await browser.close()
}

console.log(failures ? `${failures} failed` : 'all passed')
process.exit(failures ? 1 : 0)
