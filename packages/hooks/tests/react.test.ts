import { describe, expect, it, vi } from 'vitest'
import type { ReactFiberRoot, ReactHookTarget } from '../src/react'
import { createReactStub, reactHook } from '../src/react'

const KEY = '__REACT_DEVTOOLS_GLOBAL_HOOK__'

const mounted = (): ReactFiberRoot => ({ current: { memoizedState: { element: {} } } })

function fakeTarget(): ReactHookTarget &
  Record<string, ReturnType<typeof vi.fn<(...args: unknown[]) => void>>> {
  return {
    onCommitFiberRoot: vi.fn<(...args: unknown[]) => void>(),
    onCommitFiberUnmount: vi.fn<(...args: unknown[]) => void>(),
    onPostCommitFiberRoot: vi.fn<(...args: unknown[]) => void>(),
    setStrictMode: vi.fn<(...args: unknown[]) => void>(),
  }
}

describe('react hook', () => {
  it('installs a configurable stub and detects renderers', () => {
    const target = {} as typeof globalThis
    const handle = reactHook.install(target)!
    const host = target as unknown as Record<string, unknown>

    expect(host[KEY]).toBe(handle.stub)
    expect(Object.getOwnPropertyDescriptor(target, KEY)?.configurable).toBe(true)
    expect(handle.detected()).toBe(false)

    handle.stub!.inject({ version: '19.0.0' })
    expect(handle.detected()).toBe(true)
  })

  it('leaves an existing hook alone', () => {
    const existing = { renderers: new Map() }
    const target = { [KEY]: existing } as unknown as typeof globalThis
    const handle = reactHook.install(target)!

    expect(handle.stub).toBeUndefined()
    expect((target as unknown as Record<string, unknown>)[KEY]).toBe(existing)
    expect(handle.detected()).toBe(false)

    existing.renderers.set(1, {})
    expect(handle.detected()).toBe(true)
  })

  it('records mounted roots and drops unmounted ones', () => {
    const stub = createReactStub()
    const id = stub.inject({})
    const root = mounted()

    stub.onCommitFiberRoot(id, root)
    expect([...stub.getFiberRoots(id)]).toEqual([root])

    root.current.memoizedState = { element: null }
    stub.onCommitFiberRoot(id, root)
    expect(stub.getFiberRoots(id).size).toBe(0)
  })

  it('stays inert until a target is set, then forwards with mapped ids', () => {
    const stub = createReactStub()
    const id = stub.inject({})
    const root = mounted()
    const target = fakeTarget()

    stub.onCommitFiberRoot(id, root)
    expect(target.onCommitFiberRoot).not.toHaveBeenCalled()

    stub.ids.set(id, 7)
    stub.target = target
    stub.onCommitFiberRoot(id, root, 1, false)
    stub.onCommitFiberUnmount(id, 'fiber')
    stub.onPostCommitFiberRoot(id, root)
    stub.setStrictMode(id, true)

    expect(target.onCommitFiberRoot).toHaveBeenCalledWith(7, root, 1, false)
    expect(target.onCommitFiberUnmount).toHaveBeenCalledWith(7, 'fiber')
    expect(target.onPostCommitFiberRoot).toHaveBeenCalledWith(7, root)
    expect(target.setStrictMode).toHaveBeenCalledWith(7, true)

    stub.target = null
    stub.onCommitFiberRoot(id, root)
    expect(target.onCommitFiberRoot).toHaveBeenCalledTimes(1)
  })

  it('caps the number of recorded renderers', () => {
    const stub = createReactStub()
    const ids = Array.from({ length: 40 }, () => stub.inject({}))

    expect(new Set(ids).size).toBe(40)
    expect(stub.renderers.size).toBe(16)

    stub.onCommitFiberRoot(ids[39]!, mounted())
    expect(stub.roots.has(ids[39]!)).toBe(false)
  })
})
