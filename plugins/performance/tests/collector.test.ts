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

  it('does nothing without PerformanceObserver', () => {
    vi.stubGlobal('PerformanceObserver', undefined)
    const collector = createCollector()
    expect(collector.supports('FCP')).toBe(false)
    collector.dispose()
  })
})
