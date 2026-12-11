import { describe, expect, it } from 'vitest'
import type { Interaction } from '../src/vitals'
import {
  addInteraction,
  createCls,
  inp,
  interactionSubparts,
  lcpSubparts,
  MAX_INTERACTIONS,
  mergeEvent,
  rate,
} from '../src/vitals'

describe('subparts', () => {
  it('split LCP into parts that add up to it', () => {
    expect(lcpSubparts(900, 200)).toEqual([
      ['Time to first byte', 200],
      ['Element render delay', 700],
    ])
    const values = (...args: Parameters<typeof lcpSubparts>) =>
      lcpSubparts(...args).map(([, v]) => v)
    const image = { startTime: 300, requestStart: 0, responseEnd: 800 }
    expect(values(1000, 200, image)).toEqual([200, 100, 500, 200])
    expect(values(1000, 200, image, 100)).toEqual([200, 0, 500, 300])
    expect(values(500, 200, image)).toEqual([200, 100, 200, 0])
    expect(values(1000, 200, { startTime: 50, requestStart: 60, responseEnd: 100 })).toEqual([
      200, 0, 0, 800,
    ])
  })

  it('split an interaction, whose slowest event counts', () => {
    const event = (startTime: number, duration: number, start: number, end: number) => ({
      startTime,
      duration,
      processingStart: start,
      processingEnd: end,
    })
    const down = mergeEvent(undefined, event(0, 16, 1, 2))
    const up = mergeEvent(down, event(100, 200, 110, 150))
    expect(interactionSubparts(up).map(([, value]) => value)).toEqual([10, 40, 150])
    expect(mergeEvent(up, event(400, 24, 401, 402))).toBe(up)
    const click = mergeEvent(up, event(101, 200, 150, 280))
    expect(interactionSubparts(click).map(([, value]) => value)).toEqual([10, 170, 21])
  })
})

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
