import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSensors } from '../src/controller'
import { createPosition, overrideGeolocation } from '../src/geolocation'

class FakeGeolocation {
  watches = new Map<number, PositionCallback>()
  next = 1
  getCurrentPosition(success: PositionCallback) {
    success(createPosition({ latitude: 1, longitude: 2, accuracy: 3 }))
  }
  watchPosition(success: PositionCallback, _error?: PositionErrorCallback) {
    this.watches.set(this.next, success)
    return this.next++
  }
  clearWatch(id: number) {
    this.watches.delete(id)
  }
}

const SEOUL = { kind: 'position', latitude: 37.5, longitude: 127, accuracy: 10 } as const

afterEach(() => {
  vi.useRealTimers()
  localStorage.clear()
})

describe('watch ids', () => {
  it('stay valid when the controller turns the override off and on again', async () => {
    vi.useFakeTimers()
    const geo = new FakeGeolocation()
    const win = Object.create(window, {
      navigator: { value: { geolocation: geo } },
    }) as Window & typeof globalThis
    const sensors = createSensors(win)
    const seen: string[] = []

    sensors.setGeolocation({ kind: 'denied' })
    sensors.setGeolocation()
    const real = geo.watchPosition(() => seen.push('real'))
    expect(geo.watches.has(real)).toBe(true)
    sensors.setGeolocation(SEOUL)
    const fake = geo.watchPosition(() => seen.push('fake'))
    await vi.runAllTimersAsync()
    expect(seen).toEqual(['real', 'fake'])
    expect(geo.watches.size).toBe(0)

    sensors.setGeolocation()
    expect(geo.watches.size).toBe(2)
    expect(Object.getOwnPropertyNames(geo)).toContain('clearWatch')

    sensors.setGeolocation(SEOUL)
    expect(geo.watches.size).toBe(0)
    await vi.runAllTimersAsync()
    expect(seen).toEqual(['real', 'fake', 'real', 'fake'])

    sensors.setGeolocation()
    expect(geo.watches.size).toBe(2)
    geo.clearWatch(real)
    geo.clearWatch(fake)
    expect(geo.watches.size).toBe(0)
    sensors.dispose()
    expect(Object.getOwnPropertyNames(geo)).toEqual(['watches', 'next'])
  })

  it('keeps clearWatch working after restore until the remapped watches are cleared', () => {
    const geo = new FakeGeolocation()
    const control = overrideGeolocation(geo as unknown as Geolocation)
    const plain = geo.watchPosition(vi.fn<PositionCallback>())
    control.set(SEOUL)
    const fake = geo.watchPosition(vi.fn<PositionCallback>())

    control.restore()
    expect(geo.watches.size).toBe(2)
    expect(geo.watchPosition).toBe(FakeGeolocation.prototype.watchPosition)
    expect(geo.getCurrentPosition).toBe(FakeGeolocation.prototype.getCurrentPosition)
    expect(geo.clearWatch).not.toBe(FakeGeolocation.prototype.clearWatch)

    const later = geo.watchPosition(vi.fn<PositionCallback>())
    geo.clearWatch(later)
    expect(geo.watches.size).toBe(2)
    geo.clearWatch(plain)
    expect(geo.watches.size).toBe(1)
    geo.clearWatch(fake)
    expect(geo.watches.size).toBe(0)
    expect(Object.getOwnPropertyNames(geo)).not.toContain('clearWatch')
    expect(geo.clearWatch).toBe(FakeGeolocation.prototype.clearWatch)
  })

  it('does not call back a watch that was cleared before delivery', async () => {
    vi.useFakeTimers()
    const geo = new FakeGeolocation()
    const control = overrideGeolocation(geo as unknown as Geolocation)
    control.set(SEOUL)
    const success = vi.fn<PositionCallback>()
    const error = vi.fn<PositionErrorCallback>()
    geo.clearWatch(geo.watchPosition(success, error))

    const kept = vi.fn<PositionCallback>()
    const id = geo.watchPosition(kept)
    await vi.runAllTimersAsync()
    expect(kept).toHaveBeenCalledTimes(1)
    control.set({ kind: 'denied' })
    geo.clearWatch(id)
    control.set({ ...SEOUL, latitude: 1 })
    await vi.runAllTimersAsync()

    expect(success).not.toHaveBeenCalled()
    expect(error).not.toHaveBeenCalled()
    expect(kept).toHaveBeenCalledTimes(1)
    control.restore()
  })
})
