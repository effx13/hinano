// End-to-end check of the three.js plugin with a WebGL scene, using touch input.
// Usage: start `pnpm dev three`, then `node examples/three/e2e/run.mjs`.
// Env: ORIGIN (default http://localhost:5309), SHOTS (dir).
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { retrying } from '../../../scripts/chrome.mjs'
import { launch, PAGE_HELPERS } from '../../tanstack/e2e/cdp.mjs'

const origin = process.env.ORIGIN ?? 'http://localhost:5309'
const shots = process.env.SHOTS ?? join(tmpdir(), 'hinano-three-e2e')
mkdirSync(shots, { recursive: true })

let failures = 0
const check = retrying((name, ok, detail = '') => {
  if (!ok) failures += 1
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`)
})

const browser = await launch({ shots })
const { evaluate, tap, waitFor, screenshot, settle } = browser

const names = () =>
  evaluate(`[...__hinano().querySelectorAll('.three-row .three-name')].map((e) => e.textContent)`)
const cube = `__HINANO_HOOKS__.three.scenes[0].getObjectByName('cube')`
const field = (label) =>
  `(__hinano().querySelector('[aria-label="${label}"]') || [...__hinano().querySelectorAll('.three-toggle')].find((e) => e.textContent.trim() === '${label}').querySelector('input'))`

try {
  await browser.goto(`${origin}/`)
  await evaluate(PAGE_HELPERS)
  await waitFor(`Hinano.get() && Hinano.get().plugins.isLoaded('three')`)

  await check(
    'the hook saw the scene',
    async () =>
      (await evaluate(`__HINANO_HOOKS__.three.scenes.map((s) => s.name).join()`)) === 'Garden',
  )
  await check(
    'the hook saw the renderer',
    async () => (await evaluate(`__HINANO_HOOKS__.three.renderers.length`)) === 1,
  )
  await check('the hook knows the revision', async () =>
    /^\d+$/.test(await evaluate(`__HINANO_HOOKS__.three.revision`)),
  )

  await tap(await waitFor(`__inHinano('.launcher')`))
  let tab = await waitFor(`__inHinano('.tab', 'Three.js')`)
  for (let i = 0; i < 6 && (tab[0] < 8 || tab[0] > 330); i++) {
    const bar = await evaluate(`__inHinano('.tab')`)
    await browser.swipe([300, bar[1]], [tab[0] > 330 ? -200 : 200, 0])
    tab = await evaluate(`__inHinano('.tab', 'Three.js')`)
  }
  await tap(tab)
  await waitFor(`__inHinano('.three-row')`)
  await check(
    'shows the top of the scene graph',
    async () => (await names()).join() === 'Garden,AmbientLight,sun,planets',
    async () => (await names()).join(),
  )

  const planets = await evaluate(
    `[...__hinano().querySelectorAll('.three-row')].findIndex((e) => e.textContent.includes('planets'))`,
  )
  await tap(
    await evaluate(
      `__center(__hinano().querySelectorAll('.three-row')[${planets}].querySelector('.three-twisty'))`,
    ),
  )
  await settle(100)
  await check(
    'expands a group',
    async () => (await names()).join() === 'Garden,AmbientLight,sun,planets,cube,ball',
    async () => (await names()).join(),
  )

  await tap(await waitFor(`__inHinano('.three-name', 'cube')`))
  await settle(100)
  let details = ''
  await check(
    'shows the selected mesh',
    async () =>
      (details = await evaluate(`__hinano().querySelector('.three-body').textContent`)).includes(
        'Mesh',
      ) &&
      details.includes('BoxGeometry') &&
      details.includes('Triangles12'),
    () => details.slice(0, 120),
  )
  await screenshot('cube')

  await evaluate(`${field('Visible')}.click()`)
  await check('hides an object', async () => (await evaluate(`${cube}.visible`)) === false)
  await check(
    'marks hidden objects in the tree',
    async () => await evaluate(`!!__hinano().querySelector('.three-hidden')`),
  )

  await evaluate(`(() => {
    const input = ${field('Position x')}
    input.focus()
    input.value = '2.5'
    input.dispatchEvent(new Event('change'))
    input.blur()
  })()`)
  await check('moves an object', async () => (await evaluate(`${cube}.position.x`)) === 2.5)

  await evaluate(`${field('Wireframe')}.click()`)
  await check(
    'toggles wireframe',
    async () => (await evaluate(`${cube}.material.wireframe`)) === true,
  )

  await tap(await waitFor(`__inHinano('.subtab', 'Renderer')`))
  await settle(1200)
  let info = ''
  await check(
    'shows renderer stats',
    async () =>
      /Draw calls[1-9]/.test(
        (info = await evaluate(`__hinano().querySelector('.three-body').textContent`)),
      ) && info.includes('WebGL'),
    () => info.slice(0, 120),
  )
  await screenshot('renderer')
} catch (error) {
  failures += 1
  console.log('FAIL', error)
  await screenshot('error').catch(() => undefined)
} finally {
  await browser.close()
}

console.log(failures ? `${failures} failed` : 'all passed')
process.exit(failures ? 1 : 0)
