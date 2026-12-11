import { describe, expect, it } from 'vitest'
import { collectIssues } from '../src/collect'
import type { Issue } from '../src/issues'

class FakeReportingObserver {
  static last?: FakeReportingObserver
  observing = false
  constructor(
    readonly callback: (reports: Report[]) => void,
    readonly options: ReportingObserverOptions,
  ) {
    FakeReportingObserver.last = this
  }
  observe() {
    this.observing = true
  }
  disconnect() {
    this.observing = false
  }
}

class FakePerformanceObserver {
  static last?: FakePerformanceObserver
  observing = false
  constructor(readonly callback: (list: { getEntries(): unknown[] }) => void) {
    FakePerformanceObserver.last = this
  }
  observe(options: { type?: string }) {
    if (!options.type) throw new TypeError()
    this.observing = true
  }
  disconnect() {
    this.observing = false
  }
}

function start(protocol = 'https:') {
  const issues: Array<[Issue, string]> = []
  const win = {
    document,
    location: { protocol },
    addEventListener: window.addEventListener.bind(window),
    removeEventListener: window.removeEventListener.bind(window),
    ReportingObserver: FakeReportingObserver,
    PerformanceObserver: FakePerformanceObserver,
    performance: { getEntriesByType: () => [] },
  } as unknown as Window & typeof globalThis
  const stop = collectIssues(win, (issue, origin) => issues.push([issue, origin]))
  return { issues, stop }
}

function fail(src: string) {
  const image = document.createElement('img')
  image.src = src
  document.body.append(image)
  image.dispatchEvent(new Event('error'))
  image.remove()
}

describe('collectIssues', () => {
  it('collects failed resources and CSP events until stopped', () => {
    const { issues, stop } = start()
    fail('http://cdn.test/a.png')
    const violation = Object.assign(new Event('securitypolicyviolation', { bubbles: true }), {
      blockedURI: 'eval',
      effectiveDirective: 'script-src',
      disposition: 'enforce',
    })
    document.body.dispatchEvent(violation)
    expect(issues.map(([issue, origin]) => [issue.kind, origin])).toEqual([
      ['mixed-content', 'event'],
      ['csp', 'event'],
    ])
    stop()
    fail('https://cdn.test/b.png')
    expect(issues).toHaveLength(2)
  })

  it('observes buffered reports and timing entries, and disconnects', () => {
    const { issues, stop } = start()
    const reports = FakeReportingObserver.last!
    expect(reports.options).toEqual({
      types: ['deprecation', 'intervention', 'csp-violation', 'permissions-policy-violation'],
      buffered: true,
    })
    reports.callback([
      { type: 'intervention', body: { id: 'X', message: 'blocked' } } as unknown as Report,
      { type: 'crash', body: {} } as unknown as Report,
    ])
    FakePerformanceObserver.last!.callback({
      getEntries: () => [
        { name: 'http://cdn.test/a.js', initiatorType: 'script' },
        { name: 'https://cdn.test/b.js', initiatorType: 'script' },
      ],
    })
    expect(issues.map(([issue, origin]) => [issue.kind, origin])).toEqual([
      ['intervention', 'report'],
      ['mixed-content', 'timing'],
    ])
    stop()
    expect(reports.observing).toBe(false)
    expect(FakePerformanceObserver.last!.observing).toBe(false)
  })

  it('replays early events with the time they happened', () => {
    const image = document.createElement('img')
    image.src = 'https://cdn.test/early.png'
    const failed = new Event('error')
    Object.defineProperty(failed, 'target', { value: image })
    Object.defineProperty(failed, 'timeStamp', { value: 250 })
    const scriptError = new Event('error')
    Object.defineProperty(scriptError, 'target', { value: window })
    const violation = Object.assign(new Event('securitypolicyviolation'), {
      blockedURI: 'inline',
      effectiveDirective: 'style-src',
    })
    Object.defineProperty(violation, 'timeStamp', { value: 400 })

    const seen: Array<[string, string, number | undefined]> = []
    const win = {
      document,
      location: { protocol: 'http:' },
      addEventListener: window.addEventListener.bind(window),
      removeEventListener: window.removeEventListener.bind(window),
      performance: { now: () => 1000 },
    } as unknown as Window & typeof globalThis
    const before = Date.now()
    const stop = collectIssues(
      win,
      (issue, origin, time) => seen.push([issue.title, origin, time]),
      [failed, scriptError, violation],
    )
    const after = Date.now()

    expect(seen.map(([title, origin]) => [title, origin])).toEqual([
      ['<img> https://cdn.test/early.png', 'event'],
      ['style-src blocked inline', 'event'],
    ])
    expect(seen[0]![2]).toBeGreaterThanOrEqual(before - 750)
    expect(seen[0]![2]).toBeLessThanOrEqual(after - 750)
    expect(seen[1]![2]! - seen[0]![2]!).toBeGreaterThanOrEqual(149)
    expect(seen[1]![2]! - seen[0]![2]!).toBeLessThanOrEqual(151)

    fail('https://cdn.test/late.png')
    expect(seen[2]).toEqual(['<img> https://cdn.test/late.png', 'event', undefined])
    stop()
  })

  it('skips resource timing on http pages', () => {
    FakePerformanceObserver.last = undefined
    const { issues, stop } = start('http:')
    fail('http://cdn.test/a.png')
    expect(FakePerformanceObserver.last).toBeUndefined()
    expect(issues[0]![0].kind).toBe('resource')
    stop()
  })
})
