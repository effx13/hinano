import { afterEach, describe, expect, it, vi } from 'vitest'
import { createCollector } from '../src/collector'

type Callback = (list: { getEntries: () => object[] }) => void

const observers: FakeObserver[] = []

class FakeObserver {
  static supportedEntryTypes = ['navigation', 'paint', 'largest-contentful-paint', 'event']
  type = ''
  options: Record<string, unknown> = {}
  disconnected = false
  constructor(readonly callback: Callback) {
    observers.push(this)
  }
  observe(options: { type: string }) {
    this.type = options.type
    this.options = options
  }
  disconnect() {
    this.disconnected = true
  }
}

function emit(type: string, ...entries: object[]) {
  for (const observer of observers) {
    if (observer.type === type) observer.callback({ getEntries: () => entries })
  }
}

function navigation(entry: object) {
  vi.spyOn(performance, 'getEntriesByType').mockImplementation(
    (type) => (type === 'navigation' ? [entry] : []) as unknown as PerformanceEntryList,
  )
}

const ALL = [
  'visibility-state',
  'paint',
  'largest-contentful-paint',
  'layout-shift',
  'event',
  'first-input',
]

function full(own?: Parameters<typeof createCollector>[0]) {
  class Chromium extends FakeObserver {
    static override supportedEntryTypes = ALL
  }
  vi.stubGlobal('PerformanceObserver', Chromium)
  return createCollector(own)
}

