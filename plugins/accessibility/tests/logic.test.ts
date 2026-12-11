import { afterEach, describe, expect, it, vi } from 'vitest'
import { describeTabStops, runAudit, targetText } from '../src/axe'
import type { Axe } from '../src/axe'
import { collectOutline } from '../src/outline'
import { createTabOrderOverlay } from '../src/overlay'
import { arrange, countNodes, reportOf, standardOf } from '../src/results'
import type { AuditRule, Impact } from '../src/results'
import { collectTabOrder } from '../src/tab-order'

const rule = (id: string, impact: Impact | undefined, count: number, tags = ['wcag2a']) =>
  ({
    id,
    impact,
    tags,
    help: id,
    description: '',
    helpUrl: '',
    nodes: Array.from({ length: count }, () => ({
      element: undefined,
      selector: id,
      html: '',
      summary: '',
    })),
  }) satisfies AuditRule

afterEach(() => {
  vi.useRealTimers()
  document.body.replaceChildren()
})

describe('results', () => {
  const rules = [
    rule('none', undefined, 9),
    rule('minor', 'minor', 1),
    rule('few', 'critical', 1),
    rule('best', 'serious', 4, ['best-practice']),
    rule('many', 'critical', 3),
  ]

  it('sorts by impact, then by count', () => {
    expect(arrange(rules, true).map((item) => item.id)).toEqual([
      'many',
      'few',
      'best',
      'minor',
      'none',
    ])
  })

  it('leaves best practices out unless asked', () => {
    expect(arrange(rules, false).map((item) => item.id)).not.toContain('best')
  })

  it('counts elements', () => {
    expect(countNodes(rules)).toBe(18)
    expect(countNodes(rules, 'critical')).toBe(4)
    expect(countNodes(rules, 'moderate')).toBe(0)
  })

  it('names the standard', () => {
    expect(standardOf(rule('a', 'minor', 1, ['cat.color', 'wcag2aa', 'wcag143']))).toBe(
      'WCAG 1.4.3 (AA)',
    )
    expect(standardOf(rule('a', 'minor', 1, ['wcag22aa', 'wcag258']))).toBe('WCAG 2.5.8 (AA)')
    expect(standardOf(rule('a', 'minor', 1, ['wcag2a', 'wcag412', 'wcag1410']))).toBe(
      'WCAG 4.1.2, 1.4.10 (A)',
    )
    expect(standardOf(rule('a', 'minor', 1, ['best-practice']))).toBe('Best practice')
  })
})

const fakeAxe: Axe = {
  run: async () => ({ violations: [], incomplete: [], passes: [] }),
  frameMessenger: () => {},
  setup: () => {},
  teardown: () => {},
  commons: {
    aria: { getRole: (element) => element.tagName },
    text: {
      accessibleText(element) {
        if (element.localName === 'a') throw new Error('not in the tree')
        return ` ${element.textContent} `
      },
    },
  },
}

