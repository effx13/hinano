import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSampler } from '../src/sampler'

describe('createSampler', () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: [
        'setInterval',
        'clearInterval',
        'requestAnimationFrame',
        'cancelAnimationFrame',
        'performance',
      ],
    })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('reports frames per second and leaves nothing running after stop', () => {
    const tick = vi.fn<(fps: number) => void>()
    const sampler = createSampler(tick)
    sampler.start()
    sampler.start()
    vi.advanceTimersByTime(1000)
    expect(tick).toHaveBeenCalledTimes(1)
    expect(tick.mock.calls[0]![0]).toBeGreaterThan(55)
    sampler.stop()
    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(3000)
    expect(tick).toHaveBeenCalledTimes(1)
  })
})
