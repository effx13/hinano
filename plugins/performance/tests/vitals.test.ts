import { describe, expect, it } from 'vitest'
import type { Interaction } from '../src/vitals'
import { addInteraction, createCls, inp, MAX_INTERACTIONS, rate } from '../src/vitals'

describe('rate', () => {
  it('uses the standard thresholds with inclusive bounds', () => {
    expect(rate('LCP', 2500)).toBe('good')
    expect(rate('LCP', 2501)).toBe('needs-improvement')
    expect(rate('LCP', 4001)).toBe('poor')
    expect(rate('CLS', 0.1)).toBe('good')
    expect(rate('CLS', 0.25)).toBe('needs-improvement')
    expect(rate('CLS', 0.3)).toBe('poor')
    expect(rate('INP', 200)).toBe('good')
    expect(rate('INP', 600)).toBe('poor')
    expect(rate('FCP', 2000)).toBe('needs-improvement')
    expect(rate('TTFB', 1801)).toBe('poor')
  })
})

const shift = (value: number, startTime: number, hadRecentInput = false) => ({
  value,
  startTime,
  hadRecentInput,
})

describe('createCls', () => {
  it('sums shifts within a session window', () => {
    const cls = createCls()
    cls.add(shift(0.1, 0))
    cls.add(shift(0.1, 900))
    expect(cls.add(shift(0.1, 1800))).toBeCloseTo(0.3)
  })

  it('starts a new window after a 1 second gap and keeps the largest', () => {
    const cls = createCls()
    cls.add(shift(0.2, 0))
    cls.add(shift(0.05, 1500))
    expect(cls.add(shift(0.05, 2000))).toBeCloseTo(0.2)
    expect(cls.add(shift(0.15, 2500))).toBeCloseTo(0.25)
  })

  it('caps a window at 5 seconds', () => {
    const cls = createCls()
    let value = 0
    for (let time = 0; time <= 6000; time += 500) value = cls.add(shift(0.01, time))
    expect(value).toBeCloseTo(0.1)
  })

  it('ignores shifts after input', () => {
    const cls = createCls()
    expect(cls.add(shift(0.5, 0, true))).toBe(0)
  })
})

describe('INP', () => {
  it('keeps the longest duration per interaction and ignores non-interactions', () => {
    const longest: Interaction[] = []
    addInteraction(longest, 1, 50)
    addInteraction(longest, 1, 120)
    addInteraction(longest, 0, 900)
    addInteraction(longest, 2, 80)
    expect(longest).toEqual([
      { id: 1, duration: 120 },
      { id: 2, duration: 80 },
    ])
    expect(inp(longest, 2)).toBe(120)
  })

  it('keeps only the ten longest', () => {
    const longest: Interaction[] = []
    for (let id = 1; id <= 30; id++) addInteraction(longest, id, id * 10)
    expect(longest).toHaveLength(MAX_INTERACTIONS)
    expect(longest[0]).toEqual({ id: 30, duration: 300 })
    expect(longest[9]).toEqual({ id: 21, duration: 210 })
  })

  it('skips one of the slowest per 50 interactions', () => {
    const longest: Interaction[] = []
    for (let id = 1; id <= 10; id++) addInteraction(longest, id, id * 100)
    expect(inp(longest, 49)).toBe(1000)
    expect(inp(longest, 50)).toBe(900)
    expect(inp(longest, 120)).toBe(800)
    expect(inp(longest, 10_000)).toBe(100)
    expect(inp([], 0)).toBeUndefined()
  })
})