describe('reportOf', () => {
  it('writes the results as Markdown', () => {
    const failing = rule('image-alt', 'critical', 3, ['wcag2a', 'wcag111'])
    const text = reportOf('https://example.com/', [failing], [], 2)
    expect(text).toContain('# Accessibility report\n\nhttps://example.com/\n\n## Issues (3)')
    expect(text).toContain('image-alt, critical, WCAG 1.1.1 (A).')
    expect(text.match(/^- `/gm)).toHaveLength(2)
    expect(text).toContain('- 1 more')
    expect(text).not.toContain('Needs review')
    expect(reportOf('x', [], [])).toContain('No issues found.')
  })
})

describe('runAudit', () => {
  it('stays out of frames and maps the results', async () => {
    document.body.innerHTML = '<img>'
    const image = document.querySelector('img')!
    const run = vi.fn<Axe['run']>(async () => ({
      violations: [
        {
          ...rule('image-alt', 'critical', 0),
          nodes: [{ element: image, target: ['img'], html: '<img>', failureSummary: 'Fix it' }],
        },
      ],
      incomplete: [{ ...rule('color', undefined, 0), impact: null, nodes: [] }],
      passes: [{}, {}],
    }))
    const audit = await runAudit({ ...fakeAxe, run }, document)

    expect(run.mock.calls[0]![0]).toEqual({ include: [document] })
    expect(run.mock.calls[0]![1]).toMatchObject({ iframes: false, preload: false })
    expect(audit.violations[0]!.nodes[0]).toEqual({
      element: image,
      selector: 'img',
      html: '<img>',
      summary: 'Fix it',
    })
    expect(audit.incomplete[0]!.impact).toBeUndefined()
    expect(audit.passed).toBe(2)
  })

  it('reads the role and name of tab stops and always cleans up', () => {
    document.body.innerHTML = '<button>Save  all</button><a href="#">x</a><i></i>'
    const stops = Array.from(document.querySelectorAll('button,a'))
    const [save, link] = stops
    const teardown = vi.fn<() => void>()
    expect(describeTabStops({ ...fakeAxe, teardown }, document, stops)).toEqual([
      { element: save, role: 'BUTTON', name: 'Save all' },
      { element: link, role: 'a', name: '' },
    ])
    const setup = () => {
      throw new Error('busy')
    }
    expect(describeTabStops({ ...fakeAxe, setup, teardown }, document, stops)).toEqual([])
    expect(teardown).toHaveBeenCalledTimes(2)
  })

  it('writes shadow paths', () => {
    expect(targetText(['#a'])).toBe('#a')
    expect(targetText([['my-app', 'button']])).toBe('my-app >>> button')
  })
})

describe('collectOutline', () => {
  const outline = (html: string) => {
    document.body.innerHTML = html
    return collectOutline(document).map(({ type, name, problem }) =>
      [type, name, problem].filter(Boolean).join('|'),
    )
  }

  it('lists headings and flags skipped levels and empty ones', () => {
    expect(
      outline(
        '<h1>A <b>b</b></h1><h3>C</h3><div role="heading" aria-level="4">D</div><h2></h2><h2><img alt="Logo"></h2><h2 role="presentation">x</h2><h2 hidden>y</h2>',
      ),
    ).toEqual(['h1|A b', 'h3|C|Skips from h1 to h3', 'h4|D', 'h2|Empty heading', 'h2|Logo'])
  })

  it('lists landmarks the way browsers expose them', () => {
    expect(
      outline(
        '<header></header><nav aria-label="Main"></nav><main><header></header><section></section><section aria-labelledby="t"><p id="t">Intro</p></section></main><form></form><div role="search"></div><main></main><footer role="presentation"></footer><hinano-devtools><nav></nav></hinano-devtools>',
      ),
    ).toEqual([
      'banner',
      'navigation|Main',
      'main',
      'region|Intro',
      'search',
      'main|More than one main',
    ])
  })
})

describe('collectTabOrder', () => {
  const order = (html: string) => {
    document.body.innerHTML = html
    return collectTabOrder(document, () => true).map((element) => element.id)
  }

  it('puts positive tabindex first and skips what cannot be tabbed to', () => {
    expect(
      order(
        '<a id="a" href="#">a</a><a id="no">x</a><button id="b" tabindex="2"></button><button id="off" disabled></button><input id="c" tabindex="1"><div id="d" tabindex="0"></div><div id="neg" tabindex="-1"></div><div inert><button id="inert"></button></div><hinano-devtools><button id="own"></button></hinano-devtools>',
      ),
    ).toEqual(['c', 'b', 'a', 'd'])
  })

  it('takes one radio per group', () => {
    expect(
      order(
        '<input type="radio" name="x" id="x1"><input type="radio" name="x" id="x2" checked><input type="radio" name="y" id="y1"><input type="radio" name="y" id="y2">',
      ),
    ).toEqual(['x2', 'y1'])
  })

  it('orders a shadow root on its own', () => {
    document.body.innerHTML = '<div id="host"></div><button id="after"></button>'
    document.getElementById('host')!.attachShadow({ mode: 'open' }).innerHTML =
      '<button id="s1"></button><button id="s2" tabindex="5"></button>'
    expect(collectTabOrder(document, () => true).map((element) => element.id)).toEqual([
      's2',
      's1',
      'after',
    ])
  })
})

describe('createTabOrderOverlay', () => {
  it('adds one click-through host while on and removes everything after', () => {
    vi.useFakeTimers()
    const onCount = vi.fn<(count: number) => void>()
    const overlay = createTabOrderOverlay(document, onCount)
    overlay.toggle(true)
    overlay.toggle(true)
    expect(document.querySelectorAll('hinano-accessibility')).toHaveLength(1)
    expect(onCount).toHaveBeenCalledWith(0)
    overlay.dispose()
    expect(document.querySelector('hinano-accessibility')).toBeNull()
    expect(vi.getTimerCount()).toBe(0)
  })
})
