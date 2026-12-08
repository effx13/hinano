import { describe, expect, it, vi } from 'vitest'
import { dispatchOrientation, G, gravity, normalize } from '../src/orientation'
import { formatOffset } from '../src/locale'

describe('orientation', () => {
  it('normalizes angles into event ranges', () => {
    expect(normalize({ alpha: 370, beta: 190, gamma: 120 })).toEqual({
      alpha: 10,
      beta: -170,
      gamma: 90,
    })
    expect(normalize({ alpha: -10, beta: -180 })).toEqual({ alpha: 350, beta: -180, gamma: 0 })
  })

  it('computes gravity in device axes', () => {
    expect(gravity({ alpha: 0, beta: 0, gamma: 0 })).toEqual({ x: 0, y: 0, z: 9.807 })
    expect(gravity({ alpha: 0, beta: 90, gamma: 0 })).toEqual({ x: 0, y: 9.807, z: 0 })
    const tilted = gravity({ alpha: 0, beta: 30, gamma: 40 })
    expect(Math.hypot(tilted.x, tilted.y, tilted.z)).toBeCloseTo(G, 2)
  })

  it('dispatches untrusted orientation and motion events', () => {
    const orientation = vi.fn<(event: Event) => void>()
    const motion = vi.fn<(event: Event) => void>()
    window.addEventListener('deviceorientation', orientation)
    window.addEventListener('devicemotion', motion)
    dispatchOrientation(window, { alpha: 10, beta: 20, gamma: 30 }, true)
    const event = orientation.mock.calls[0]![0] as DeviceOrientationEvent
    expect([event.alpha, event.beta, event.gamma]).toEqual([10, 20, 30])
    expect(event.isTrusted).toBeFalsy()
    expect((motion.mock.calls[0]![0] as DeviceMotionEvent).accelerationIncludingGravity?.y).toBe(
      gravity({ alpha: 10, beta: 20, gamma: 30 }).y,
    )
    window.removeEventListener('deviceorientation', orientation)
    window.removeEventListener('devicemotion', motion)
  })
})

describe('formatOffset', () => {
  it('formats offsets east and west of UTC', () => {
    expect(formatOffset(540)).toBe('UTC+09:00')
    expect(formatOffset(-210)).toBe('UTC-03:30')
    expect(formatOffset(0)).toBe('UTC+00:00')
  })
})
