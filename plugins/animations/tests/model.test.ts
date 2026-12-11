import { describe as suite, expect, it } from 'vitest'
import {
  describe,
  dropRepeats,
  formatMs,
  formatTime,
  groupByStart,
  groupEnd,
  isInside,
  keyframesOf,
  merge,
  selectorOf,
  spanOf,
} from '../src/model'
import type { AnimationInfo } from '../src/model'

function fake(
  props: Record<string, unknown>,
  timing: Partial<ComputedEffectTiming>,
  target?: Element,
): Animation {
  return {
    id: '',
    playState: 'running',
    playbackRate: 1,
    currentTime: 0,
    effect: { target, pseudoElement: null, getComputedTiming: () => timing },
    ...props,
  } as unknown as Animation
}

const percent = (value: number) => ({ value, unit: 'percent' }) as unknown as CSSNumericValue

suite('animation snapshots', () => {
  it('reads scroll-driven animations, whose times are CSS numeric values in percent', () => {
    const info = describe(
      fake(
        { currentTime: percent(25), timeline: { axis: 'block', source: document.body } },
        { duration: percent(100), delay: 0, iterations: 1, activeDuration: percent(100) },
      ),
    )
    expect(info).toMatchObject({
      timeline: 'scroll',
      unit: 'percent',
      duration: 100,
      time: 25,
      end: 100,
      progress: 0.25,
    })
    expect(formatTime(info.time, info.unit)).toBe('25%')

    const view = describe(
      fake(
        {
          currentTime: { to: (unit: string) => ({ value: unit === 'percent' ? 40 : Number.NaN }) },
          timeline: { axis: 'block', subject: document.body },
        },
        { duration: percent(100), activeDuration: percent(100) },
      ),
    )
    expect(view).toMatchObject({ timeline: 'view', time: 40 })
  })

  it('reads seconds and plain document timelines', () => {
    const info = describe(
      fake({ currentTime: { value: 1.5, unit: 's' }, timeline: {} }, { duration: 3000 }),
    )
    expect(info).toMatchObject({ timeline: 'document', unit: 'ms', time: 1500, end: 3000 })
    expect(formatTime(info.time, info.unit)).toBe('1.5s')
    expect(describe(fake({ timeline: null }, { duration: 100 })).timeline).toBe('document')
  })

  it('reads a CSS animation', () => {
    const target = document.createElement('div')
    const info = describe(
      fake(
        { animationName: 'spin', currentTime: 500 },
        { duration: 1000, delay: 0, iterations: 2, activeDuration: 2000, easing: 'ease' },
        target,
      ),
    )
    expect(info).toMatchObject({
      kind: 'css-animation',
      name: 'spin',
      target,
      duration: 1000,
      iterations: 2,
      easing: 'ease',
      time: 500,
      end: 2000,
      progress: 0.25,
    })
  })

  it('tells transitions and Web Animations apart', () => {
    expect(describe(fake({ transitionProperty: 'opacity' }, { duration: 200 })).kind).toBe(
      'css-transition',
    )
    const web = describe(fake({ id: 'fade' }, { duration: 200 }))
    expect(web).toMatchObject({ kind: 'web', name: 'fade', target: undefined })
  })

  it('folds infinite animations into the first iteration', () => {
    const info = describe(
      fake(
        { currentTime: 2350 },
        { duration: 1000, delay: 100, iterations: Infinity, activeDuration: Infinity },
      ),
    )
    expect(info.time).toBe(350)
    expect(info.end).toBe(1100)
  })

  it('reports finished zero-length animations as complete', () => {
    expect(describe(fake({ playState: 'finished', currentTime: null }, {})).progress).toBe(1)
  })
})

suite('selectorOf', () => {
  it('prefers the id, else up to two classes', () => {
    const element = document.createElement('div')
    element.className = 'a b c'
    expect(selectorOf(element)).toBe('div.a.b')
    element.id = 'hero'
    expect(selectorOf(element, '::before')).toBe('div#hero::before')
  })
})

suite('isInside', () => {
  it('looks through nested shadow roots', () => {
    const host = document.createElement('div')
    document.body.append(host)
    const root = host.attachShadow({ mode: 'open' })
    const inner = document.createElement('span')
    root.append(inner)
    const nested = inner.attachShadow({ mode: 'open' })
    const deep = document.createElement('b')
    nested.append(deep)
    expect(isInside(deep, root)).toBe(true)
    expect(isInside(host, root)).toBe(false)
    expect(isInside(document.body, root)).toBe(false)
    host.remove()
  })
})

