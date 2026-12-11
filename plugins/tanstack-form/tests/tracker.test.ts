import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTracker } from '../src/tracker'

const event = (type: string, payload: object) =>
  new CustomEvent('tanstack-dispatch-event', {
    detail: {
      type: `form-devtools:${type}`,
      payload: payload as { id: string },
      pluginId: 'form-devtools',
    },
  })

function fakeForm(bus: EventTarget, id: string) {
  const form = { state: { values: { n: 0 } } as Record<string, unknown>, resets: 0 }
  const on = (type: string, run: () => void) => {
    const listener = (e: Event) => (e as CustomEvent).detail.payload.id === id && run()
    bus.addEventListener(`form-devtools:${type}`, listener)
    return () => bus.removeEventListener(`form-devtools:${type}`, listener)
  }
  const api = () => event('form-api', { id, state: form.state, options: {} })
  const offs = [
    on('request-form-state', () => bus.dispatchEvent(api())),
    on('request-form-reset', () => void form.resets++),
  ]
  return Object.assign(form, {
    api,
    set(n: number) {
      form.state = { values: { n } }
    },
    leave: () => offs.forEach((off) => off()),
  })
}

describe('createTracker', () => {
  let bus: EventTarget
  beforeEach(() => {
    bus = new EventTarget()
    vi.useFakeTimers()
  })
  afterEach(() => void vi.useRealTimers())

  const track = (recorded: CustomEvent[] = []) => {
    const changed = vi.fn<() => void>()
    const tracker = createTracker(bus, () => recorded, changed)
    tracker.start()
    return { tracker, changed }
  }
  const values = (tracker: ReturnType<typeof createTracker>) =>
    tracker.forms().map((form) => (form.state.values as { n: number }).n)

  it('catches up on recorded events with the current state', () => {
    const form = fakeForm(bus, 'a')
    const submission = event('form-submission', { id: 'a', submissionAttempt: 1, successful: true })
    const { tracker } = track([submission, form.api()])
    expect(tracker.forms()[0]!.submissions).toHaveLength(1)

    tracker.stop()
    form.set(5)
    tracker.start()
    expect(values(tracker)).toEqual([5])
    expect(tracker.forms()[0]!.mounted).toBe(true)
  })

  it('marks forms that no longer answer as unmounted', () => {
    const form = fakeForm(bus, 'a')
    const recorded = [form.api()]
    form.leave()
    expect(track(recorded).tracker.forms()[0]!.mounted).toBe(false)
  })

  it('refreshes the other forms after an update', () => {
    const a = fakeForm(bus, 'a')
    const b = fakeForm(bus, 'b')
    const { tracker } = track([a.api(), b.api()])
    a.set(1)
    b.set(2)
    bus.dispatchEvent(event('form-state', { id: 'b', state: b.state }))
    expect(values(tracker)).toEqual([0, 2])
    vi.advanceTimersByTime(400)
    expect(values(tracker)).toEqual([1, 2])
  })

  it('handles unmount, a late update and a remount', () => {
    const form = fakeForm(bus, 'a')
    const { tracker } = track([form.api()])
    const mounted = () => tracker.forms()[0]!.mounted
    bus.dispatchEvent(event('form-unmounted', { id: 'a' }))
    bus.dispatchEvent(event('form-state', { id: 'a', state: {} }))
    expect(mounted()).toBe(false)
    bus.dispatchEvent(form.api())
    expect(mounted()).toBe(true)
  })

  it('records submissions with a reason and keeps the last 20', () => {
    const form = fakeForm(bus, 'a')
    const { tracker } = track([form.api()])
    const error = new Error('boom')
    for (let i = 1; i <= 24; i++) {
      bus.dispatchEvent(
        event('form-submission', {
          id: 'a',
          submissionAttempt: i,
          successful: false,
          stage: 'inflight',
          onError: error,
        }),
      )
    }
    const { submissions } = tracker.forms()[0]!
    expect(submissions).toHaveLength(20)
    expect(submissions[19]).toMatchObject({
      attempt: 24,
      reason: 'onSubmit threw',
      errors: [error],
    })
  })

  it('keeps at most five unmounted forms', () => {
    const { tracker } = track()
    for (let i = 0; i < 12; i++) {
      bus.dispatchEvent(event('form-api', { id: `f${i}`, state: {}, options: {} }))
      bus.dispatchEvent(event('form-unmounted', { id: `f${i}` }))
    }
    expect(tracker.forms().map((form) => form.id)).toEqual(['f7', 'f8', 'f9', 'f10', 'f11'])
  })

  it('sends commands to one form and goes silent after stop', () => {
    const a = fakeForm(bus, 'a')
    const b = fakeForm(bus, 'b')
    const { tracker, changed } = track([a.api(), b.api()])
    tracker.command('request-form-reset', 'b')
    expect([a.resets, b.resets]).toEqual([0, 1])

    tracker.stop()
    changed.mockClear()
    bus.dispatchEvent(a.api())
    expect(changed).not.toHaveBeenCalled()
  })
})
