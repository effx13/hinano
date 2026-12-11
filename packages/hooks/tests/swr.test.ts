import { describe, expect, it, vi } from 'vitest'
import { swrHook } from '../src/swr'

type Middleware = (next: unknown) => (...args: unknown[]) => unknown

const use = (middleware: unknown, config: unknown) => {
  const next = vi.fn<(...args: unknown[]) => unknown>(() => 'response')
  const result = (middleware as Middleware)(next)('/key', null, config)
  return { next, result }
}

const other = () => undefined

describe('swr hook', () => {
  it('appends to the middleware another devtools registered', () => {
    const target = { __SWR_DEVTOOLS_USE__: [other] }
    swrHook.install(target as never)
    expect(target.__SWR_DEVTOOLS_USE__).toHaveLength(2)
    expect(target.__SWR_DEVTOOLS_USE__[0]).toBe(other)
  })

  it('collects caches and calls through unchanged', () => {
    const target: Record<string, any> = {}
    const handle = swrHook.install(target as never)!
    expect(handle.detected()).toBe(false)
    const onUse = vi.fn<(cache: unknown) => void>()
    handle.onUse = onUse

    const config = { cache: new Map(), mutate: () => undefined }
    const { next, result } = use(target.__SWR_DEVTOOLS_USE__[0], config)
    expect(result).toBe('response')
    expect(next).toHaveBeenCalledExactlyOnceWith('/key', null, config)
    expect(handle.detected()).toBe(true)
    expect(handle.caches.get(config.cache as never)).toBe(config.mutate)
    expect(onUse).toHaveBeenCalledExactlyOnceWith(config.cache)
  })

  it('keeps the most recently used caches', () => {
    const target: Record<string, any> = {}
    const handle = swrHook.install(target as never)!
    const render = (cache: unknown) =>
      use(target.__SWR_DEVTOOLS_USE__[0], { cache, mutate: () => undefined })
    const caches = Array.from({ length: 10 }, () => new Map())
    for (const cache of caches.slice(0, 9)) render(cache)
    render(caches[0])
    render(caches[9])
    expect(handle.caches.size).toBe(9)
    expect(handle.caches.has(caches[0] as never)).toBe(true)
    expect(handle.caches.has(caches[1] as never)).toBe(false)
  })
})
