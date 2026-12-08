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

describe('createCollector', () => {
  afterEach(() => {
    observers.length = 0
    vi.unstubAllGlobals()
  })

  it('collects buffered vitals and reports what is unsupported', () => {
    vi.stubGlobal('PerformanceObserver', FakeObserver)
    const collector = createCollector()
    const listener = vi.fn<() => void>()
    collector.subscribe(listener)

    expect(observers.every((observer) => observer.options.buffered)).toBe(true)
    expect(observers.find((observer) => observer.type === 'event')?.options.durationThreshold).toBe(
      40,
    )
    expect(collector.supports('CLS')).toBe(false)
    expect(collector.supports('LCP')).toBe(true)
    expect(collector.longTasks).toBeUndefined()

    emit('navigation', { responseStart: 300, activationStart: 100 })
    emit(
      'paint',
      { name: 'first-paint', startTime: 400 },
      { name: 'first-contentful-paint', startTime: 500 },
    )
    emit('largest-contentful-paint', { startTime: 900 }, { startTime: 1300 })
    emit('event', { interactionId: 7, duration: 48 }, { interactionId: 7, duration: 240 })

    expect(collector.vitals).toEqual({ TTFB: 200, FCP: 400, LCP: 1200, INP: 240 })
    expect(listener).toHaveBeenCalledTimes(4)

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
      { interactionId: 3, duration: 120, startTime: 6000, target: null },
    )
    emit('first-input', { interactionId: 4, duration: 900, startTime: 200, target: inner })
    expect(collector.vitals.INP).toBe(120)

    collector.dispose()
    host.remove()
  })

  it('does nothing without PerformanceObserver', () => {
    vi.stubGlobal('PerformanceObserver', undefined)
    const collector = createCollector()
    expect(collector.supports('FCP')).toBe(false)
    collector.dispose()
  })
})
