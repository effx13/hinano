import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { tanstackFormHook } from '../src/tanstack'
import type { TanstackFormHookHandle } from '../src/tanstack'

const install = (target: EventTarget) =>
  tanstackFormHook.install(target as never) as TanstackFormHookHandle

const send = (target: EventTarget, type: string, payload: object, pluginId = 'form-devtools') =>
  target.dispatchEvent(
    new CustomEvent('tanstack-dispatch-event', {
      detail: { type: `${pluginId}:${type}`, payload, pluginId },
    }),
  )

describe('tanstack-form hook', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  it('answers the handshake after other listeners had a chance to', () => {
    const target = new EventTarget()
    install(target)
    const connected = vi.fn<() => void>()
    target.addEventListener('tanstack-connect-success', connected)

    target.dispatchEvent(new Event('tanstack-connect'))
    vi.advanceTimersByTime(2000)
    expect(connected).not.toHaveBeenCalled()
    vi.advanceTimersByTime(2000)
    expect(connected).toHaveBeenCalledOnce()
  })

  it('uses the page-provided event target', () => {
    const own = new EventTarget()
    const hook = install(Object.assign(new EventTarget(), { __TANSTACK_EVENT_TARGET__: own }))
    send(own, 'form-api', { id: 'a' })
    expect(hook.detected()).toBe(true)
  })

  it('ignores events of other TanStack devtools', () => {
    const target = new EventTarget()
    const hook = install(target)
    send(target, 'anything', { id: 'a' }, 'pacer')
    expect(hook.detected()).toBe(false)
  })

  it('keeps the latest state of each form and its last submissions', () => {
    const target = new EventTarget()
    const hook = install(target)
    send(target, 'form-api', { id: 'a', state: 1 })
    send(target, 'form-api', { id: 'b', state: 1 })
    send(target, 'form-state', { id: 'a', state: 2 })
    for (let i = 1; i <= 30; i++) send(target, 'form-submission', { id: 'a', submissionAttempt: i })

    const payloads = [...hook.events.values()].map((event) => event.detail.payload)
    expect(payloads.slice(0, 2)).toEqual([
      { id: 'b', state: 1 },
      { id: 'a', state: 2 },
    ])
    expect(payloads.slice(2).map((payload) => payload.submissionAttempt)).toEqual(
      Array.from({ length: 20 }, (_, index) => index + 11),
    )
  })

  it('stays bounded when forms come and go', () => {
    const target = new EventTarget()
    const hook = install(target)
    for (let i = 0; i < 300; i++) send(target, 'form-api', { id: `form${i}` })
    expect(hook.events.size).toBe(99)
    expect([...hook.events.values()][98]!.detail.payload.id).toBe('form299')
  })
})
