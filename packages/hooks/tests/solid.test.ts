import { describe, expect, it, vi } from 'vitest'
import type { SolidDev, SolidOwner } from '../src/solid'
import { solidHook } from '../src/solid'

const owner = (parent: SolidOwner | null = null, extra: object = {}): SolidOwner => ({
  owner: parent,
  owned: null,
  ...extra,
})

const fakeDev = (afterCreateOwner?: (owner: SolidOwner) => void): SolidDev => ({
  hooks: { afterCreateOwner },
  writeSignal: () => undefined,
})

describe('solid hook', () => {
  it('ignores production builds without DEV', () => {
    const handle = solidHook.install(globalThis)!
    handle.attach(undefined)
    expect(handle.detected()).toBe(false)
    expect(handle.dev).toBeUndefined()
  })

  it('records roots created after attaching and calls the previous hook', () => {
    const previous = vi.fn<(owner: SolidOwner) => void>()
    const dev = fakeDev(previous)
    const handle = solidHook.install(globalThis)!
    handle.attach(dev)
    expect(handle.detected()).toBe(true)
    expect(handle.dev).toBe(dev)

    const root = owner()
    const computation = owner(root, { fn: () => undefined })
    dev.hooks.afterCreateOwner!(root)
    dev.hooks.afterCreateOwner!(computation)

    expect(previous.mock.calls).toEqual([[root], [computation]])
    expect([...handle.roots]).toEqual([root])
    expect(handle.detached(root)).toEqual([])
  })

  it('finds the root of an owner passed to attach', () => {
    const handle = solidHook.install(globalThis)!
    const root = owner()
    const child = owner(owner(root))
    handle.attach(fakeDev(), child)
    expect([...handle.roots]).toEqual([root])
  })

  it('wraps the hook only once per DEV object', () => {
    const previous = vi.fn<(owner: SolidOwner) => void>()
    const dev = fakeDev(previous)
    const handle = solidHook.install(globalThis)!
    handle.attach(dev)
    const wrapped = dev.hooks.afterCreateOwner
    handle.attach(dev)
    expect(dev.hooks.afterCreateOwner).toBe(wrapped)

    dev.hooks.afterCreateOwner!(owner())
    expect(previous).toHaveBeenCalledTimes(1)
  })

  it('keeps detached roots per parent and drops disposed ones', () => {
    const dev = fakeDev()
    const handle = solidHook.install(globalThis)!
    handle.attach(dev)

    const parent = owner()
    const alive = owner(parent, { owned: [] })
    const disposed = owner(parent)
    dev.hooks.afterCreateOwner!(alive)
    dev.hooks.afterCreateOwner!(disposed)

    expect(handle.detached(parent)).toEqual([alive])
    expect(handle.detached(owner())).toEqual([])
    expect(handle.roots.has(alive)).toBe(false)
  })
})
