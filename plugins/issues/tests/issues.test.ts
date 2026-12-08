import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createIssueStore,
  formatSource,
  fromReport,
  fromResourceEntry,
  fromResourceError,
  fromViolation,
  groupIssues,
  throttle,
} from '../src/issues'

describe('fromViolation', () => {
  it('normalizes events and reports to the same issue', () => {
    const event = fromViolation({
      blockedURI: 'inline',
      effectiveDirective: 'script-src-elem',
      violatedDirective: 'script-src',
      sourceFile: 'https://a.test/app.js',
      lineNumber: 3,
      columnNumber: 0,
      disposition: 'enforce',
      sample: '',
    })
    const report = fromReport({
      type: 'csp-violation',
      body: {
        blockedURL: 'inline',
        effectiveDirective: 'script-src-elem',
        sourceFile: 'https://a.test/app.js',
        lineNumber: 3,
        columnNumber: null,
        disposition: 'enforce',
        sample: null,
      },
    })
    expect(event).toEqual(report)
    expect(event).toEqual({
      kind: 'csp',
      title: 'script-src-elem blocked inline',
      url: 'inline',
      directive: 'script-src-elem',
      disposition: 'enforce',
      source: 'https://a.test/app.js',
      line: 3,
      column: undefined,
      sample: undefined,
    })
  })

  it('marks report-only violations', () => {
    expect(fromViolation({ disposition: 'report', violatedDirective: 'img-src' }).title).toBe(
      '[Report only] img-src blocked a resource',
    )
  })
})

describe('fromReport', () => {
  it('reads deprecations and interventions', () => {
    expect(
      fromReport({
        type: 'deprecation',
        body: {
          id: 'UnloadHandler',
          message: 'Unload event listeners are deprecated.',
          sourceFile: 'https://a.test/x.js',
          lineNumber: 10,
          columnNumber: 2,
          anticipatedRemoval: null,
        },
      }),
    ).toMatchObject({
      kind: 'deprecation',
      title: 'Unload event listeners are deprecated.',
      id: 'UnloadHandler',
      line: 10,
      column: 2,
      removal: undefined,
    })
    expect(fromReport({ type: 'intervention', body: { id: 'X' } })).toMatchObject({
      kind: 'intervention',
      title: 'X',
    })
  })

  it('ignores other report types', () => {
    expect(fromReport({ type: 'crash', body: {} })).toBeUndefined()
  })
})

describe('resources', () => {
  it('reads failed elements and flags http on https pages', () => {
    const image = document.createElement('img')
    image.src = 'http://cdn.test/a.png'
    expect(fromResourceError(image, false)).toMatchObject({
      kind: 'resource',
      title: '<img> http://cdn.test/a.png',
      element: 'img',
    })
    expect(fromResourceError(image, true)?.kind).toBe('mixed-content')
    expect(fromResourceError(document.createElement('img'), true)).toBeUndefined()
  })

  it('flags insecure timing entries on secure pages only', () => {
    const entry = { name: 'http://cdn.test/a.js', initiatorType: 'script' }
    expect(fromResourceEntry(entry, false)).toBeUndefined()
    expect(fromResourceEntry({ ...entry, name: 'https://cdn.test/a.js' }, true)).toBeUndefined()
    expect(fromResourceEntry(entry, true)).toMatchObject({
      kind: 'mixed-content',
      url: 'http://cdn.test/a.js',
    })
  })
})

describe('formatSource', () => {
  it('joins the known parts', () => {
    expect(formatSource({ kind: 'csp', title: '', source: 'a.js', line: 3, column: 4 })).toBe(
      'a.js:3:4',
    )
    expect(formatSource({ kind: 'csp', title: '', source: 'a.js', column: 4 })).toBe('a.js')
    expect(formatSource({ kind: 'csp', title: '' })).toBeUndefined()
  })
})

describe('createIssueStore', () => {
  it('dedupes with a count and keeps the first and last time', () => {
    let time = 1
    const store = createIssueStore(10, () => time++)
    expect(store.add({ kind: 'resource', title: 'a', message: 'one' })).toBe(true)
    expect(store.add({ kind: 'resource', title: 'a', message: 'two' })).toBe(true)
    expect(store.list()).toMatchObject([
      { title: 'a', count: 2, first: 1, last: 2, message: 'one' },
    ])
  })

  it('counts the same problem from two origins once', () => {
    const store = createIssueStore()
    const issue = { kind: 'csp', title: 'x' } as const
    store.add(issue, 'event')
    expect(store.add(issue, 'report')).toBe(false)
    store.add(issue, 'event')
    store.add(issue, 'report')
    expect(store.add(issue, 'report')).toBe(true)
    expect(store.list()[0]!.count).toBe(3)
  })

  it('drops the oldest beyond the limit and clears', () => {
    const store = createIssueStore(2)
    for (const title of ['a', 'b', 'c']) store.add({ kind: 'resource', title })
    expect(store.list().map((entry) => entry.title)).toEqual(['b', 'c'])
    store.clear()
    expect(store.size()).toBe(0)
  })
})

describe('groupIssues', () => {
  it('groups by kind in a fixed order with totals', () => {
    const store = createIssueStore()
    store.add({ kind: 'deprecation', title: 'd' })
    store.add({ kind: 'csp', title: 'c' })
    store.add({ kind: 'csp', title: 'c' })
    store.add({ kind: 'csp', title: 'e' })
    expect(
      groupIssues(store.list()).map(({ kind, label, issues, count }) => [
        kind,
        label,
        issues.length,
        count,
      ]),
    ).toEqual([
      ['csp', 'Content Security Policy', 2, 3],
      ['deprecation', 'Deprecations', 1, 1],
    ])
  })
})

describe('throttle', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('runs once per window and can be cancelled', () => {
    vi.useFakeTimers()
    const fn = vi.fn<() => void>()
    const run = throttle(fn, 100)
    run()
    run()
    vi.advanceTimersByTime(100)
    expect(fn).toHaveBeenCalledTimes(1)
    run()
    run.cancel()
    vi.advanceTimersByTime(100)
    expect(fn).toHaveBeenCalledTimes(1)
  })
})
