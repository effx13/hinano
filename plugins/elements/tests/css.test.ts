import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CSSProperty } from '@hinano/protocol'
import { findWinners, isInherited, isOverridden } from '../src/cascade'
import type { Block } from '../src/cascade'
import { createStyles, parseDeclarations, specificity } from '../src/page/css'

afterEach(() => {
  vi.unstubAllGlobals()
  document.head.innerHTML = ''
  document.body.innerHTML = ''
})

function page(css: string, html: string) {
  document.head.innerHTML = `<style>${css}</style>`
  document.body.innerHTML = html
  const styles = createStyles()
  const element = document.querySelector('#it') as HTMLElement
  return { styles, element, matched: () => styles.matched(element, () => 1) }
}

describe('parseDeclarations', () => {
  it('reads commented declarations as disabled ones', () => {
    expect(parseDeclarations('/* color: red */;\nmargin: 0; /* top: 1px; */ left: 2px')).toEqual([
      { name: 'color', value: 'red', disabled: true },
      { name: 'margin', value: '0' },
      { name: 'top', value: '1px', disabled: true },
      { name: 'left', value: '2px' },
    ])
  })

  it('leaves comment marks in strings alone', () => {
    expect(parseDeclarations('content: "/* a; b */"; color: red')).toEqual([
      { name: 'content', value: '"/* a; b */"' },
      { name: 'color', value: 'red' },
    ])
  })
})

describe('specificity', () => {
  it('takes the most specific argument of :is, :not and :has', () => {
    expect(specificity(':is(.a, #b, p)')).toBe(specificity('#b'))
    expect(specificity('a:not(.b .c)')).toBe(specificity('a .b .c'))
    expect(specificity(':where(.a) :nth-child(2n+1)')).toBe(100)
    expect(specificity('p::before')).toBe(2)
    expect(specificity(':where(:not(.a))')).toBe(0)
    expect(specificity('.a :where(p):not(:where([class~="x"],[class~="x"] *))')).toBe(100)
  })
})

describe('createStyles', () => {
  it('edits, disables and restores the declarations of a rule', () => {
    const { styles, matched } = page('.a { color: red; margin: 0px }', '<p id="it" class="a"></p>')
    const rule = (document.styleSheets[0]!.cssRules[0] as CSSStyleRule).style
    const edit = (text: string) =>
      styles.setTexts([{ ...matched().matchedCSSRules[0]!.style!, text }])

    edit('/* color: red */; margin: 0px; padding: 4px')
    expect(rule.color).toBe('')
    expect(rule.getPropertyValue('padding-top')).toBe('4px')
    expect(matched().matchedCSSRules[0]!.properties[0]).toEqual({
      name: 'color',
      value: 'red',
      disabled: true,
    })

    edit('color: blue !important; color: green')
    expect(rule.color).toBe('blue')
    expect(rule.getPropertyValue('padding-top')).toBe('')

    rule.color = 'pink'
    expect(matched().matchedCSSRules[0]!.properties).toContainEqual({
      name: 'color',
      value: 'pink',
    })
  })

  it('rejects a rule it has not handed out', () => {
    const range = { startLine: 9, startColumn: 0, endLine: 9, endColumn: 0 }
    expect(() => createStyles().setTexts([{ styleSheetId: '1', range, text: '' }])).toThrow(
      'no longer available',
    )
  })

  it('lists ancestors nearest first', () => {
    const { matched } = page(
      'div { color: red } body { color: blue }',
      '<div><p id="it"></p></div>',
    )
    expect(
      matched().inherited!.map((item) => item.matchedCSSRules.map((rule) => rule.selector)),
    ).toEqual([['div'], ['body'], []])
  })
})

const longhands = ({ name }: CSSProperty) =>
  name === 'margin' ? ['margin-top', 'margin-left'] : [name]
const block = (text: string, rest: Partial<Block> = {}): Block => ({
  properties: parseDeclarations(text),
  level: 0,
  ...rest,
})
const overridden = (blocks: Block[]) => {
  const winners = findWinners(blocks, longhands)
  return blocks.map((item) =>
    item.properties
      .filter((property) => isOverridden(winners, item, property))
      .map(({ name }) => name),
  )
}

describe('findWinners', () => {
  it('keeps a shorthand while one of its longhands wins', () => {
    const rules = [block('margin-top: 1px', { layer: 0 }), block('margin: 0', { layer: 0 })]
    expect(overridden(rules)).toEqual([[], []])
    expect(overridden([block('margin-top: 1px; margin-left: 1px'), rules[1]!])).toEqual([
      [],
      ['margin'],
    ])
  })

  it('lets important declarations win, the lowest layer first', () => {
    expect(
      overridden([
        block('color: a'),
        block('color: b !important', { layer: 0 }),
        block('color: c !important', { layer: 1 }),
      ]),
    ).toEqual([['color'], ['color'], []])
    expect(
      overridden([block('color: a !important'), block('color: b !important', { layer: 1 })]),
    ).toEqual([[], ['color']])
  })

  it('keeps the last declaration of a block and ignores disabled and invalid ones', () => {
    vi.stubGlobal('CSS', { supports: (_: string, value: string) => value !== 'nope' })
    expect(
      overridden([block('top: 1px; top: 2px; /* left: 0 */; right: nope'), block('right: 0')]),
    ).toEqual([['top'], []])
  })

  it('never lets an ancestor or a pseudo-element beat the node', () => {
    expect(
      overridden([
        block('color: a'),
        block('color: b', { pseudo: 'before' }),
        block('color: c !important; top: 0', { level: 1 }),
      ]),
    ).toEqual([[], [], ['color', 'top']])
  })

  it('knows inherited properties', () => {
    const inherited = ['--x', 'color', 'font-size', 'line-height', 'text-align', 'white-space']
    const own = ['margin', 'text-decoration', 'text-overflow', 'border-color', 'line-clamp']
    expect(inherited.every(isInherited)).toBe(true)
    expect(own.some(isInherited)).toBe(false)
  })
})
