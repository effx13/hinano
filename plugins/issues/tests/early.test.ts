import { afterEach, describe, expect, it, vi } from 'vitest'
import { createEarlyIssues, whenIssue } from '../src/early'
import type { EarlyIssues } from '../src/early'

function failImage() {
  const image = document.createElement('img')
  document.body.append(image)
  image.dispatchEvent(new Event('error'))
  image.remove()
}

const violate = () =>
  document.body.dispatchEvent(new Event('securitypolicyviolation', { bubbles: true }))

describe('createEarlyIssues', () => {
  it('buffers CSP violations and failed loads only while watching', () => {
    const early = createEarlyIssues()
    failImage()
    expect(early.events).toHaveLength(0)

    early.watch(true)
    early.watch(true)
    failImage()
    violate()
    window.dispatchEvent(new Event('error'))
    expect(early.events.map((event) => event.type)).toEqual(['error', 'securitypolicyviolation'])

    early.watch(false)
    failImage()
    violate()
    expect(early.events).toHaveLength(2)
  })

  it('stops at the limit but keeps notifying', () => {
    const early = createEarlyIssues(2)
    const notify = vi.fn<() => void>()
    early.notify = notify
    early.watch(true)
    failImage()
    failImage()
    failImage()
    window.dispatchEvent(new Event('error'))
    expect(early.events).toHaveLength(2)
    expect(notify).toHaveBeenCalledTimes(3)
    early.watch(false)
  })
})

const buffer = (): EarlyIssues => ({ events: [], watch: () => undefined })

const entries = (names: string[]) =>
  ({ getEntries: () => names.map((name) => ({ name })) }) as never

describe('whenIssue', () => {
  const observers: Array<{ callback: (...args: never[]) => void; connected: boolean }> = []

  class FakeObserver {
    connected = true
    constructor(
      readonly callback: (...args: never[]) => void,
      readonly options?: object,
    ) {
      observers.push(this)
    }
    observe() {}
    disconnect() {
      this.connected = false
    }
  }

  afterEach(() => {
    observers.length = 0
    vi.unstubAllGlobals()
  })

  it('fires once for an event that was already buffered', () => {
    vi.stubGlobal('ReportingObserver', FakeObserver)
    const early = buffer()
    early.events.push(new Event('error'))
    const found = vi.fn<() => void>()
    whenIssue(early, found)
    expect(found).toHaveBeenCalledOnce()
    expect(early.notify).toBeUndefined()
    expect(observers.every((observer) => !observer.connected)).toBe(true)
  })

  it('fires on the first new event or report, then stops watching', () => {
    vi.stubGlobal('ReportingObserver', FakeObserver)
    const early = buffer()
    const found = vi.fn<() => void>()
    whenIssue(early, found)
    expect(found).not.toHaveBeenCalled()
    expect(observers[0]).toMatchObject({
      options: {
        types: ['deprecation', 'intervention', 'csp-violation', 'permissions-policy-violation'],
        buffered: true,
      },
    })

    const notify = early.notify!
    observers[0]!.callback()
    notify()
    expect(found).toHaveBeenCalledOnce()
    expect(early.notify).toBeUndefined()
    expect(observers[0]!.connected).toBe(false)
  })

  it('watches for http: resources on https pages only', () => {
    vi.stubGlobal('ReportingObserver', undefined)
    vi.stubGlobal('PerformanceObserver', FakeObserver)
    const found = vi.fn<() => void>()
    whenIssue(buffer(), found)
    expect(observers).toHaveLength(0)

    vi.stubGlobal('location', { protocol: 'https:' })
    whenIssue(buffer(), found)
    observers[0]!.callback(entries(['https://cdn.test/a.js']))
    expect(found).not.toHaveBeenCalled()
    observers[0]!.callback(entries(['https://cdn.test/a.js', 'http://cdn.test/b.js']))
    expect(found).toHaveBeenCalledOnce()
    expect(observers[0]!.connected).toBe(false)
  })

  it('stops without firing, and works where the observers are missing', () => {
    vi.stubGlobal('ReportingObserver', undefined)
    const early = buffer()
    const found = vi.fn<() => void>()
    const stop = whenIssue(early, found)
    const notify = early.notify!
    stop()
    stop()
    notify()
    expect(found).not.toHaveBeenCalled()
    expect(early.notify).toBeUndefined()
  })
})
