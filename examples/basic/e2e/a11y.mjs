// Accessibility and touch audit of every panel at a phone viewport, in light and dark themes:
// axe-core (WCAG 2.2 A/AA) inside hinano's shadow root, plus tap targets smaller than 24px
// (the WCAG 2.5.8 minimum, counting the label of a checkbox) and inputs whose text is small
// enough for iOS to zoom once they have focus.
// Usage: start `pnpm dev basic` (and `pnpm dev frameworks` for the framework panels), then
// `node examples/basic/e2e/a11y.mjs [--verbose]`.
import { mkdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { until } from '../../../scripts/chrome.mjs'
import { launch, PAGE_HELPERS } from '../../tanstack/e2e/cdp.mjs'

const require = createRequire(import.meta.url)
const axeSource = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8')
const verbose = process.argv.includes('--verbose')
const shots = process.env.SHOTS ?? join(tmpdir(), 'hinano-a11y-e2e')
mkdirSync(shots, { recursive: true })

const PAGES = [
  {
    url: process.env.BASIC ?? 'http://localhost:5300/',
    tabs: [
      'Console',
      'Elements',
      'Network',
      'Resources',
      'Sources',
      'Performance',
      'Issues',
      'Info',
      'Settings',
    ],
  },
  {
    url: process.env.BASIC ?? 'http://localhost:5300/',
    tabs: ['Sensors', 'Rendering', 'Animations'],
    load: true,
  },
  {
    url: `${process.env.FRAMEWORKS ?? 'http://localhost:5310'}/vue.html`,
    tabs: ['Vue'],
    optional: true,
  },
  {
    url: `${process.env.FRAMEWORKS ?? 'http://localhost:5310'}/graphql.html`,
    tabs: ['GraphQL'],
    optional: true,
  },
]

const AUDIT = `(async () => {
  const host = document.querySelector('hinano-devtools')
  const result = await axe.run(
    { include: [['hinano-devtools']] },
    { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'], resultTypes: ['violations'] },
  )
  const violations = result.violations
    .filter((v) => v.id !== 'region' && v.id !== 'landmark-one-main' && v.id !== 'page-has-heading-one')
    .map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.map((n) => n.target.flat().join(' ') + '  ' + n.html.slice(0, 120)) }))

  const visible = (el) => {
    const r = el.getBoundingClientRect()
    if (!r.width || !r.height || el.closest('[hidden]')) return false
    const view = el.closest('.view')
    return !view || !view.hidden
  }
  const interactive = [...host.shadowRoot.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button], [role=tab], [role=treeitem], [tabindex]:not([tabindex="-1"])')].filter(visible)
  const describe = (el) => el.localName + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\\s+/).join('.') : '') + (el.getAttribute('aria-label') ? '[' + el.getAttribute('aria-label') + ']' : '')
  const small = interactive
    .filter((el) => !['treeitem'].includes(el.getAttribute('role')))
    .map((el) => ({ el, r: (el.type === 'checkbox' && el.closest('label') || el).getBoundingClientRect() }))
    .filter(({ r }) => r.width < 24 || r.height < 24)
    .map(({ el, r }) => describe(el) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height))
  const zoom = [...host.shadowRoot.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=range]), textarea, select')]
    .filter(visible)
    .map((el) => {
      el.focus()
      const size = getComputedStyle(el).fontSize
      el.blur()
      return { el, size }
    })
    .filter(({ size }) => parseFloat(size) < 16)
    .map(({ el, size }) => describe(el) + ' ' + size)
  return { violations, small: [...new Set(small)], zoom: [...new Set(zoom)] }
})()`

const count = ({ violations, small, zoom }) => violations.length + small.length + zoom.length

let failures = 0
const browser = await launch({ shots })
const { evaluate, tap, waitFor, screenshot, settle } = browser

const findTab = (label) =>
  `__center([...__hinano().querySelectorAll('.tab')].find((e) => e.textContent.trim().startsWith('${label}')))`

async function openTab(label) {
  let tab = await waitFor(findTab(label))
  for (let i = 0; i < 8 && (tab[0] < 8 || tab[0] > 330); i++) {
    const bar = await evaluate(`__inHinano('.tab')`)
    await browser.swipe([300, bar[1]], [tab[0] > 330 ? -200 : 200, 0])
    tab = await evaluate(findTab(label))
  }
  await tap(tab)
  await settle(700)
}

try {
  for (const page of PAGES) {
    try {
      await browser.goto(page.url)
    } catch (error) {
      if (page.optional) {
        console.log(`SKIP ${page.url} (${error.message})`)
        continue
      }
      throw error
    }
    await evaluate(PAGE_HELPERS)
    await evaluate(axeSource)
    const plugin = page.tabs[0].toLowerCase()
    if (page.load) {
      await waitFor(`Hinano.get()`)
      const ids = JSON.stringify(page.tabs.map((tab) => tab.toLowerCase()))
      await evaluate(`Promise.all(${ids}.map((id) => Hinano.get().plugins.load(id)))`)
    }
    if (page.optional || page.load)
      await waitFor(`Hinano.get() && Hinano.get().plugins.isLoaded('${plugin}')`)
    await waitFor(`Hinano.get() && __hinano().querySelector('.launcher, .tab')`)
    const launcher = await evaluate(`__inHinano('.launcher')`)
    if (launcher && !(await evaluate(`__hinano().querySelector('.panel')`))) await tap(launcher)

    for (const theme of ['light', 'dark']) {
      await browser.send('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-color-scheme', value: theme }],
      })
      for (const label of page.tabs) {
        await openTab(label)
        // A panel that is still loading or fading in can look broken for a moment.
        let audit
        await until(async () => count((audit = await evaluate(AUDIT))) === 0, 5000)
        const { violations, small, zoom } = audit
        const problems = count(audit)
        failures += problems
        console.log(
          `${problems ? 'FAIL' : 'PASS'} ${label} (${theme}): ${violations.length} axe, ${small.length} small targets, ${zoom.length} zooming inputs`,
        )
        for (const v of violations) {
          console.log(`  axe ${v.id} [${v.impact}] ${v.help}`)
          for (const node of v.nodes.slice(0, verbose ? 20 : 3)) console.log(`    ${node}`)
        }
        for (const item of small.slice(0, verbose ? 50 : 6)) console.log(`  small ${item}`)
        for (const item of zoom) console.log(`  zoom ${item}`)
        await screenshot(`${label.toLowerCase()}-${theme}`)
      }
    }
  }
} finally {
  browser.close()
}

console.log(failures ? `${failures} problems` : 'all passed')
process.exit(failures ? 1 : 0)
