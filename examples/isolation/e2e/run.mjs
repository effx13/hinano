// Checks that hinano and a hostile page leave each other alone: page CSS that targets every
// element, an RTL document, prototype pollution and a body swap must not break the UI, and
// hinano must not leak styles, events or unexpected globals into the page.
// Usage: start `pnpm dev isolation`, then `node examples/isolation/e2e/run.mjs`.
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { retrying } from '../../../scripts/chrome.mjs'
import { launch, PAGE_HELPERS } from '../../tanstack/e2e/cdp.mjs'

const origin = process.env.ORIGIN ?? 'http://localhost:5311'
const shots = process.env.SHOTS ?? join(tmpdir(), 'hinano-isolation-e2e')
mkdirSync(shots, { recursive: true })

let failures = 0
const check = retrying((name, ok, detail = '') => {
  if (!ok) failures += 1
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`)
})

const EXPECTED_GLOBALS = new Set([
  'Hinano',
  '__HINANO__',
  '__HINANO_SHARED__',
  '__HINANO_UI__',
  '__HINANO_PANELS__',
  '__HINANO_HOOKS__',
  '__HINANO_PLUGINS__',
  '__HINANO_MEDIA__',
  '__HINANO_TRUSTED__',
  '__REACT_DEVTOOLS_GLOBAL_HOOK__',
  '__VUE_DEVTOOLS_GLOBAL_HOOK__',
  '__PREACT_DEVTOOLS__',
  '__SWR_DEVTOOLS_USE__',
  '__REDUX_DEVTOOLS_EXTENSION__',
  '__REDUX_DEVTOOLS_EXTENSION_COMPOSE__',
  '__THREE_DEVTOOLS__',
])
const PAGE_GLOBALS = new Set([
  '__before',
  '__pageEvents',
  '__probe',
  '__hinano',
  '__frame',
  '__center',
  '__inFrame',
  '__inHinano',
])

const browser = await launch({ shots })
const { evaluate, tap, waitFor, screenshot, settle, type } = browser

try {
  await browser.goto(`${origin}/`)
  await evaluate(PAGE_HELPERS)
  await waitFor(`Hinano.get() && __hinano().querySelector('.launcher')`)

  const launcher = await evaluate(`__inHinano('.launcher')`)
  await check(
    'launcher is visible and on top',
    async () =>
      await evaluate(
        `(() => { const [x, y] = ${JSON.stringify(launcher)}; return document.elementFromPoint(x, y)?.localName === 'hinano-devtools' })()`,
      ),
  )
  await check(
    'host sits outside the body',
    async () =>
      await evaluate(
        `document.querySelector('hinano-devtools').parentElement === document.documentElement`,
      ),
  )
  await tap(launcher)
  await waitFor(`__hinano().querySelector('.panel')?.getBoundingClientRect().height > 200`)

  const styles = await evaluate(`(() => {
    const root = __hinano().querySelector('.hinano')
    const style = getComputedStyle(root)
    return {
      font: style.fontFamily,
      color: style.color,
      direction: style.direction,
      bg: style.getPropertyValue('--hinano-bg').trim(),
      lineHeight: style.lineHeight,
      fontSize: style.fontSize,
    }
  })()`)
  await check('page fonts do not reach the UI', !/comic/i.test(styles.font), styles.font)
  await check('page colors do not reach the UI', styles.color !== 'rgb(255, 0, 0)', styles.color)
  await check('page CSS variables do not override the theme', styles.bg !== 'red', styles.bg)
  await check('RTL page keeps the UI left to right', styles.direction === 'ltr', styles.direction)
  await check('root font size does not scale the UI', styles.fontSize === '12px', styles.fontSize)

  await evaluate(
    `Object.assign(window.__pageEvents, { keydown: 0, click: 0, focusin: 0, input: 0 })`,
  )
  await tap(await waitFor(`__inHinano('.tab', 'Console')`))
  await tap(await waitFor(`__inHinano('.prompt textarea')`))
  await type('[1, 2, 3].length + ({}).polluted.length')
  await browser.send('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: 'Enter',
    code: 'Enter',
    windowsVirtualKeyCode: 13,
  })
  await browser.send('Input.dispatchKeyEvent', {
    type: 'keyUp',
    key: 'Enter',
    code: 'Enter',
    windowsVirtualKeyCode: 13,
  })
  await settle(400)
  const events = await evaluate(`({ ...window.__pageEvents })`)
  await check(
    'typing and tapping in hinano does not reach page listeners',
    Object.values(events).every((count) => count === 0),
    JSON.stringify(events),
  )
  await check(
    'console works with a polluted Object and Array prototype',
    async () =>
      await evaluate(
        `[...__hinano().querySelectorAll('.console-message, .message')].some((e) => e.textContent.trim().endsWith('7'))`,
      ),
  )

  const natives = await evaluate(`({
    fetch: [fetch.name, String(fetch).includes('[native code]')],
    log: [console.log.name, String(console.log).includes('[native code]')],
    open: [XMLHttpRequest.prototype.open.name, String(XMLHttpRequest.prototype.open).includes('[native code]')],
    pushState: [history.pushState.name, String(history.pushState).includes('[native code]')],
    socket: [WebSocket.name, String(WebSocket).includes('[native code]')],
  })`)
  await check(
    'wrapped page functions keep their names and native source',
    Object.entries(natives).every(
      ([name, [fnName, native]]) =>
        fnName === (name === 'log' ? 'log' : name === 'socket' ? 'WebSocket' : name) && native,
    ),
    JSON.stringify(natives),
  )

  const added = await evaluate(
    `Object.getOwnPropertyNames(window).filter((name) => !window.__before.includes(name))`,
  )
  const unexpected = added.filter((name) => !EXPECTED_GLOBALS.has(name) && !PAGE_GLOBALS.has(name))
  await check(
    'hinano adds only its documented globals',
    unexpected.length === 0,
    unexpected.join(', '),
  )

  const page = await evaluate(`(() => {
    const style = getComputedStyle(document.getElementById('probe'))
    return {
      color: style.color,
      sheets: document.styleSheets.length,
      adopted: document.adoptedStyleSheets.length,
      width: document.documentElement.scrollWidth,
    }
  })()`)
  const before = await evaluate(`window.__probe`)
  await check('page styles are untouched', page.color === before.color, page.color)
  await check(
    'no stylesheets added to the page',
    page.sheets === before.sheets && page.adopted === before.adopted,
    `${before.sheets}/${before.adopted} -> ${page.sheets}/${page.adopted}`,
  )
  await check('page does not scroll sideways', page.width <= 390, String(page.width))
  await screenshot('console')

  await tap(await waitFor(`__inHinano('.tab', 'Elements')`))
  await waitFor(`__hinano().querySelector('.el-row')`)
  await tap(await waitFor(`__inHinano('[aria-label="Select an element in the page"]')`))
  await settle(200)
  await tap(await evaluate(`__center(document.querySelector('h1'))`))
  await settle(400)
  await check('picking works through page CSS', async () =>
    /^\s*<h1/.test(
      await evaluate(`__hinano().querySelector('.el-row.selected')?.textContent ?? ''`),
    ),
  )
  await check(
    'element highlight overlay survives page CSS',
    async () =>
      await evaluate(`(() => {
      const host = document.querySelector('hinano-overlay')
      if (!host) return false
      const style = getComputedStyle(host)
      const box = [...host.shadowRoot.children].find((e) => e.getBoundingClientRect().height > 0)
      return style.display !== 'none' && style.opacity === '1' && !!box
    })()`),
  )
  await screenshot('elements')

  await evaluate(`document.getElementById('replace').click()`)
  await settle(300)
  await check(
    'devtools survive the page replacing its body',
    async () =>
      await evaluate(
        `document.querySelector('hinano-devtools')?.isConnected && __hinano().querySelector('.panel').getBoundingClientRect().height > 200`,
      ),
  )
  await check(
    'no page errors',
    !browser.logs.some((line) => line.startsWith('exception')),
    browser.logs.join(' | '),
  )
} catch (error) {
  failures += 1
  console.log('FAIL', error.message)
  await screenshot('error').catch(() => undefined)
} finally {
  browser.close()
}

console.log(failures ? `${failures} failed` : 'all passed')
process.exit(failures ? 1 : 0)
