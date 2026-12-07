import type { AnyRouter, RouterState } from '@tanstack/router-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { followRouter, stateChanged } from '../src/follow'

const state = (overrides: Partial<RouterState> = {}) =>
  ({
    status: 'idle',
    location: {},
    resolvedLocation: {},
    matches: [],
    ...overrides,
  }) as unknown as RouterState

function fakeRouter(initial: RouterState) {
  const subscribers = new Map<string, () => void>()
  const router = {
    state: initial,
    subscribe(event: string, listener: () => void) {
      subscribers.set(event, listener)
      return () => subscribers.delete(event)
    },
  }
  return { router: router as unknown as AnyRouter & { state: RouterState }, subscribers }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('stateChanged', () => {
  it('compares status, locations and matches by identity', () => {
    const match = {}
    const base = state({ matches: [match] as RouterState['matches'] })

    expect(stateChanged(base, { ...base })).toBe(false)
    expect(stateChanged(base, { ...base, status: 'pending' })).toBe(true)
    expect(stateChanged(base, { ...base, matches: [{}] as RouterState['matches'] })).toBe(true)
    expect(stateChanged(base, { ...base, matches: [] })).toBe(true)
  })
})

describe('followRouter', () => {
  it('reports changes from events and polling, then stops', () => {
    vi.useFakeTimers()
    const { router, subscribers } = fakeRouter(state())
    const onState = vi.fn<(state: RouterState) => void>()
    const stop = followRouter(router, onState, 100)

    subscribers.get('onResolved')!()
    expect(onState).not.toHaveBeenCalled()

    router.state = state({ status: 'pending' })
    subscribers.get('onBeforeLoad')!()
    expect(onState).toHaveBeenCalledTimes(1)

    router.state = state({ status: 'idle' })
    vi.advanceTimersByTime(100)
    expect(onState).toHaveBeenCalledTimes(2)

    stop()
    expect(subscribers.size).toBe(0)
    router.state = state({ status: 'pending' })
    vi.advanceTimersByTime(500)
    expect(onState).toHaveBeenCalledTimes(2)
  })
})
