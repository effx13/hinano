import type { SwrCache, SwrHookHandle, SwrMutate } from '@hinano/hooks'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMonitor } from '../src/monitor'

type Handle = SwrHookHandle & { caches: Map<SwrCache, SwrMutate> }

const createHook = (...caches: SwrCache[]): Handle => ({
  caches: new Map(caches.map((cache) => [cache, vi.fn<SwrMutate>(async () => undefined)])),
  detected: () => true,
})

const hasOwn = (target: object, key: string) => Object.prototype.hasOwnProperty.call(target, key)

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

describe('createMonitor', () => {
  it('lists existing keys and follows writes', () => {
    const cache = new Map<string, unknown>([['/a', { data: 1 }]])
    const monitor = createMonitor(createHook(cache))
    const listener = vi.fn<() => void>()
    monitor.subscribe(listener)
    const { tracks } = monitor.caches()[0]!
    expect([...tracks.keys()]).toEqual(['/a'])

    expect(cache.set('/b', { isValidating: true })).toBe(cache)
    cache.set('/b', { data: 2, isValidating: false })
    expect(cache.delete('/a')).toBe(true)
    expect([...tracks.keys()]).toEqual(['/b'])
    expect(tracks.get('/b')!.changes).toMatchObject([{ kind: 'updated', duration: 0 }])

    expect(listener).not.toHaveBeenCalled()
    vi.advanceTimersByTime(100)
    expect(listener).toHaveBeenCalledOnce()
  })

  it('finds caches used later and forgets dropped ones', () => {
    const first = new Map<string, unknown>()
    const second = new Map<string, unknown>()
    const hook = createHook(first)
    const monitor = createMonitor(hook)
    hook.caches.delete(first)
    hook.caches.set(second, async () => undefined)
    hook.onUse!(second)
    expect(monitor.caches().map(({ cache }) => cache)).toEqual([second])
    expect(hasOwn(first, 'set')).toBe(false)
    expect(hasOwn(second, 'set')).toBe(true)
  })

  it('restores caches when disposed', () => {
    const own = vi.fn<(key: string, value: unknown) => void>()
    const plain = new Map<string, unknown>()
    const custom: SwrCache = { keys: () => [], get: () => undefined, set: own, delete() {} }
    const hook = createHook(plain, custom)
    const monitor = createMonitor(hook)
    custom.set('/a', 1)
    expect(own).toHaveBeenCalledWith('/a', 1)
    monitor.dispose()
    expect(hasOwn(plain, 'set')).toBe(false)
    expect(hasOwn(plain, 'delete')).toBe(false)
    expect(custom.set).toBe(own)
    expect(hook.onUse).toBeUndefined()
  })

  it('leaves a later wrapper in place and goes quiet', () => {
    const cache = new Map<string, unknown>()
    const monitor = createMonitor(createHook(cache))
    const { tracks } = monitor.caches()[0]!
    const ours = cache.set
    const wrapper = function (this: typeof cache, key: string, value: unknown) {
      return ours.call(this, key, value)
    }
    cache.set = wrapper
    monitor.dispose()
    cache.set('/a', { data: 1 })
    expect(cache.set).toBe(wrapper)
    expect(cache.has('/a')).toBe(true)
    expect(tracks.size).toBe(0)
  })

  it('sweeps caches it cannot patch', () => {
    const store = new Map<string, unknown>()
    const cache: SwrCache = Object.freeze({
      keys: () => store.keys(),
      get: (key: string) => store.get(key),
      set: (key: string, value: unknown) => void store.set(key, value),
      delete: (key: string) => void store.delete(key),
    })
    const monitor = createMonitor(createHook(cache))
    const { tracks } = monitor.caches()[0]!
    cache.set('/a', { data: 1 })
    expect(tracks.size).toBe(0)
    monitor.sweep()
    expect(tracks.size).toBe(1)
    cache.delete('/a')
    monitor.sweep()
    expect(tracks.size).toBe(0)
  })

  it('reports whether revalidating started a request', () => {
    const cache = new Map<string, unknown>([
      ['/a', { data: 1 }],
      ['/b', { data: 1 }],
    ])
    const hook = createHook(cache)
    hook.caches.set(cache, async (key) => cache.set(key, { data: 1, isValidating: key === '/a' }))
    const monitor = createMonitor(hook)
    const item = monitor.caches()[0]!
    expect(monitor.revalidate(item, '/a')).toBe(true)
    expect(monitor.revalidate(item, '/b')).toBe(false)
  })

  it('refetches every page of an infinite key', () => {
    const cache = new Map<string, unknown>([['$inf$/b', { data: [1] }]])
    const monitor = createMonitor(createHook(cache))
    monitor.revalidate(monitor.caches()[0]!, '$inf$/b')
    expect(cache.get('$inf$/b')).toEqual({ data: [1], _i: true })
  })

  it('removes an entry no hook fetches again', async () => {
    vi.useRealTimers()
    const cache = new Map<string, unknown>([
      ['/a', { data: 1 }],
      ['/b', { data: 1 }],
    ])
    const hook = createHook(cache)
    hook.caches.set(cache, async (key) =>
      cache.set(key, { data: undefined, isValidating: key === '/b' }),
    )
    const monitor = createMonitor(hook)
    const item = monitor.caches()[0]!
    expect(await monitor.remove(item, '/a')).toBe(false)
    expect(cache.has('/a')).toBe(false)
    expect(await monitor.remove(item, '/b')).toBe(true)
    expect(cache.has('/b')).toBe(true)
  })
})
