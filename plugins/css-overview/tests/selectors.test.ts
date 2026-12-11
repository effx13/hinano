import { afterEach, describe, expect, it } from 'vitest'
import {
  matches,
  nestSelector,
  probesOf,
  relaxSelector,
  selectorKind,
  splitTop,
} from '../src/selectors'

afterEach(() => document.body.replaceChildren())

describe('splitTop', () => {
  it('ignores separators in strings, brackets and escapes', () => {
    expect(splitTop('a, :is(b, c), [d="e,f"], g\\,h', ',')).toEqual([
      'a',
      ':is(b, c)',
      '[d="e,f"]',
      'g\\,h',
    ])
    expect(splitTop('a: url(data:x;y); b: ";";', ';')).toEqual(['a: url(data:x;y)', 'b: ";"'])
  })
})

describe('selectorKind', () => {
  it.each([
    ['div', 'type'],
    ['my-tag', 'type'],
    ['#a', 'id'],
    ['.b', 'class'],
    ['.md\\:flex', 'class'],
    ['*', 'universal'],
    ['[a="b c"]', 'attribute'],
    ['a.b', 'complex'],
    ['a:hover', 'complex'],
    ['a > b', 'complex'],
  ])('%s is %s', (selector, kind) => expect(selectorKind(selector)).toBe(kind))
})

describe('relaxSelector', () => {
  it.each([
    ['a:hover', 'a'],
    ['a::before', 'a'],
    ['a:before', 'a'],
    ['::selection', '*'],
    ['.menu > :hover', '.menu > *'],
    ['a ::after', 'a *'],
    ['a:not(:focus)', 'a'],
    ['a:not(.b)', 'a:not(.b)'],
    ['a:not(.b, .c:hover)', 'a'],
    ['li:nth-child(2n + 1):hover', 'li:nth-child(2n + 1)'],
    [':is(a:hover, b::after) c', ':is(a, b) c'],
    ['a:has(> b:checked)', 'a:has(> b)'],
    ['input[value=":hover"]:focus', 'input[value=":hover"]'],
    ['.hover\\:red:hover', '.hover\\:red'],
    ['a~b+c', 'a ~ b + c'],
    [':root', ':root'],
    ['p:first-line', 'p'],
    ['p:first-child', 'p:first-child'],
    ['.\\31 0 a', '.\\31 0 a'],
  ])('%s becomes %s', (from, to) => expect(relaxSelector(from)).toBe(to))
})

describe('nestSelector', () => {
  it('replaces & and adds the parent where it is missing', () => {
    expect(nestSelector('.a, .b', '&.c, .d, > e, [x="&"]')).toBe(
      ':is(.a, .b).c, :is(.a, .b) .d, :is(.a, .b) > e, :is(.a, .b) [x="&"]',
    )
    expect(nestSelector('.a', ':not(&) b')).toBe(':not(:is(.a)) b')
  })
})

describe('matches', () => {
  it('ignores hinano and never reports a selector it cannot look up as unused', () => {
    const host = document.createElement('hinano-devtools')
    host.className = 'only'
    document.body.append(host)
    const find = (selector: string) => matches({ kind: 'query', selector }, document)
    expect(find('.only')).toBe(false)
    const other = document.createElement('p')
    other.className = 'only'
    document.body.append(other)
    expect(find('.only')).toBe(true)
    expect(find('::::')).toBe(true)
  })

  it('handles :host and ::slotted in shadow roots', () => {
    const host = document.createElement('div')
    host.className = 'open'
    host.innerHTML = '<b></b>'
    document.body.append(host)
    const root = host.attachShadow({ mode: 'open' })
    root.innerHTML = '<i></i>'
    const find = (list: string) => probesOf(list, true).some((probe) => matches(probe, root))
    expect(find(':host')).toBe(true)
    expect(find(':host(.open:hover)::before')).toBe(true)
    expect(find(':host(.closed)')).toBe(false)
    expect(find(':host(.open) > i')).toBe(true)
    expect(find(':host u')).toBe(false)
    expect(find('::slotted(b)')).toBe(true)
    expect(find('slot::slotted(u)')).toBe(false)
  })
})