suite('formatMs', () => {
  it('formats milliseconds, seconds and infinity', () => {
    expect(formatMs(250.4)).toBe('250ms')
    expect(formatMs(1500)).toBe('1.5s')
    expect(formatMs(2000)).toBe('2s')
    expect(formatMs(Infinity)).toBe('∞')
  })
})

suite('groupByStart', () => {
  it('groups close start times, newest group first', () => {
    const starts: Record<string, number> = { a: 0, b: 10, c: 500, d: 30 }
    const groups = groupByStart(['a', 'b', 'c', 'd'], (item) => starts[item]!)
    expect(groups).toEqual([
      { start: 500, items: ['c'] },
      { start: 0, items: ['a', 'b', 'd'] },
    ])
  })

  it('reuses unchanged groups from the previous result', () => {
    const starts: Record<string, number> = { a: 0, b: 500 }
    const first = groupByStart(['a'], (item) => starts[item]!)
    const second = groupByStart(['a', 'b'], (item) => starts[item]!, 50, first)
    expect(second[1]).toBe(first[0])
    expect(second[0]).toEqual({ start: 500, items: ['b'] })
  })
})

suite('merge', () => {
  it('appends new items and keeps the newest within the limit', () => {
    const known = [1, 2]
    expect(merge(known, [2])).toBe(known)
    expect(merge(known, [3, 2, 4], 3)).toEqual([2, 3, 4])
  })
})

const info = (value: Partial<AnimationInfo>) =>
  ({
    timeline: 'document',
    iterations: 1,
    delay: 0,
    time: 0,
    progress: 0,
    ...value,
  }) as AnimationInfo

suite('spanOf', () => {
  it('places animations on the scale of their group', () => {
    const first = info({ duration: 500, end: 500, time: 250 })
    const late = info({ delay: 500, duration: 500, end: 1000, time: 250 })
    const total = groupEnd([first, late, info({ timeline: 'scroll', end: 9999 })])
    expect(total).toBe(1000)
    expect(spanOf(first, total)).toEqual({ left: 0, width: 0.5, progress: 0.5 })
    expect(spanOf(late, total)).toEqual({ left: 0.5, width: 0.5, progress: 0 })
  })

  it('counts three iterations of infinite animations', () => {
    const spin = info({ iterations: Infinity, duration: 100, end: 100, time: 50 })
    expect(groupEnd([spin])).toBe(300)
    expect(spanOf(spin, 300)).toEqual({ left: 0, width: 1, progress: 0.5 })
    expect(spanOf(info({ end: 0 }), groupEnd([]))).toEqual({ left: 0, width: 1, progress: 0 })
  })
})

suite('dropRepeats', () => {
  it('keeps the newest run of a group, and older ones that still run', () => {
    const groups = [
      { start: 3, items: ['b2', 'a2'] },
      { start: 2, items: ['a3'] },
      { start: 1, items: ['a1', 'b1'] },
      { start: 0, items: ['a0', 'b0'] },
    ]
    const starts = (live: string) =>
      dropRepeats(
        groups,
        (item) => item[0]!,
        (item) => item === live,
      ).map((group) => group.start)
    expect(starts('')).toEqual([3, 2])
    expect(starts('a0')).toEqual([3, 2, 0])
  })
})

suite('keyframes', () => {
  const effect = {
    getComputedTiming: () => ({ duration: 100, easing: 'linear' }),
    getKeyframes: () => [
      {
        offset: null,
        computedOffset: 0,
        easing: 'ease-out',
        composite: 'auto',
        backgroundColor: 'red',
        '--x': '1',
        webkitTextStrokeWidth: '1px',
      },
      { offset: null, computedOffset: 1, easing: 'linear', composite: 'auto', cssOffset: '2px' },
    ],
  }

  it('lists property names the way CSS writes them', () => {
    expect(keyframesOf({ effect } as unknown as Animation)).toEqual([
      {
        offset: 0,
        easing: 'ease-out',
        properties: [
          ['background-color', 'red'],
          ['--x', '1'],
          ['-webkit-text-stroke-width', '1px'],
        ],
      },
      { offset: 1, easing: 'linear', properties: [['offset', '2px']] },
    ])
    expect(keyframesOf({ effect: null } as unknown as Animation)).toEqual([])
  })

  it('takes the easing of a CSS animation from its keyframes', () => {
    const base = { effect, playState: 'running', playbackRate: 1, currentTime: 0 }
    const easingOf = (extra: object) =>
      describe({ ...base, ...extra } as unknown as Animation).easing
    expect(easingOf({ animationName: 'spin' })).toBe('ease-out')
    expect(easingOf({ id: 'web' })).toBe('linear')
  })
})
