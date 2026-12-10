import { createAgent } from '@hinano/agent'
import { createMemoryTransportPair, createSession } from '@hinano/protocol'
import { describe, expect, it, vi } from 'vitest'
import { networkDomain } from '../src/agent'
import {
  categoryOf,
  nameOf,
  parseForm,
  parseJson,
  statusLabel,
  toCurl,
  toFetch,
} from '../src/format'
import { createNetworkStore } from '../src/store'
import type { NetworkEntry } from '../src/store'

function entry(overrides: Partial<NetworkEntry> = {}): NetworkEntry {
  return {
    id: 'n1',
    type: 'Fetch',
    url: 'https://api.example.com/users?page=2',
    name: 'users?page=2',
    method: 'POST',
    requestHeaders: { 'content-type': 'application/json', authorization: "Bearer it's" },
    postData: '{"name":"Ada"}',
    hasPostData: true,
    initiator: { type: 'other' },
    start: 0,
    finished: true,
    messages: [],
    ...overrides,
  }
}

describe('format', () => {
  it('builds a curl command like Chrome', () => {
    expect(toCurl(entry())).toBe(
      [
        "curl 'https://api.example.com/users?page=2'",
        "-H 'content-type: application/json'",
        "-H $'authorization: Bearer it\\'s'",
        `--data-raw '{"name":"Ada"}'`,
      ].join(' \\\n  '),
    )
    expect(toCurl(entry({ method: 'DELETE', postData: undefined, requestHeaders: {} }))).toBe(
      "curl 'https://api.example.com/users?page=2' \\\n  -X 'DELETE'",
    )
  })

  it('escapes what curl and the shell would interpret', () => {
    const curl = toCurl(
      entry({
        method: 'GET',
        postData: undefined,
        url: 'https://example.com/?filter[name]={a}',
        requestHeaders: { 'x-empty': '', 'accept-encoding': 'br', 'x-bang': 'hi!\u0007' },
      }),
    )
    expect(curl).toBe(
      [
        "curl 'https://example.com/?filter\\[name\\]=\\{a\\}'",
        "-H 'x-empty;'",
        "-H $'x-bang: hi\\u0021\\u0007'",
      ].join(' \\\n  '),
    )
  })

  it('builds a fetch call', () => {
    expect(toFetch(entry({ requestHeaders: {} }))).toBe(
      'fetch("https://api.example.com/users?page=2", {\n  "method": "POST",\n  "body": "{\\"name\\":\\"Ada\\"}"\n});',
    )
  })

  it('names, classifies and parses', () => {
    expect(nameOf('https://example.com/')).toBe('example.com')
    expect(nameOf('https://example.com/a/b%20c.js?v=1')).toBe('b c.js?v=1')
    expect(categoryOf('XHR')).toBe('Fetch/XHR')
    expect(categoryOf('Beacon')).toBe('Other')
    expect(parseForm('a=1&b=two')).toEqual([
      ['a', '1'],
      ['b', 'two'],
    ])
    expect(parseForm('{"a":1}')).toBeUndefined()
    expect(parseJson('[1,2]')).toEqual({ value: [1, 2] })
    expect(parseJson('<html>')).toBeUndefined()
    expect(statusLabel(entry({ failed: 'net::ERR_FAILED' }))).toBe('(failed)')
    expect(statusLabel(entry({ status: undefined, finished: false }))).toBe('(pending)')
  })
})

describe('network store', () => {
  it('builds entries from agent events and counts failures', async () => {
    const responses = [new Response('ok', { status: 200 }), new Response('nope', { status: 500 })]
    const target = {
      fetch: vi.fn<() => Promise<Response>>(async () => responses.shift()!),
      location: { href: 'http://localhost/' },
      performance: { timeOrigin: performance.timeOrigin, getEntriesByType: () => [] },
    } as unknown as typeof globalThis
    const agent = createAgent({ target, domains: [networkDomain] })
    const [client, server] = createMemoryTransportPair()
    agent.connect(server)

    await target.fetch('/ok')
    await target.fetch('/broken')
    await new Promise((resolve) => setTimeout(resolve, 20))

    const counts: number[] = []
    const store = createNetworkStore(createSession(client), {
      onFailedCount: (count) => counts.push(count),
    })
    const updates = vi.fn<() => void>()
    store.subscribe(updates)
    await new Promise((resolve) => setTimeout(resolve, 20))

    const entries = store.snapshot()
    expect(entries.map((item) => [item.name, item.status, item.finished])).toEqual([
      ['ok', 200, true],
      ['broken', 500, true],
    ])
    expect(counts[counts.length - 1]).toBe(1)
    expect(updates).toHaveBeenCalled()
    expect((await store.getResponseBody(entries[1]!.id)).body).toBe('nope')

    store.clear()
    expect(store.snapshot()).toHaveLength(0)
    expect(counts[counts.length - 1]).toBe(0)
    store.dispose()
    agent.dispose()
  })
})
