import type { PluginContext } from '@hinano/plugin-kit'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createController } from '../src/controller'
import { createMonitor } from '../src/monitor'

type Callback = (list: { getEntries(): object[] }) => void

class FakeObserver {
  static supportedEntryTypes: string[] = []
  static live = new Map<string, FakeObserver>()
  type = ''
  callback: Callback
  constructor(callback: Callback) {
    this.callback = callback
  }
  observe({ type }: { type: string }) {
    this.type = type
    FakeObserver.live.set(type, this)
  }
  takeRecords() {
    return []
  }
  disconnect() {
    FakeObserver.live.delete(this.type)
  }
  static emit(type: string, ...entries: object[]) {
    FakeObserver.live.get(type)?.callback({ getEntries: () => entries })
  }
}

let visibility: DocumentVisibilityState
beforeEach(() => {
  visibility = 'visible'
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility)
  FakeObserver.supportedEntryTypes = []
  vi.useFakeTimers()
  vi.stubGlobal('PerformanceObserver', FakeObserver)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const last = (values: readonly number[]) => values[values.length - 1]

describe('createMonitor', () => {
  it('counts frames and reports what the browser lacks', () => {
    const monitor = createMonitor(window, () => {})
    expect(monitor.supports('heap')).toBe(false)
    expect(monitor.supports('shifts')).toBe(false)
    expect(monitor.supports('requests')).toBe(false)
    monitor.start()
    vi.advanceTimersByTime(2000)
    expect(last(monitor.history.fps)).toBeGreaterThan(50)
    expect(last(monitor.history.busy)).toBe(0)
    expect(monitor.history.heap).toEqual([])
    monitor.stop()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('adds up long tasks, requests and shifts, and disconnects on stop', () => {
    FakeObserver.supportedEntryTypes = ['longtask', 'resource', 'layout-shift']
    const monitor = createMonitor(window, () => {})
    expect(monitor.estimated).toBe(false)
    monitor.start()
    const started = performance.now()
    vi.advanceTimersByTime(500)
    FakeObserver.emit('longtask', { startTime: started + 100, duration: 300 })
    FakeObserver.emit('longtask', { startTime: started - 100, duration: 200 })
    FakeObserver.emit('resource', { transferSize: 400 }, { transferSize: 600 })
    FakeObserver.emit('layout-shift', { value: 0.25 }, { value: 0.5, hadRecentInput: true })
    vi.advanceTimersByTime(500)
    expect(last(monitor.history.busy)).toBeCloseTo(40)
    expect(last(monitor.history.requests)).toBeCloseTo(2)
    expect(last(monitor.history.shifts)).toBeCloseTo(0.25)
    vi.advanceTimersByTime(1000)
    expect(last(monitor.history.busy)).toBe(0)
    monitor.stop()
    expect(FakeObserver.live.size).toBe(0)
  })

  it('estimates busy time from late timers', () => {
    const monitor = createMonitor(window, () => {})
    expect(monitor.estimated).toBe(true)
    const started = performance.now()
    let block = 0
    const real = performance.now.bind(performance)
    vi.spyOn(performance, 'now').mockImplementation(() => real() + block)
    monitor.start()
    vi.advanceTimersByTime(49)
    block = 300
    vi.advanceTimersByTime(951)
    expect(performance.now() - started).toBe(1300)
    expect(monitor.history.busy[0]).toBeCloseTo((300 / 1300) * 100)
    monitor.stop()
  })

  it('leaves a gap after a stop and fills the time a late sample covers', () => {
    const monitor = createMonitor(window, () => {})
    monitor.start()
    vi.advanceTimersByTime(1000)
    monitor.stop()
    monitor.start()
    vi.spyOn(performance, 'now').mockReturnValue(performance.now() + 3000)
    vi.advanceTimersByTime(1000)
    expect(monitor.history.fps[1]).toBeNaN()
    expect(monitor.history.fps).toHaveLength(5)
    monitor.stop()
  })
})

describe('createController', () => {
  function setup(saved: Record<string, unknown> = {}) {
    const state = { open: false, active: false }
    const listeners: Array<() => void> = []
    const on = (listener: () => void) => {
      listeners.push(listener)
      return () => void listeners.splice(listeners.indexOf(listener), 1)
    }
    const context = {
      events: { on: (_: string, listener: () => void) => on(listener) },
      storage: {
        get: (key: string, fallback: unknown) => saved[key] ?? fallback,
        set: (key: string, value: unknown) => (saved[key] = value),
      },
      ui: { isOpen: () => state.open, isActive: () => state.active, onVisibilityChange: on },
    } as unknown as PluginContext
    const controller = createController(window, context)
    const set = (open: boolean, active: boolean) => {
      Object.assign(state, { open, active })
      for (const listener of listeners) listener()
    }
    return { controller, set, saved, listeners }
  }
  const overlay = () => document.querySelector('hinano-overlay')

  it('samples only while the panel or overlay can be seen', () => {
    const { controller, set, saved, listeners } = setup()
    expect(vi.getTimerCount()).toBe(0)
    set(true, true)
    expect(vi.getTimerCount()).toBeGreaterThan(0)
    set(true, false)
    expect(vi.getTimerCount()).toBe(0)

    controller.setOverlay(true)
    expect(saved.overlay).toBe(true)
    set(true, false)
    expect(overlay()).toBeNull()
    set(false, false)
    expect(overlay()).not.toBeNull()
    expect(vi.getTimerCount()).toBeGreaterThan(0)

    visibility = 'hidden'
    document.dispatchEvent(new Event('visibilitychange'))
    expect(vi.getTimerCount()).toBe(0)
    visibility = 'visible'
    document.dispatchEvent(new Event('visibilitychange'))
    expect(vi.getTimerCount()).toBeGreaterThan(0)

    controller.dispose()
    expect(vi.getTimerCount()).toBe(0)
    expect(overlay()).toBeNull()
    expect(listeners).toEqual([])
  })

  it('restores saved settings and ignores broken ones', () => {
    const first = setup({ overlay: true, corner: 'bottom-right', shown: { fps: false } })
    expect(overlay()).not.toBeNull()
    expect(first.controller.corner()).toBe('bottom-right')
    expect(first.controller.shown('fps')).toBe(false)
    expect(first.controller.shown('busy')).toBe(true)
    first.controller.dispose()
    const second = setup({ overlay: 'yes', corner: 'middle', shown: [1] })
    expect(overlay()).toBeNull()
    expect(second.controller.corner()).toBe('top-left')
    expect(second.controller.shown('fps')).toBe(true)
    second.controller.dispose()
  })

  it('draws less often with reduced motion', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    const { controller, set } = setup()
    set(true, true)
    vi.advanceTimersByTime(1000)
    expect(controller.version()).toBe(1)
    vi.advanceTimersByTime(4000)
    expect(controller.version()).toBe(1)
    vi.advanceTimersByTime(1000)
    expect(controller.version()).toBe(2)
    expect(controller.monitor.history.fps).toHaveLength(6)
    controller.dispose()
  })
})
