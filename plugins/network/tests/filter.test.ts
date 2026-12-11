import { describe, expect, it } from 'vitest'
import { parseFilter } from '../src/filter'
import type { NetworkEntry } from '../src/store'

function entry(url: string, overrides: Partial<NetworkEntry> = {}): NetworkEntry {
  return {
    id: url,
    type: 'Fetch',
    url: `https://api.example.com${url}`,
    name: url.slice(1),
    method: 'GET',
    requestHeaders: {},
    initiator: { type: 'other' },
    start: 0,
    finished: true,
    status: 200,
    messages: [],
    ...overrides,
  }
}

const entries = [
  entry('/users', { size: 200, mimeType: 'application/json' }),
  entry('/users/7', { method: 'DELETE', status: 404, responseHeaders: { 'x-id': '7' } }),
  entry('/Logo.png', { size: 25_000, cached: true, url: 'https://cdn.example.org/Logo.png' }),
  entry('/stream', { finished: false, status: undefined }),
]

const shown = (query: string) => entries.filter(parseFilter(query)).map((item) => item.id)

describe('filter', () => {
  it('matches every term of the text, ignoring case', () => {
    expect(shown('  ')).toHaveLength(4)
    expect(shown('logo')).toEqual(['/Logo.png'])
    expect(shown('example users')).toEqual(['/users', '/users/7'])
    expect(shown('delete')).toEqual(['/users/7'])
    expect(shown('404')).toEqual(['/users/7'])
  })

  it('leaves out terms that start with a minus sign', () => {
    expect(shown('users -delete')).toEqual(['/users'])
    expect(shown('-domain:api.example.com')).toEqual(['/Logo.png'])
    expect(shown('-')).toEqual([])
  })

  it('takes regular expressions, and text that only looks like one', () => {
    expect(shown('/users$/')).toEqual(['/users'])
    expect(shown('-/USERS/')).toEqual(['/Logo.png', '/stream'])
    expect(shown('/users/7')).toEqual(['/users/7'])
    expect(shown('/(/')).toEqual([])
  })

  it('matches properties', () => {
    expect(shown('domain:*.example.org')).toEqual(['/Logo.png'])
    expect(shown('method:delete')).toEqual(['/users/7'])
    expect(shown('status-code:404')).toEqual(['/users/7'])
    expect(shown('-status-code:404 domain:api.example.com')).toEqual(['/users', '/stream'])
    expect(shown('mime-type:application/json')).toEqual(['/users'])
    expect(shown('larger-than:20k')).toEqual(['/Logo.png'])
    expect(shown('larger-than:100')).toEqual(['/users', '/Logo.png'])
    expect(shown('has-response-header:X-Id')).toEqual(['/users/7'])
    expect(shown('is:running')).toEqual(['/stream'])
    expect(shown('is:from-cache')).toEqual(['/Logo.png'])
    expect(shown('method:')).toHaveLength(4)
    expect(shown('https://cdn')).toEqual(['/Logo.png'])
  })
})