describe('createCollector', () => {
  afterEach(() => {
    observers.length = 0
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    delete (performance as { interactionCount?: number }).interactionCount
    document.body.replaceChildren()
  })

  it('collects buffered vitals and reports what is unsupported', () => {
    vi.stubGlobal('PerformanceObserver', FakeObserver)
    navigation({ responseStart: 300, activationStart: 100 })
    const collector = createCollector()
    const listener = vi.fn<() => void>()
    collector.subscribe(listener)

    expect(observers.every((observer) => observer.options.buffered)).toBe(true)
    expect(observers.find((observer) => observer.type === 'event')?.options.durationThreshold).toBe(
      16,
    )
    expect(collector.supports('CLS')).toBe(false)
    expect(collector.supports('LCP')).toBe(true)
    expect(collector.longTasks).toBeUndefined()

    emit(
      'paint',
      { name: 'first-paint', startTime: 400 },
      { name: 'first-contentful-paint', startTime: 500 },
    )
    emit('largest-contentful-paint', { startTime: 900 }, { startTime: 1300 })
    emit(
      'event',
      { name: 'pointerup', interactionId: 7, duration: 48 },
      { name: 'click', interactionId: 7, duration: 240 },
    )

    expect(collector.vitals).toEqual({ TTFB: 200, FCP: 400, LCP: 1200, INP: 240 })
    expect(listener).toHaveBeenCalledTimes(3)

    collector.dispose()
    expect(observers.every((observer) => observer.disconnected)).toBe(true)
  })

  it('sums long tasks and layout shifts where supported', () => {
    class Chromium extends FakeObserver {
      static override supportedEntryTypes = ['layout-shift', 'longtask']
    }
    vi.stubGlobal('PerformanceObserver', Chromium)
    const collector = createCollector()
    emit('longtask', { duration: 80 }, { duration: 120 })
    emit('layout-shift', { value: 0.05, startTime: 10, hadRecentInput: false })
    expect(collector.longTasks).toEqual({ count: 2, blocking: 100 })
    expect(collector.vitals.CLS).toBe(0.05)
    collector.dispose()
  })

  it('reports a CLS of 0 before any shift, where layout shifts are supported', () => {
    class Chromium extends FakeObserver {
      static override supportedEntryTypes = ['layout-shift']
    }
    vi.stubGlobal('PerformanceObserver', Chromium)
    const collector = createCollector()
    expect(collector.vitals.CLS).toBe(0)
    emit('layout-shift', { value: 0.2, startTime: 10, hadRecentInput: true })
    expect(collector.vitals.CLS).toBe(0)
    collector.dispose()

    vi.stubGlobal('PerformanceObserver', FakeObserver)
    expect(createCollector().vitals).toEqual({})
  })

  it('leaves hinano’s own UI out of the vitals', () => {
    class Chromium extends FakeObserver {
      static override supportedEntryTypes = [
        'largest-contentful-paint',
        'layout-shift',
        'event',
        'first-input',
      ]
    }
    vi.stubGlobal('PerformanceObserver', Chromium)
    const host = document.createElement('hinano-devtools')
    const inner = document.createElement('button')
    host.attachShadow({ mode: 'open' }).append(inner)
    document.documentElement.append(host)
    const rect = { left: 0, top: 0, width: 10, height: 10 }
    const collector = createCollector({ since: 1000, events: [5000] })

    emit(
      'largest-contentful-paint',
      { startTime: 400, element: document.body },
      { startTime: 700, element: null },
      { startTime: 900, element: inner },
      { startTime: 1500, element: null },
    )
    expect(collector.vitals.LCP).toBe(700)
    emit('largest-contentful-paint', { startTime: 1800, element: document.body })
    expect(collector.vitals.LCP).toBe(1800)

    emit(
      'layout-shift',
      { value: 0.3, startTime: 10, hadRecentInput: false, sources: [{ node: host }] },
      {
        value: 0.02,
        startTime: 20,
        hadRecentInput: false,
        sources: [
          { node: host, currentRect: rect },
          { node: document.body, currentRect: rect },
        ],
      },
    )
    expect(collector.vitals.CLS).toBe(0.02)

    emit(
      'event',
      { interactionId: 1, duration: 800, startTime: 100, target: host },
      { interactionId: 2, duration: 600, startTime: 5000, target: null },
      { name: 'click', interactionId: 3, duration: 120, startTime: 6000, target: null },
    )
    emit('first-input', { interactionId: 4, duration: 900, startTime: 200, target: inner })
    expect(collector.vitals.INP).toBe(120)

    collector.dispose()
    host.remove()
  })

  it('logs what each vital is made of', () => {
    navigation({ responseStart: 100 })
    vi.spyOn(performance, 'getEntriesByName').mockReturnValue([
      { startTime: 200, requestStart: 250, responseEnd: 600 },
    ] as unknown as PerformanceEntryList)
    document.body.innerHTML = '<img id="hero" class="a b"><button></button>'
    const [image, button] = document.body.children
    const collector = full()

    emit('largest-contentful-paint', { startTime: 700, element: image, url: 'https://a.test/x' })
    expect(collector.logs.LCP).toMatchObject([
      {
        label: 'img#hero.a.b',
        value: 700,
        parts: [
          ['Time to first byte', 100],
          ['Resource load delay', 150],
          ['Resource load duration', 350],
          ['Element render delay', 100],
        ],
      },
    ])
    expect(collector.logs.LCP[0]!.nodes[0]!.get()).toBe(image)

    const tap = { interactionId: 5, target: button, duration: 64 }
    emit(
      'event',
      { ...tap, name: 'pointerup', startTime: 1000, processingStart: 1004, processingEnd: 1005 },
      { ...tap, name: 'click', startTime: 1001, processingStart: 1006, processingEnd: 1040 },
    )
    expect(collector.logs.INP).toMatchObject([
      {
        label: 'pointer button',
        value: 64,
        parts: [
          ['Input delay', 4],
          ['Processing duration', 36],
          ['Presentation delay', 25],
        ],
      },
    ])

    emit(
      'layout-shift',
      { value: 0.2, startTime: 10, hadRecentInput: true },
      { value: 0.1, startTime: 20, hadRecentInput: false, sources: [{ node: button }] },
    )
    expect(collector.logs.CLS).toMatchObject([{ label: 'button', value: 0.1, parts: [] }])
    for (let i = 0; i < 60; i++) {
      emit('layout-shift', { value: 0.01, startTime: 30 + i, hadRecentInput: false })
    }
    expect(collector.logs.CLS).toHaveLength(50)
    collector.dispose()
  })

  it('ignores paints after the page went to the background', () => {
    navigation({})
    const collector = full()
    expect(collector.hidden).toBe(false)
    emit('visibility-state', { name: 'visible', startTime: 0 }, { name: 'hidden', startTime: 500 })
    emit('paint', { name: 'first-contentful-paint', startTime: 400 })
    emit('largest-contentful-paint', { startTime: 400, id: 'a' }, { startTime: 900, id: 'b' })
    expect(collector.hidden).toBe(true)
    expect(collector.vitals).toMatchObject({ FCP: 400, LCP: 400 })
    collector.dispose()
  })

  it('counts paints of a prerendered page, which starts hidden', () => {
    navigation({ activationStart: 1000 })
    const collector = full()
    emit('visibility-state', { name: 'hidden', startTime: 0 })
    emit('paint', { name: 'first-contentful-paint', startTime: 1200 })
    expect(collector.vitals.FCP).toBe(200)
    collector.dispose()
  })

  it('leaves interactions with hinano out of the count INP skips outliers by', () => {
    navigation({})
    Object.assign(performance, { interactionCount: 60 })
    const own = { since: Infinity, events: [], count: 0 }
    const collector = full(own)
    const slow = { name: 'click', startTime: 10, interactionId: 1, duration: 400 }
    const fast = { name: 'click', startTime: 900, interactionId: 2, duration: 40 }
    emit('event', slow, fast)
    expect(collector.vitals.INP).toBe(40)
    own.count = 20
    emit('event', fast)
    expect(collector.vitals.INP).toBe(400)
    own.count = 70
    emit('event', fast)
    expect(collector.vitals.INP).toBe(400)
    collector.dispose()
  })

  it('starts over when the page comes back from the back/forward cache', () => {
    navigation({ responseStart: 100 })
    const frames: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) =>
      frames.push(callback),
    )
    const collector = full()
    emit('paint', { name: 'first-contentful-paint', startTime: 400 })
    emit('layout-shift', { value: 0.1, startTime: 20, hadRecentInput: false })
    emit('event', { name: 'click', startTime: 10, interactionId: 1, duration: 400 })

    const show = (persisted: boolean) =>
      window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted }))
    show(false)
    expect(collector.vitals.INP).toBe(400)
    show(true)
    expect(collector.vitals).toEqual({ TTFB: 0, CLS: 0 })
    expect(collector.logs).toEqual({ LCP: [], INP: [], CLS: [] })
    while (frames.length) frames.shift()!(0)
    expect(collector.vitals.FCP).toBeLessThan(1000)
    expect(collector.vitals.LCP).toBe(collector.vitals.FCP)
    emit('largest-contentful-paint', { startTime: 5000, id: 'late' })
    expect(collector.vitals.LCP).toBeLessThan(1000)
    collector.dispose()
  })

  it('does nothing without PerformanceObserver', () => {
    vi.stubGlobal('PerformanceObserver', undefined)
    const collector = createCollector()
    expect(collector.supports('FCP')).toBe(false)
    collector.dispose()
  })
})
