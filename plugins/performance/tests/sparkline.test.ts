import { describe, expect, it } from 'vitest'
import { pushSample, sparkline } from '../src/sparkline'

describe('sparkline', () => {
  it('draws the newest sample on the right edge', () => {
    expect(sparkline([0, 30, 60], 3, 100, 20, 60)).toBe('M0 20L50 10L100 0')
    expect(sparkline([30], 3, 100, 20, 60)).toBe('M100 10')
  })

  it('covers only the right part for a short history', () => {
    expect(sparkline([60, 60], 5, 100, 10, 60)).toBe('M75 0L100 0')
  })

  it('clamps values and closes the area', () => {
    expect(sparkline([-5, 120, Number.NaN], 3, 10, 10, 60, true)).toBe('M0 10L5 0L10 10V10H0Z')
  })

  it('keeps the last samples when given more than fit', () => {
    expect(sparkline([1, 2, 3, 4], 2, 10, 4, 4)).toBe('M0 1L10 0')
  })

  it('returns nothing without samples', () => {
    expect(sparkline([], 60, 100, 20, 60)).toBe('')
  })
})

describe('pushSample', () => {
  it('drops the oldest samples past the capacity', () => {
    const history: number[] = []
    for (let value = 1; value <= 5; value++) pushSample(history, value, 3)
    expect(history).toEqual([3, 4, 5])
  })
})
