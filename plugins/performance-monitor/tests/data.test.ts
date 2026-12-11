import { afterEach, describe, expect, it } from 'vitest'
import { countShadowElements, createElementCounter } from '../src/dom'
import { graphLines } from '../src/graph'
import { latest, METRICS, range, scaleMax } from '../src/metrics'
import { busyPercent, countFrames, HISTORY, push } from '../src/monitor'

afterEach(() => {
  document.body.replaceChildren()
  for (const host of document.querySelectorAll('hinano-devtools')) host.remove()
})

describe('history', () => {
  it('keeps the newest samples', () => {
    const values: number[] = []
    for (let index = 0; index < HISTORY + 5; index++) push(values, index)
    expect(values).toHaveLength(HISTORY)
    expect(values[0]).toBe(5)
    push(values, 9, 3)
    expect(values.slice(-3)).toEqual([9, 9, 9])
    expect(values).toHaveLength(HISTORY)
  })

  it('ignores gaps', () => {
    expect(range([3, NaN, 1, 7])).toEqual({ min: 1, max: 7 })
    expect(range([NaN])).toBeUndefined()
    expect(latest([4, NaN])).toBe(4)
    expect(latest([])).toBeUndefined()
  })
})

it('limits the busy share to 0-100%', () => {
  expect(busyPercent(250, 1000)).toBe(25)
  expect(busyPercent(1500, 1000)).toBe(100)
  expect(busyPercent(1, 0)).toBe(0)
})

it('formats every metric', () => {
  const text = Object.fromEntries(METRICS.map((metric) => [metric.id, metric.format(12.34)]))
  expect(text).toMatchObject({ fps: '12', busy: '12%', transfer: '12 B', shifts: '12.340' })
})

it('picks a round top for the graph', () => {
  expect(scaleMax(60, 60.4)).toBe(60)
  expect(scaleMax(60, 118)).toBe(120)
  expect(scaleMax(10, 1234)).toBe(1600)
  expect(scaleMax(0.1, 0)).toBe(0.1)
  expect(scaleMax(0.1, 0.25)).toBeCloseTo(0.3)
})

it('counts nested frames', () => {
  const leaf = { length: 0 }
  expect(countFrames({ length: 2, 0: { length: 1, 0: leaf }, 1: leaf } as never)).toBe(4)
})

describe('graphLines', () => {
  const style = { width: 100, height: 20, max: 10, capacity: 3 }

  it('puts the newest sample on the right edge and clamps to the top', () => {
    expect(graphLines([0, 5], style)).toEqual([
      [
        [50, 20],
        [100, 10],
      ],
    ])
    expect(graphLines([1, 2, 3, 99], style)[0]![2]).toEqual([100, 0])
  })

  it('breaks the line at gaps', () => {
    expect(graphLines([10, NaN, 0], style)).toEqual([[[0, 0]], [[100, 20]]])
  })
})

describe('element counter', () => {
  it('adds open shadow roots and leaves out hinano', () => {
    const count = createElementCounter(document)
    const before = count()
    const host = document.createElement('x-host')
    const inner = document.createElement('x-inner')
    inner.attachShadow({ mode: 'open' }).append(document.createElement('i'))
    host.attachShadow({ mode: 'open' }).append(document.createElement('b'), inner)
    document.body.append(host)
    const own = document.createElement('hinano-devtools')
    own.attachShadow({ mode: 'open' }).append(document.createElement('p'))
    document.documentElement.append(own)

    expect(countShadowElements(document)).toBe(3)
    expect(createElementCounter(document)()).toBe(before + 4)
    expect(count()).toBe(before + 1)
  })

  it('rescans shadow roots after five seconds', () => {
    let now = 0
    const count = createElementCounter(document, () => now)
    const before = count()
    const host = document.createElement('x-host')
    host.attachShadow({ mode: 'open' }).append(document.createElement('b'))
    document.body.append(host)
    now = 4999
    expect(count()).toBe(before + 1)
    now = 5000
    expect(count()).toBe(before + 2)
  })
})
