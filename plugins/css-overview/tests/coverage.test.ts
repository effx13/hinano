import { afterEach, describe, expect, it, vi } from 'vitest'
import { createCoverage, rulesToCss } from '../src/coverage'
import type { Coverage, CoverageRule } from '../src/coverage'

let coverage: Coverage | undefined

afterEach(() => {
  coverage?.dispose()
  document.head.replaceChildren()
  document.body.replaceChildren()
})

const used = () =>
  Object.fromEntries(
    coverage!.sheets().flatMap((sheet) => sheet.rules.map((rule) => [rule.selector, rule.used])),
  )

const style = (css: string) => {
  const element = document.createElement('style')
  element.textContent = css
  document.head.append(element)
  return element
}

describe('createCoverage', () => {
  it('accumulates matches while the page changes and stops observing after', async () => {
    style('.a:hover { color: red } .b { color: red } .c { color: red }')
    document.body.innerHTML = '<p class="a"></p>'
    const p = document.querySelector('p')!
    coverage = createCoverage(document, () => {})
    coverage.start()
    await vi.waitFor(() => expect(used()).toEqual({ '.a:hover': true, '.b': false, '.c': false }))

    p.className = 'b'
    await vi.waitFor(() => expect(used()['.b']).toBe(true))
    p.className = ''
    await coverage.stop()
    expect(used()).toEqual({ '.a:hover': true, '.b': true, '.c': false })
    expect(coverage.recording()).toBe(false)
    const [sheet] = coverage.sheets()
    expect(sheet!.used).toBe(
      sheet!.rules.filter((rule) => rule.used).reduce((n, r) => n + r.bytes, 0),
    )
    expect(sheet!.total).toBeGreaterThan(sheet!.used)

    p.className = 'c'
    await new Promise((resolve) => setTimeout(resolve, 350))
    expect(used()['.c']).toBe(false)
  })

  it('picks up stylesheets added while recording and forgets on a new start', async () => {
    coverage = createCoverage(document, () => {})
    document.body.innerHTML = '<p class="a"></p>'
    coverage.start()
    await new Promise((resolve) => setTimeout(resolve, 20))
    style('.a { color: red }')
    await vi.waitFor(() => expect(used()).toEqual({ '.a': true }))
    document.body.replaceChildren()
    await coverage.stop()
    expect(used()).toEqual({ '.a': true })
    coverage.start()
    await coverage.stop()
    expect(used()).toEqual({ '.a': false })
  })

  it('only counts rules whose media query matches', async () => {
    style('@media (min-width: 1px) { p { color: red } } @media print { body { color: red } }')
    document.body.innerHTML = '<p></p>'
    coverage = createCoverage(document, () => {})
    coverage.start()
    await coverage.stop()
    expect(used()).toEqual({ p: true, body: false })
    expect(coverage.sheets()[0]!.rules[0]!.conditions).toEqual(['@media (min-width: 1px)'])
  })

  it('reads open shadow roots and leaves hinano out', async () => {
    const add = (name: string) => {
      const host = document.createElement(name)
      document.body.append(host)
      const root = host.attachShadow({ mode: 'open' })
      root.innerHTML = `<i class="in-${name}"></i>`
      const sheet = new CSSStyleSheet()
      sheet.replaceSync(`.in-${name} { color: red }`)
      root.adoptedStyleSheets = [sheet]
    }
    add('my-card')
    add('hinano-devtools')
    coverage = createCoverage(document, () => {})
    coverage.start()
    await coverage.stop()
    expect(used()).toEqual({ '.in-my-card': true })
  })
})

describe('rulesToCss', () => {
  const rule = (selector: string, conditions: string[] = [], bare = false): CoverageRule => ({
    selector,
    conditions,
    declarations: 'color: red; content: "a;b";',
    bare,
    bytes: 0,
    used: false,
  })

  it('wraps rules in their at-rules and shares blocks', () => {
    expect(
      rulesToCss([rule('a'), rule('b', ['@media x']), rule('c', ['@media x', '.p'], true)]),
    ).toBe(
      [
        'a {',
        '  color: red;',
        '  content: "a;b";',
        '}',
        '@media x {',
        '  b {',
        '    color: red;',
        '    content: "a;b";',
        '  }',
        '  .p {',
        '    color: red;',
        '    content: "a;b";',
        '  }',
        '}',
      ].join('\n'),
    )
  })
})
