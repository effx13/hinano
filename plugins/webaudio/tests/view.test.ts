import { describe, expect, it } from 'vitest'
import { explain, formatDb, formatLatency, formatNumber, isIos, measure } from '../src/describe'
import type { Situation } from '../src/describe'
import type { Graph } from '../src/tracker'
import { buildRows } from '../src/tree'

function graph(count: number, ...links: Array<[number, number, string?]>): Graph {
  return {
    nodes: Array.from({ length: count }, (_, id) => ({
      id,
      kind: 'Gain',
      node: undefined,
      source: undefined,
    })),
    links: links.map(([from, to, param]) => ({ from, to, param, output: 0, input: 0 })),
    dropped: 0,
  }
}

const draw = (value: Graph) =>
  buildRows(value).map(
    (row) =>
      `${row.loose ? '?' : ''}${' '.repeat(row.depth)}${row.param ? `${row.param}=` : ''}${row.id}${row.repeat ? `(${row.repeat})` : ''}`,
  )

describe('buildRows', () => {
  it('nests inputs under what they feed', () => {
    expect(draw(graph(4, [1, 2], [2, 0], [3, 2, 'gain']))).toEqual(['0', ' 2', '  1', '  gain=3'])
  })

  it('lists a fan-out once in full', () => {
    expect(draw(graph(5, [1, 2], [2, 0], [2, 3], [3, 0], [4, 1]))).toEqual([
      '0',
      ' 2',
      '  1',
      '   4',
      ' 3',
      '  2(seen)',
    ])
  })

  it('marks feedback loops', () => {
    expect(draw(graph(3, [1, 0], [1, 2], [2, 1]))).toEqual(['0', ' 1', '  2', '   1(loop)'])
  })

  it('lists what does not reach the destination, also a loop on its own', () => {
    expect(draw(graph(5, [1, 2], [3, 4], [4, 3]))).toEqual([
      '0',
      '?2',
      '? 1',
      '?3',
      '? 4',
      '?  3(loop)',
    ])
  })

  it('folds several connections between the same nodes into one row', () => {
    expect(draw(graph(2, [1, 0], [1, 0]))).toEqual(['0', ' 1'])
  })

  it('survives very long chains', () => {
    const links = Array.from({ length: 20_000 }, (_, i): [number, number] => [i + 1, i])
    expect(buildRows(graph(20_001, ...links))).toHaveLength(20_001)
  })
})

describe('explain', () => {
  const base: Situation = {
    state: 'running',
    offline: false,
    suspendedBy: undefined,
    ios: false,
    stuck: false,
  }

  it('has nothing to say about a healthy or offline context', () => {
    expect(explain(base)).toBe('')
    expect(explain({ ...base, state: 'suspended', offline: true })).toBe('')
  })

  it('tells autoplay blocking from a deliberate suspend', () => {
    expect(explain({ ...base, state: 'suspended' })).toContain('block audio')
    expect(explain({ ...base, state: 'suspended', suspendedBy: 'page' })).toContain('suspend()')
    expect(explain({ ...base, state: 'suspended', suspendedBy: 'devtools' })).toContain('panel')
  })

  it('covers the iOS cases', () => {
    expect(explain({ ...base, state: 'interrupted' })).toContain('resume()')
    expect(explain({ ...base, ios: true })).toContain('silent switch')
  })

  it('notices a clock that stands still', () => {
    expect(explain({ ...base, stuck: true })).toContain('clock')
  })
})

describe('formatting', () => {
  it('formats numbers, latencies and levels', () => {
    expect(formatNumber(0.1 + 0.2)).toBe('0.3')
    expect(formatNumber(-3.4028234663852886e38)).toBe('−∞')
    expect(formatLatency(0.01066)).toBe('10.7 ms')
    expect(formatLatency(undefined)).toBe('–')
    expect(formatDb(-Infinity)).toBe('silent')
    expect(formatDb(-6.02)).toBe('−6.0 dB')
  })

  it('measures samples', () => {
    expect(measure([0, 0]).peak).toBe(-Infinity)
    expect(measure([1, -1, 1]).rms).toBeCloseTo(0)
    expect(measure([0.5, -0.25]).peak).toBeCloseTo(-6.02, 1)
  })

  it('detects iOS, also an iPad that says it is a Mac', () => {
    expect(isIos({ userAgent: 'iPhone', maxTouchPoints: 5 })).toBe(true)
    expect(isIos({ userAgent: 'Macintosh', maxTouchPoints: 5 })).toBe(true)
    expect(isIos({ userAgent: 'Macintosh', maxTouchPoints: 0 })).toBe(false)
    expect(isIos({ userAgent: 'Android', maxTouchPoints: 5 })).toBe(false)
  })
})
