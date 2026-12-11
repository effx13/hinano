import { describe, expect, it } from 'vitest'
import type { Evidence, Hint, Situation, Timing } from '../src/model'
import {
  applyEvidence,
  isPrefetchRequest,
  linkKinds,
  linkStatus,
  matchesRule,
  pageOf,
  parseRules,
  prefetchedPages,
  ruleLabel,
  stateOf,
  summarize,
  warningsOf,
} from '../src/model'

const URL_A = 'https://example.com/a'

const hint = (extra: Partial<Hint> = {}): Hint => ({
  key: 'x',
  kind: 'prefetch',
  url: URL_A,
  count: 1,
  time: 1000,
  page: '/',
  here: true,
  ...extra,
})

const timing = (extra: Partial<Timing> = {}): Timing => ({
  initiator: 'link',
  transfer: 500,
  decoded: 400,
  duration: 12,
  status: 200,
  ...extra,
})

const evidence = (extra: Partial<Evidence> = {}): Evidence => ({
  timings: new Map(),
  visits: [],
  urls: new Set(),
  origins: new Set(),
  ...extra,
})

const situation: Situation = { now: 10_000, loadedAt: 2000, unsupported: new Set() }

describe('pageOf', () => {
  it('drops what does not change the page', () => {
    expect(pageOf('https://example.com/a/?_rsc=1x#top')).toBe(URL_A)
    expect(pageOf('https://example.com/')).toBe('https://example.com')
    expect(pageOf('https://example.com/a?q=1&_rsc=2')).toBe(`${URL_A}?q=1`)
  })

  it('maps Next.js data URLs to pages', () => {
    expect(pageOf('https://example.com/_next/data/b1/a.json')).toBe(URL_A)
    expect(pageOf('https://example.com/docs/_next/data/b1/index.json')).toBe(
      'https://example.com/docs',
    )
  })
})

describe('sources', () => {
  it('reads link kinds', () => {
    expect(linkKinds('dns-prefetch PRECONNECT')).toEqual(['dns-prefetch', 'preconnect'])
    expect(linkKinds('stylesheet')).toEqual([])
  })

  it('recognizes prefetch headers', () => {
    expect(isPrefetchRequest({ 'Next-Router-Prefetch': '1' })).toBe(true)
    expect(isPrefetchRequest({ Purpose: 'prefetch' })).toBe(true)
    expect(isPrefetchRequest({ 'X-Moz': 'prefetch' })).toBe(true)
    expect(isPrefetchRequest({ 'x-middleware-prefetch': '1' })).toBe(true)
    expect(isPrefetchRequest({ accept: 'text/html', purpose: 'other' })).toBe(false)
  })

  it('parses speculation rules', () => {
    const { rules, errors } = parseRules(
      JSON.stringify({
        prefetch: [
          { urls: ['/a', 'http://['] },
          'bad',
          { urls: ['/a'], where: {} },
          { urls: ['/a'], eagerness: 'soon' },
          { where: { or: [{ href: '/x' }] } },
          {},
        ],
        prerender: [{ where: { href_matches: '/b/*' } }, { source: 'document' }],
        prerender_until_script: {},
      }),
      'https://example.com/x',
    )
    expect(rules.map((rule) => [rule.kind, rule.urls, rule.eagerness])).toEqual([
      ['speculative prefetch', [URL_A], 'immediate'],
      ['speculative prerender', [], 'conservative'],
      ['speculative prerender', [], 'conservative'],
    ])
    expect(errors).toEqual([
      '"prefetch" rule 2: not an object',
      '"prefetch" rule 3: needs either "urls" or "where"',
      '"prefetch" rule 4: "eagerness" must be one of immediate, eager, moderate, conservative',
      '"prefetch" rule 5: "where" needs exactly one of and, or, not, href_matches, selector_matches',
      '"prefetch" rule 6: needs either "urls" or "where"',
      '"prerender_until_script" is not a list',
    ])
    expect(ruleLabel(rules[1]!.where!)).toBe('Links matching /b/*')
    expect(parseRules('{', URL_A).errors[0]).toMatch(/^The script is not valid JSON: /)
    expect(parseRules('null', URL_A).errors).toEqual(['The script is not a JSON object'])
  })

  it('evaluates rule conditions', () => {
    const link = document.createElement('a')
    link.className = 'no'
    expect(matchesRule({ and: [] }, link, URL_A)).toBe(true)
    expect(matchesRule({ not: { selector_matches: '.no' } }, link, URL_A)).toBe(false)
    expect(matchesRule({ or: [{ selector_matches: ['.x', 'a'] }] }, link, URL_A)).toBe(true)
    expect(matchesRule({}, link, URL_A)).toBe(false)
  })
})

