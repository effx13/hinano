import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createPosition,
  createPositionError,
  overrideGeolocation,
  parseCoordinates,
  parseOverride,
} from '../src/geolocation'

class FakeGeolocation {
  watches = new Map<number, PositionCallback>()
  next = 1
  getCurrentPosition(success: PositionCallback, _error?: PositionErrorCallback) {
    success(createPosition({ latitude: 1, longitude: 2, accuracy: 3 }))
  }
  watchPosition(success: PositionCallback) {
    this.watches.set(this.next, success)
    return this.next++
  }
  clearWatch(id: number) {
    this.watches.delete(id)
  }
}

const SEOUL = { kind: 'position', latitude: 37.5, longitude: 127, accuracy: 10 } as const

afterEach(() => vi.useRealTimers())

describe('overrideGeolocation', () => {
  it('answers with the override and restores the prototype methods exactly', async () => {
    vi.useFakeTimers()
    const geo = new FakeGeolocation()
    const control = overrideGeolocation(geo as unknown as Geolocation)
    expect(Object.keys(geo)).not.toContain('getCurrentPosition')
    expect(geo.getCurrentPosition.name).toBe('getCurrentPosition')

    const seen: GeolocationPosition[] = []
    geo.getCurrentPosition((position) => seen.push(position))
    expect(seen[0]!.coords.latitude).toBe(1)

    control.set(SEOUL)
    geo.getCurrentPosition((position) => seen.push(position))
    expect(seen).toHaveLength(1)
    await vi.runAllTimersAsync()
    expect(seen[1]!.coords.latitude).toBe(37.5)
    expect(seen[1]!.coords.accuracy).toBe(10)

    control.restore()
    expect(Object.getOwnPropertyNames(geo)).not.toContain('getCurrentPosition')
    expect(geo.getCurrentPosition).toBe(FakeGeolocation.prototype.getCurrentPosition)
  })

  it('reports errors in error modes', async () => {
    vi.useFakeTimers()
    const geo = new FakeGeolocation()
    const control = overrideGeolocation(geo as unknown as Geolocation)
    control.set({ kind: 'denied' })
    const errors: GeolocationPositionError[] = []
    geo.getCurrentPosition(vi.fn<PositionCallback>(), (error) => errors.push(error))
    control.set({ kind: 'unavailable' })
    geo.getCurrentPosition(vi.fn<PositionCallback>(), (error) => errors.push(error))
    await vi.runAllTimersAsync()
    expect(errors.map((error) => error.code)).toEqual([1, 2])
    expect(errors[0]!.PERMISSION_DENIED).toBe(1)
  })

  it('pauses real watches and notifies watchers when the override changes', async () => {
    vi.useFakeTimers()
    const geo = new FakeGeolocation()
    const control = overrideGeolocation(geo as unknown as Geolocation)
    const seen: number[] = []
    const id = geo.watchPosition((position) => seen.push(position.coords.latitude))
    expect(geo.watches.size).toBe(1)

    control.set(SEOUL)
    expect(geo.watches.size).toBe(0)
    await vi.runAllTimersAsync()
    control.set({ ...SEOUL, latitude: 10 })
    await vi.runAllTimersAsync()
    expect(seen).toEqual([37.5, 10])

    const late = geo.watchPosition((position) => seen.push(-position.coords.latitude))
    await vi.runAllTimersAsync()
    expect(seen).toEqual([37.5, 10, -10])

    control.set()
    expect(geo.watches.size).toBe(2)
    geo.clearWatch(id)
    geo.clearWatch(late)
    expect(geo.watches.size).toBe(0)
    control.restore()
  })
})

describe('positions', () => {
  it('serializes like real positions', () => {
    const position = createPosition({ latitude: 1, longitude: 2, accuracy: 3 }, 5)
    expect(JSON.parse(JSON.stringify(position))).toEqual({
      coords: {
        latitude: 1,
        longitude: 2,
        accuracy: 3,
        altitude: null,
        altitudeAccuracy: null,
        heading: null,
        speed: null,
      },
      timestamp: 5,
    })
    expect(createPositionError(2).message).toBe('Position update is unavailable')
  })

  it('validates stored overrides', () => {
    expect(parseOverride(null)).toBeUndefined()
    expect(parseOverride({ kind: 'position', latitude: 'x', longitude: 1 })).toBeUndefined()
    expect(parseOverride({ kind: 'denied', extra: 1 })).toEqual({ kind: 'denied' })
    expect(parseOverride({ kind: 'position', latitude: 100, longitude: -200 })).toEqual({
      kind: 'position',
      latitude: 90,
      longitude: -180,
      accuracy: 150,
    })
  })
})

describe('parseCoordinates', () => {
  it('reads coordinates copied from a map', () => {
    const seoul = { latitude: 37.5665, longitude: 126.978 }
    expect(parseCoordinates('37.5665, 126.9780')).toEqual(seoul)
    expect(parseCoordinates('52,5')).toBeUndefined()
    expect(parseCoordinates(' (37.5665 126.978)\n')).toEqual(seoul)
    expect(parseCoordinates('-23.5505,-46.6333')).toEqual({
      latitude: -23.5505,
      longitude: -46.6333,
    })
  })

  it('leaves single numbers, other text and out of range values alone', () => {
    for (const text of ['', '37.5665', '126.978, 37.5665', 'Seoul, Korea', '1, 2, 3']) {
      expect(parseCoordinates(text)).toBeUndefined()
    }
  })
})
