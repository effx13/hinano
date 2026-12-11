import { afterEach, describe, expect, it } from 'vitest'
import { blend, contrastRatio, isLargeText, parseColor, toHex } from '../src/color'
import { scanOverview, unusedDeclarations } from '../src/overview'
import type { DeclarationStyle } from '../src/overview'
import { runSliced } from '../src/slice'

const BASE: DeclarationStyle = {
  display: 'block',
  position: 'static',
  top: 'auto',
  right: 'auto',
  bottom: 'auto',
  left: 'auto',
  width: '100px',
  height: '20px',
  verticalAlign: 'baseline',
  zIndex: 'auto',
  flexGrow: '0',
  flexBasis: 'auto',
  rowGap: 'normal',
  columnGap: 'normal',
  columnCount: 'auto',
  columnWidth: 'auto',
}

const unused = (style: Partial<DeclarationStyle>, parent = 'block', name = 'div') =>
  unusedDeclarations({ ...BASE, ...style }, parent, name).map(([, text]) => text)

describe('unusedDeclarations', () => {
  it('reports declarations without effect', () => {
    expect(unused({})).toEqual([])
    expect(unused({ top: '1px', left: '2px' })).toEqual(['top: 1px; left: 2px'])
    expect(unused({ display: 'inline' }, 'block', 'span')).toEqual(['width: 100px; height: 20px'])
    expect(unused({ verticalAlign: 'middle' })).toEqual(['vertical-align: middle'])
    expect(unused({ zIndex: '3' })).toEqual(['z-index: 3'])
    expect(unused({ flexGrow: '1' })).toEqual(['flex-grow: 1'])
    expect(unused({ rowGap: '4px' })).toEqual(['row-gap: 4px'])
  })

  it('leaves declarations alone that apply', () => {
    expect(unused({ position: 'relative', top: '1px', zIndex: '3' })).toEqual([])
    expect(unused({ display: 'inline' }, 'block', 'img')).toEqual([])
    expect(unused({ display: 'inline-block', verticalAlign: 'middle' })).toEqual([])
    expect(unused({ display: 'table-cell', verticalAlign: 'middle' })).toEqual([])
    expect(unused({ zIndex: '3', flexGrow: '1' }, 'flex')).toEqual([])
    expect(unused({ zIndex: '3' }, 'inline-grid')).toEqual([])
    expect(unused({ display: 'grid', rowGap: '4px' })).toEqual([])
    expect(unused({ columnCount: '2', columnGap: '4px' })).toEqual([])
  })
})

describe('colors', () => {
  it('parses computed colors', () => {
    expect(parseColor('rgb(255, 0, 10)')).toEqual({ r: 255, g: 0, b: 10, a: 1 })
    expect(parseColor('rgba(0, 0, 0, 0.5)')!.a).toBe(0.5)
    expect(parseColor('rgb(0 0 0 / 50%)')!.a).toBe(0.5)
    expect(parseColor('nonsense')).toBeUndefined()
  })

  it('computes contrast', () => {
    const black = { r: 0, g: 0, b: 0, a: 1 }
    const white = { r: 255, g: 255, b: 255, a: 1 }
    expect(contrastRatio(black, white)).toBeCloseTo(21)
    expect(contrastRatio(parseColor('rgb(118, 118, 118)')!, white)).toBeCloseTo(4.54, 2)
    expect(toHex(blend({ ...black, a: 0.5 }, white))).toBe('#808080')
    expect(toHex({ ...black, a: 0.5 })).toBe('#00000080')
    expect(isLargeText(24, 400)).toBe(true)
    expect(isLargeText(19, 700)).toBe(true)
    expect(isLargeText(19, 600)).toBe(false)
  })
})

describe('scanOverview', () => {
  afterEach(() => {
    document.head.replaceChildren()
    document.body.replaceChildren()
  })

  it('counts elements, rules, selectors and media queries, without hinano', () => {
    document.head.innerHTML = `<style>
      a, #x, .y, * { color: red }
      [z], a:hover { color: blue }
      @media (min-width: 1px) { b { color: red } }
      @media (min-width: 1px) { i { color: red } .y { color: blue } }
    </style>`
    document.body.innerHTML = '<a style="color: red"></a><hinano-devtools></hinano-devtools>'
    const progress = { done: 0, total: 0 }
    const work = scanOverview(document, progress)
    let step = work.next()
    while (!step.done) step = work.next()
    const counts = Object.fromEntries(step.value.summary)
    expect(counts).toMatchObject({
      Elements: document.querySelectorAll('*').length - 1,
      'Inline style elements': 1,
      'Style attributes': 1,
      'Style rules': 5,
      'Media queries': 2,
      'Type selectors': 3,
      'ID selectors': 1,
      'Class selectors': 1,
      'Universal selectors': 1,
      'Attribute selectors': 1,
      'Non-simple selectors': 1,
    })
    expect(step.value.media).toEqual([
      { query: '(min-width: 1px)', count: 2, sources: ['<style> 1'], matches: expect.any(Boolean) },
    ])
    expect(progress.done).toBe(progress.total)
  })
})

describe('color order', () => {
  it('lists colors from light to dark, like Chrome', () => {
    document.body.innerHTML = ['0, 0, 0', '255, 255, 255', '128, 128, 128', '0, 0, 0']
      .map((rgb) => `<p style="color: rgb(${rgb})">text</p>`)
      .join('')
    const rects = Element.prototype.getClientRects
    Element.prototype.getClientRects = () => [1] as unknown as DOMRectList
    try {
      const work = scanOverview(document, { done: 0, total: 0 })
      let step = work.next()
      while (!step.done) step = work.next()
      const { buckets } = step.value.colors.find(({ title }) => title === 'Text colors')!
      expect(buckets.map(({ label, elements }) => `${label} ${elements.length}`)).toEqual([
        '#FFFFFF 1',
        '#808080 1',
        '#000000 2',
      ])
    } finally {
      Element.prototype.getClientRects = rects
      document.body.replaceChildren()
    }
  })
})

describe('runSliced', () => {
  it('returns the result, yields in between and can be cancelled', async () => {
    function* work() {
      for (let index = 0; index < 5; index++) yield
      return 'done'
    }
    let slices = 0
    const options = { budget: -1, onSlice: () => void slices++ }
    expect(await runSliced(work(), options)).toBe('done')
    expect(slices).toBe(5)
    expect(await runSliced(work(), { ...options, cancelled: () => slices >= 7 })).toBeUndefined()
    expect(slices).toBe(7)
  })
})
