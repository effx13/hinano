import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSensors } from '../src/controller'

afterEach(() => localStorage.clear())

describe('createSensors', () => {
  it('saves overrides and applies them again on load', () => {
    const geo = navigator.geolocation
    const first = createSensors(window)
    first.setGeolocation({ kind: 'denied' })
    first.setOrientation({ alpha: 0, beta: 90, gamma: 0 })
    expect(localStorage.getItem('hinano:sensors:geolocation')).toBe('{"kind":"denied"}')
    first.dispose()
    expect(Object.getOwnPropertyNames(geo ?? {})).not.toContain('getCurrentPosition')

    const listener = vi.fn<(event: Event) => void>()
    window.addEventListener('deviceorientation', listener)
    const second = createSensors(window)
    expect(second.geolocation()).toEqual({ kind: 'denied' })
    expect(second.orientation()).toEqual({ alpha: 0, beta: 90, gamma: 0 })
    expect(listener).toHaveBeenCalledTimes(1)
    second.setOrientation()
    second.setGeolocation()
    expect(localStorage.getItem('hinano:sensors:orientation')).toBe('null')
    second.dispose()
    window.removeEventListener('deviceorientation', listener)
  })
})
