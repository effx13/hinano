import { describe, expect, it } from 'vitest'
import { contextLines } from '../src/context'
import { createPattern, isRisky, LIMITS, newScan, parseQuery, scan } from '../src/scan'
import type { ScanLimits } from '../src/scan'

function find(text: string, query: string, regex = false, limits: ScanLimits = LIMITS) {
  const state = newScan()
  expect(
    scan(text, createPattern(query, { matchCase: true, regex }), state, limits, Infinity),
  ).toBe(true)
  return state
}

describe('createPattern', () => {
  it('takes special characters literally unless asked for a regular expression', () => {
    expect(find('a.b axb', 'a.b').count).toBe(1)
    expect(find('a.b axb', 'a.b', true).count).toBe(2)
    expect(find('f(x) /y/ [z]', '/y/').count).toBe(1)
  })

  it('ignores case unless told not to', () => {
    expect(createPattern('A', { matchCase: false, regex: false }).test('a')).toBe(true)
    expect(createPattern('A', { matchCase: true, regex: false }).test('a')).toBe(false)
  })

  it('throws for an invalid regular expression', () => {
    expect(() => createPattern('(', { matchCase: false, regex: true })).toThrow(SyntaxError)
  })
})

describe('scan', () => {
  it('reports line, column and offset', () => {
    const { matches } = find('one\r\n  two one\n\none', 'one')
    expect(matches.map(({ line, column, offset }) => [line, column, offset])).toEqual([
      [1, 0, 0],
      [2, 6, 11],
      [4, 0, 16],
    ])
    expect(matches[1]).toMatchObject({ before: 'two ', hit: 'one', after: '' })
  })

  it('anchors to lines and never matches across them', () => {
    expect(find('ab\r\nab', 'b$', true).count).toBe(2)
    expect(find('a\nb', 'a\\sb', true).count).toBe(0)
  })

  it('ignores empty matches', () => {
    expect(find('abc', 'x*', true).count).toBe(0)
    expect(find('axxb', 'x*', true).count).toBe(1)
  })

  it('trims around a match in a long line', () => {
    const { matches } = find(`${'a'.repeat(5000)}needle${'b'.repeat(5000)}`, 'needle')
    expect(matches[0]!.before).toBe(`…${'a'.repeat(24)}`)
    expect(matches[0]!.after).toHaveLength(120)
    expect(matches[0]!.column).toBe(5000)
  })

  it('keeps and counts matches up to the limits', () => {
    const state = find('a'.repeat(50), 'a', false, { kept: 5, counted: 20, segment: Infinity })
    expect(state.matches).toHaveLength(5)
    expect(state.count).toBe(20)
  })

  it('finds the same matches when interrupted all the time', () => {
    const text = `${'ab'.repeat(400)}\n${'c'.repeat(6000)}ab\n${'x\n'.repeat(600)}ab`
    const pattern = createPattern('ab', { matchCase: true, regex: false })
    const state = newScan()
    let slices = 0
    while (!scan(text, pattern, state, LIMITS, 0)) slices++
    expect(slices).toBeGreaterThan(5)
    expect(state.matches).toEqual(find(text, 'ab').matches)
  })

  it('splits long lines into segments', () => {
    const text = `${'x'.repeat(25)}a${'x'.repeat(10)}a\na`
    const limits = { ...LIMITS, segment: 10 }
    expect(find(text, 'a', false, limits).matches).toEqual(find(text, 'a').matches)
  })

  it('runs from its source text alone', () => {
    const copy = new Function(`return ${scan}`)() as typeof scan
    const state = newScan()
    copy('x a', /a/g, state, LIMITS, Infinity)
    expect(state.count).toBe(1)
  })
})

describe('isRisky', () => {
  it.each([
    '((a+))+$',
    '((a+)b?)+$',
    '(a+){30}$',
    '(((a+)))*',
    '(a+)+$',
    '(\\w*)*x',
    '(a|aa)+',
    '(?:x{1,}y?)*',
    '((ab)*)+',
    '(a+){2,}',
  ])('refuses %s', (source) => expect(isRisky(source)).toBe(true))
  it.each(['a+b*', '(abc)+', '[(+]+', '\\(a+\\)+', 'foo(bar|baz)'])('allows %s', (source) =>
    expect(isRisky(source)).toBe(false),
  )
})

describe('contextLines', () => {
  it('returns the lines around a match', () => {
    const text = 'a\n\nb needle c\nd'
    const { matches } = find(text, 'needle')
    expect(contextLines(text, matches[0]!)).toEqual([
      { number: 1, before: 'a', hit: '', after: '' },
      { number: 2, before: '', hit: '', after: '' },
      { number: 3, before: 'b ', hit: 'needle', after: ' c' },
      { number: 4, before: 'd', hit: '', after: '' },
    ])
  })

  it('keeps a blank first line and cuts long lines', () => {
    const text = `\n${'x'.repeat(9000)}needle${'y'.repeat(9000)}`
    const lines = contextLines(text, find(text, 'needle').matches[0]!)
    expect(lines[0]).toMatchObject({ number: 1, before: '' })
    expect(lines[1]!.before).toHaveLength(1501)
    expect(lines[1]!.after).toHaveLength(1501)
  })
})

it('takes file filters out of a query', () => {
  const { text, accepts } = parseQuery('file:app -file:"vendor x" to do')
  expect(text).toBe('to do')
  expect(accepts('https://a.test/App.js', 'App.js')).toBe(true)
  expect(accepts('https://a.test/app/vendor x.js')).toBe(false)
  expect(accepts('https://a.test/main.js')).toBe(false)
  expect(parseQuery(' profile:x ').text).toBe(' profile:x ')
  expect(parseQuery('file:x').text).toBe('')
})
