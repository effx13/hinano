import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { preactHook } from '../src/preact'

const KEY = '__PREACT_DEVTOOLS__'

type Options = Record<string, ((...args: unknown[]) => unknown) | undefined>

interface FakePreactDevtools {
  attachPreact(version: string, options: Options, config: { Fragment?: unknown }): void
}

const Fragment = () => null

function setup() {
  const target = {} as typeof globalThis & Record<string, unknown>
  const handle = preactHook.install(target)!
  return { handle, devtools: target[KEY] as FakePreactDevtools }
}

describe('preact hook', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('leaves an existing hook alone', () => {
    expect(preactHook.install({ [KEY]: {} } as never)).toBeUndefined()
  })

  it('records renderers when Preact attaches', () => {
    const { handle, devtools } = setup()
    expect(handle.detected()).toBe(false)

    devtools.attachPreact('10.27.2', {}, { Fragment })
    expect(handle.renderers).toEqual([{ version: '10.27.2', Fragment }])
    expect(handle.detected()).toBe(true)
  })

  it('records render containers and keeps the original option hooks', () => {
    const { handle, devtools } = setup()
    const root = vi.fn<(...args: unknown[]) => unknown>(() => 'root')
    const options: Options = { __: root }
    devtools.attachPreact('10.27.2', options, {})

    const element = document.createElement('div')
    expect(options.__!('vnode', element)).toBe('root')
    options.__!('vnode', element)
    options.__!('vnode', document)
    options.__!('vnode', undefined)

    expect(root).toHaveBeenCalledTimes(4)
    expect(root).toHaveBeenCalledWith('vnode', element)
    expect(handle.containers).toEqual([element, document.documentElement])
  })

  it('notifies subscribers after commits, at most every 100 ms', () => {
    const { handle, devtools } = setup()
    const commit = vi.fn<(...args: unknown[]) => unknown>()
    const options: Options = { __c: commit }
    const listener = vi.fn<() => void>()
    handle.subscribe(listener)

    devtools.attachPreact('10.27.2', options, {})
    vi.advanceTimersByTime(100)
    expect(listener).toHaveBeenCalledTimes(1)

    options.__c!('vnode', [])
    options.__c!('vnode', [])
    expect(commit).toHaveBeenCalledTimes(2)
    expect(listener).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(100)
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it('stops notifying after unsubscribing', () => {
    const { handle, devtools } = setup()
    const options: Options = {}
    const listener = vi.fn<() => void>()
    const unsubscribe = handle.subscribe(listener)
    devtools.attachPreact('10.27.2', options, {})
    unsubscribe()

    options.__c!('vnode', [])
    vi.advanceTimersByTime(100)
    expect(listener).not.toHaveBeenCalled()
  })
})