describe('applyEvidence', () => {
  it('takes size and duration from the timing of the prefetch', () => {
    const item = hint()
    applyEvidence(item, evidence({ timings: new Map([[URL_A, [timing()]]]) }))
    expect(item).toMatchObject({ loaded: true, size: 500, duration: 12, used: false })
    expect(stateOf(item, situation)).toBe('ready')
    expect(stateOf({ ...item, here: false }, situation)).toBe('unused')
  })

  it('marks sizes the browser hides', () => {
    const item = hint()
    const entry = timing({ transfer: 0, decoded: 0, status: 0 })
    applyEvidence(item, evidence({ timings: new Map([[URL_A, [entry]]]) }))
    expect(item.hidden).toBe(true)
    expect(item.size).toBeUndefined()
  })

  it('counts a later load by something else as use', () => {
    const item = hint()
    const timings = new Map([[URL_A, [timing(), timing({ initiator: 'script' })]]])
    applyEvidence(item, evidence({ timings }))
    expect(item.used).toBe(true)
  })

  it('counts a load on the next page as use', () => {
    const item = hint({ here: false })
    const timings = new Map([[URL_A, [timing({ initiator: 'script' })]]])
    applyEvidence(item, evidence({ timings }))
    expect(item.used).toBe(true)
  })

  it('counts only visits after the prefetch', () => {
    const early = hint()
    applyEvidence(early, evidence({ visits: [{ url: URL_A, time: 999 }] }))
    expect(early.used).toBe(false)
    const late = hint({ kind: 'fetch', url: `${URL_A}?_rsc=1` })
    applyEvidence(late, evidence({ visits: [{ url: `${URL_A}/`, time: 1001 }] }))
    expect(late.used).toBe(true)
  })

  it('does not take the prefetch request itself as use of a fetch', () => {
    const item = hint({ kind: 'fetch' })
    const timings = new Map([[URL_A, [timing({ initiator: 'fetch' }), timing()]]])
    applyEvidence(item, evidence({ timings }))
    expect(item.used).toBe(false)
  })

  it('judges connections by origin', () => {
    const item = hint({ kind: 'preconnect', url: 'https://cdn.example' })
    applyEvidence(item, evidence({ origins: new Set(['https://cdn.example']) }))
    expect(item.used).toBe(true)
  })
})

describe('states and warnings', () => {
  it('warns about unused preloads only once the page has settled', () => {
    const item = hint({ kind: 'preload', as: 'script', loaded: true })
    expect(warningsOf(item, { ...situation, now: 4000 })).toEqual([])
    expect(warningsOf(item, situation)).toEqual(['Not used within 3 seconds of loading.'])
    expect(warningsOf({ ...item, used: true }, situation)).toEqual([])
  })

  it('warns about duplicates and failures', () => {
    expect(warningsOf(hint({ count: 2, failed: true, status: 404 }), situation)).toEqual([
      'The request failed with status 404.',
      'Declared 2 times.',
    ])
  })

  it('does not claim to know what it cannot see', () => {
    const font = hint({ kind: 'preload', as: 'font', loaded: true })
    expect(stateOf(font, { ...situation, blindStyles: true })).toBe('unknown')
    expect(stateOf(hint({ kind: 'modulepreload', loaded: true }), situation)).toBe('unknown')
    expect(stateOf(hint({ kind: 'speculative prefetch' }), situation)).toBe('declared')
    expect(stateOf(hint(), { ...situation, unsupported: new Set(['prefetch']) })).toBe(
      'unsupported',
    )
  })

  it('adds up transferred and wasted bytes', () => {
    const items = [
      hint({ loaded: true, size: 100 }),
      hint({ loaded: true, size: 50, used: true }),
      hint({ loaded: true, hidden: true }),
    ]
    expect(summarize(items, situation)).toEqual({
      count: 3,
      transferred: 150,
      wasted: 100,
      hidden: 1,
    })
  })
})

describe('linkStatus', () => {
  it('ranks what is known about a link', () => {
    const pages = prefetchedPages(
      [
        hint(),
        hint({ url: 'https://example.com/b', used: true }),
        hint({ url: 'https://example.com/c', kind: 'preload' }),
        hint({ url: 'https://example.com/d', kind: 'speculative prefetch' }),
      ],
      new Set(),
    )
    const none = { candidate: false, touched: false }
    expect(linkStatus(URL_A, pages, none)).toBe('prefetched')
    expect(linkStatus('https://example.com/b', pages, none)).toBe('used')
    expect(linkStatus('https://example.com/c', pages, none)).toBe('none')
    expect(linkStatus('https://example.com/d', pages, { ...none, candidate: true })).toBe(
      'candidate',
    )
    expect(linkStatus('https://example.com/e', pages, { ...none, touched: true })).toBe('touched')
  })
})
