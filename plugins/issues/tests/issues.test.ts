import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createIssueStore,
  formatSource,
  fromReport,
  fromResourceEntry,
  fromResourceError,
  fromViolation,
  groupIssues,
  isInsecureUrl,
  shortUrl,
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
  it('reads permissions policy violations', () => {
    const body = { featureId: 'geolocation', disposition: 'enforce', sourceFile: null }
    const type = 'permissions-policy-violation'
    expect(fromReport({ type, body })).toMatchObject({
      kind: 'permissions',
      title: 'geolocation',
      id: 'geolocation',
      disposition: 'enforce',
    })
    expect(fromReport({ type, body: { ...body, message: 'Not allowed.' } })?.title).toBe(
      'Not allowed.',
    )
  })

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
  it('names the HTTP status where the browser tells it', () => {
    const image = document.createElement('img')
    image.src = 'https://a.test/status.png'
    const timings = vi.spyOn(performance, 'getEntriesByName')
    const message = () => fromResourceError(image, true)?.message
    timings.mockReturnValue([{ responseStatus: 404 }] as unknown as PerformanceEntryList)
    expect(message()).toBe('The resource failed to load (HTTP status 404).')
    timings.mockReturnValue([{ responseStatus: 0 }] as unknown as PerformanceEntryList)
    expect(message()).toBe('The resource failed to load.')
    timings.mockRestore()
  })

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

describe('long values', () => {
  const data = `data:image/png;base64,${'A'.repeat(5000)}`
  const short = `${data.slice(0, 64)}…`

  it('cuts data: and blob: URLs to 64 characters and other URLs to 1000', () => {
    expect(shortUrl(data)).toBe(short)
    expect(shortUrl(`BLOB:${'b'.repeat(100)}`)).toHaveLength(65)
    expect(shortUrl('data:text/plain,hi')).toBe('data:text/plain,hi')
    expect(shortUrl(`https://a.test/${'x'.repeat(2000)}`)).toHaveLength(1001)
    expect(shortUrl('https://a.test/a.png')).toBe('https://a.test/a.png')
    expect(shortUrl('')).toBeUndefined()
    expect(shortUrl(null)).toBeUndefined()
  })

  it('keeps inline URLs out of failed resource titles and urls', () => {
    const image = document.createElement('img')
    image.src = data
    expect(fromResourceError(image, true)).toMatchObject({
      kind: 'resource',
      title: `<img> ${short}`,
      url: short,
    })
  })

  it('keeps inline URLs out of CSP titles and caps the other fields', () => {
    const issue = fromViolation({
      blockedURI: data,
      effectiveDirective: 'img-src',
      sourceFile: `https://a.test/${'s'.repeat(3000)}`,
      sample: 'x'.repeat(3000),
    })
    expect(issue.title).toBe(`img-src blocked ${short}`)
    expect(issue.url).toBe(short)
    expect(issue.source).toHaveLength(1001)
    expect(issue.sample).toHaveLength(1001)
  })

  it('caps report messages', () => {
    const issue = fromReport({ type: 'deprecation', body: { message: 'm'.repeat(5000) } })
    expect(issue!.title).toHaveLength(1001)
    expect(issue!.title.endsWith('…')).toBe(true)
  })
})

describe('mixed content', () => {
  it.each([
    'http://localhost/a.js',
    'http://localhost:5173/a.js',
    'http://LOCALHOST',
    'http://app.localhost:3000/',
    'http://127.0.0.1/a.js',
    'http://127.12.0.9:8080/a.js',
    'http://[::1]:8080/a.js',
    'http://user:pass@localhost/a.js',
    'https://cdn.test/a.js',
    'data:text/plain,http://cdn.test',
  ])('does not flag %s', (url) => {
    expect(isInsecureUrl(url)).toBe(false)
    expect(fromResourceEntry({ name: url }, true)).toBeUndefined()
  })

  it.each([
    'http://cdn.test/a.js',
    'HTTP://cdn.test/a.js',
    'http://localhost.evil.test/a.js',
    'http://notlocalhost/a.js',
    'http://127.0.0.1.evil.test/a.js',
    'http://1270.0.0.1/a.js',
    'http://evil.test/?http://localhost/',
    'http://evil.test@cdn.test/',
  ])('flags %s', (url) => {
    expect(isInsecureUrl(url)).toBe(true)
    expect(fromResourceEntry({ name: url }, true)?.kind).toBe('mixed-content')
  })

  it('reports a failed loopback load as a failed resource, not mixed content', () => {
    const image = document.createElement('img')
    image.src = 'http://localhost:5173/missing.png'
    expect(fromResourceError(image, true)?.kind).toBe('resource')
  })
})

describe('createIssueStore times', () => {
  it('uses the given time for replayed issues', () => {
    const store = createIssueStore(10, () => 5000)
    store.add({ kind: 'resource', title: 'a' }, 'event', 1200)
    store.add({ kind: 'resource', title: 'b' })
    expect(store.list().map((entry) => [entry.first, entry.last])).toEqual([
      [1200, 1200],
      [5000, 5000],
    ])
  })
})
