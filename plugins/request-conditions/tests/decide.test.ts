// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { bodySize, decide, findRule, matchesUrl } from '../src/decide'
import {
  activeConditions,
  affectsRequests,
  cleanRule,
  cleanSettings,
  describeRule,
  describeThrottle,
  throttleOf,
} from '../src/settings'

const get = (url: string, size = 0) => ({ url, method: 'GET', size })
const API = 'https://app.test/api/users?page=2'

describe('matchesUrl', () => {
  it.each([
    ['/api/', true],
    ['api/USERS', true],
    ['https://app.test/', true],
    ['*', true],
    ['app.test/*/users', true],
    ['users*page', true],
    ['page*users', false],
    ['*.png', false],
    ['/api/users?page=2', true],
    ['', false],
    ['   ', false],
    ['*://*.test/api/*', true],
    ['*://app.test/api/:name', true],
    ['*://*.test/other/*', false],
    ['https://(app.test)/api/:name', false],
  ])('%s', (pattern, expected) => {
    expect(matchesUrl(pattern, API)).toBe(expected)
  })

  it('treats regular expression characters literally', () => {
    expect(matchesUrl('api.users', API)).toBe(false)
    expect(matchesUrl('(a+)+$', `https://x/${'a'.repeat(50)}`)).toBe(false)
  })
})

describe('findRule', () => {
  const rules = [
    cleanRule({ id: 'off', enabled: false, pattern: '/api' }),
    cleanRule({ id: 'post', pattern: '/api', method: 'POST' }),
    cleanRule({ id: 'any', pattern: '/api' }),
  ]

  it('takes the first enabled rule that matches URL and method', () => {
    expect(findRule(rules, { url: API, method: 'GET' })?.id).toBe('any')
    expect(findRule(rules, { url: API, method: 'POST' })?.id).toBe('post')
    expect(findRule(rules, { url: 'https://app.test/', method: 'GET' })).toBeUndefined()
  })
})

describe('decide', () => {
  it('leaves requests alone without conditions or with the master switch off', () => {
    expect(decide(cleanSettings(null), get(API))).toBeUndefined()
    const off = cleanSettings({ enabled: false, preset: 'offline' })
    expect(decide(off, get(API))).toBeUndefined()
  })

  it('fails everything offline except data and blob URLs', () => {
    const offline = cleanSettings({ preset: 'offline', rules: [{ pattern: '*', action: 'mock' }] })
    expect(decide(offline, get(API))?.error).toBe('net::ERR_INTERNET_DISCONNECTED')
    expect(decide(offline, get('data:text/plain,hi'))).toBeUndefined()
    expect(decide(offline, get('blob:https://app.test/1'))).toBeUndefined()
  })

  it('blocks, fails and mocks by rule', () => {
    const plan = (rule: object) =>
      decide(cleanSettings({ rules: [{ pattern: 'api', ...rule }] }), get(API))
    expect(plan({ action: 'block' })).toMatchObject({ error: 'net::ERR_BLOCKED_BY_CLIENT' })
    expect(plan({ action: 'fail', status: 503 })).toMatchObject({ reply: { status: 503 } })
    expect(plan({ action: 'mock', body: '[]' })).toMatchObject({
      reply: { status: 200, contentType: 'application/json', body: '[]' },
    })
    expect(plan({ action: 'delay', delay: 70 })).toMatchObject({ hold: 70 })
  })

  it('combines throttling with rules', () => {
    const custom = { latency: 100, upload: 80 }
    const rules = [{ pattern: 'api', action: 'delay', delay: 50 }]
    const settings = cleanSettings({ preset: 'custom', custom, rules })
    expect(decide(settings, get(API))?.hold).toBe(100)
    expect(decide(settings, get(API, 1000))?.hold).toBe(200)
  })

  it('lets a rule replace the throttling', () => {
    const rules = [{ pattern: 'users', action: 'throttle', preset: 'none' }]
    const settings = cleanSettings({ preset: '3g', rules })
    expect(decide(settings, get(API))).toMatchObject({ preset: 'none', hold: 0 })
    expect(decide(settings, get('https://app.test/'))).toEqual({ hold: 2000 })
    const slow = cleanSettings({ rules: [{ pattern: 'users', action: 'throttle' }] })
    expect(decide(slow, get(API))).toMatchObject({ preset: '3g', hold: 2000 })
    expect(decide(slow, get('https://app.test/'))).toBeUndefined()
    expect(describeRule(slow.rules[0]!)).toBe('3G')
  })

  it('fails the given share of requests', () => {
    const settings = cleanSettings({ preset: 'custom', custom: { failure: 30 } })
    expect(decide(settings, get(API), () => 0.29)?.error).toBe('net::ERR_FAILED')
    expect(decide(settings, get(API), () => 0.3)).toBeUndefined()
  })
})

describe('bodySize', () => {
  it('measures what it can without reading streams', () => {
    expect(bodySize('héllo')).toBe(6)
    expect(bodySize(new URLSearchParams({ a: '1' }))).toBe(3)
    expect(bodySize(new Blob(['abcd']))).toBe(4)
    expect(bodySize(new Uint8Array(5))).toBe(5)
    expect(bodySize(new FormData())).toBe(0)
    expect(bodySize(null)).toBe(0)
  })
})

describe('settings', () => {
  it('cleans whatever was stored', () => {
    const settings = cleanSettings({
      preset: 'warp',
      custom: { latency: -5, download: 'fast', failure: 400 },
      rules: [null, { pattern: ' /x ', method: 'get', action: 'explode', status: 9999 }],
    })
    expect(settings.preset).toBe('none')
    expect(settings.custom).toEqual({ latency: 0, download: 0, upload: 0, failure: 100 })
    expect(settings.rules).toHaveLength(2)
    expect(settings.rules[1]).toMatchObject({
      pattern: '/x',
      method: 'GET',
      action: 'block',
      status: 599,
    })
    expect(cleanSettings('junk').rules).toEqual([])
  })

  it('names what is in effect', () => {
    const settings = cleanSettings({
      preset: '3g',
      userAgent: 'x',
      rules: [{ pattern: 'a' }, { pattern: 'b', enabled: false }, { pattern: '' }],
    })
    expect(activeConditions(settings)).toEqual(['3G', '1 rule', 'User agent'])
    expect(affectsRequests(settings)).toBe(true)
    expect(affectsRequests({ ...settings, enabled: false })).toBe(false)
    expect(affectsRequests(cleanSettings({ userAgent: 'x' }))).toBe(false)
    expect(activeConditions(cleanSettings({ preset: 'custom', custom: {} }))).toEqual([])
  })

  it('describes rules and speeds', () => {
    expect(describeRule(cleanRule({ action: 'fail' }))).toBe('Fail with 500')
    expect(describeRule(cleanRule({ action: 'delay' }))).toBe('Delay 2000 ms')
    expect(describeThrottle(throttleOf(cleanSettings({ preset: 'fast4g' })))).toBe(
      '165 ms latency, 9 Mbps down, 1.35 Mbps up',
    )
  })
})
