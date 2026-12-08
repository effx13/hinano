import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { vueHook } from '../src/vue'

const KEY = '__VUE_DEVTOOLS_GLOBAL_HOOK__'
const REPLAY = '__VUE_DEVTOOLS_HOOK_REPLAY__'

interface FakeVueHook {
  on(event: string, listener: (...args: unknown[]) => void): void
  off(event: string, listener: (...args: unknown[]) => void): void
  once(event: string, listener: (...args: unknown[]) => void): void
  emit(event: string, ...args: unknown[]): void
}

function setup(extra: Record<string, unknown> = {}) {
  const target = { ...extra } as typeof globalThis & Record<string, unknown>
  const handle = vueHook.install(target)!
  return { target, handle, hook: target[KEY] as FakeVueHook }
}

describe('vue hook', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('leaves an existing hook alone', () => {
    const existing = {}
    const target = { [KEY]: existing } as never
    expect(vueHook.install(target)).toBeUndefined()
    expect((target as Record<string, unknown>)[KEY]).toBe(existing)
  })

  it('records apps on init and drops them on unmount', () => {
    const { handle, hook } = setup()
    const app = {}
    const other = {}
    expect(handle.detected()).toBe(false)

    hook.emit('app:init', app, '3.5.0')
    hook.emit('app:init', app, '3.5.0')
    hook.emit('app:init', other, '3.5.0')
    expect(handle.apps).toEqual([app, other])
    expect(handle.detected()).toBe(true)

    hook.emit('app:unmount', {})
    expect(handle.apps).toEqual([app, other])

    hook.emit('app:unmount', app)
    expect(handle.apps).toEqual([other])
  })

  it('supports on, off and once', () => {
    const { hook } = setup()
    const always = vi.fn<(...args: unknown[]) => void>()
    const removed = vi.fn<(...args: unknown[]) => void>()
    const single = vi.fn<(...args: unknown[]) => void>()

    hook.on('flush', always)
    hook.on('flush', removed)
    hook.off('flush', removed)
    hook.once('flush', single)

    hook.emit('flush', 1, 2)
    hook.emit('flush', 3)

    expect(always.mock.calls).toEqual([[1, 2], [3]])
    expect(removed).not.toHaveBeenCalled()
    expect(single.mock.calls).toEqual([[1, 2]])
  })

  it('notifies subscribers at most every 100 ms', () => {
    const { handle, hook } = setup()
    const listener = vi.fn<() => void>()
    const failing = vi.fn<() => void>(() => {
      throw new Error('boom')
    })
    const unsubscribe = handle.subscribe(listener)
    handle.subscribe(failing)

    hook.emit('app:init', {})
    hook.emit('component:added', {})
    hook.emit('component:updated', {})
    hook.emit('flush')
    expect(listener).not.toHaveBeenCalled()

    vi.advanceTimersByTime(100)
    expect(listener).toHaveBeenCalledTimes(1)
    expect(failing).toHaveBeenCalledTimes(1)

    hook.emit('flush')
    vi.advanceTimersByTime(100)
    expect(listener).toHaveBeenCalledTimes(1)

    hook.emit('component:removed', {})
    vi.advanceTimersByTime(100)
    expect(listener).toHaveBeenCalledTimes(2)

    unsubscribe()
    hook.emit('app:unmount', {})
    vi.advanceTimersByTime(100)
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it('replays Vue copies that loaded before the hook', () => {
    const connect = vi.fn<(hook: unknown) => void>()
    const { target, hook } = setup({ [REPLAY]: [connect] })

    expect(connect).toHaveBeenCalledWith(hook)
    expect(target[REPLAY]).toBeNull()
  })
})
