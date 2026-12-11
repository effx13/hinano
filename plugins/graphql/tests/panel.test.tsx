import type { PluginContext } from '@hinano/plugin-kit'
import type { NetworkEntry, NetworkService } from '@hinano/plugin-network'
import { render } from 'solid-js/web'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GraphQLPanel } from '../src/panel'

const gql = (query: string, variables?: object) => JSON.stringify({ query, variables })

function entry(id: string, start: number, extra: Partial<NetworkEntry> = {}): NetworkEntry {
  return {
    id,
    type: 'Fetch',
    url: '/graphql',
    name: 'graphql',
    method: 'POST',
    requestHeaders: {},
    initiator: { type: 'script' },
    start,
    finished: false,
    messages: [],
    ...extra,
  } as NetworkEntry
}

const message = (kind: 'sent' | 'received', timestamp: number, data: object) => ({
  kind,
  timestamp,
  data: JSON.stringify(data),
})

function fakeNetwork(entries: NetworkEntry[], bodies: Record<string, string> = {}) {
  const listeners = new Set<() => void>()
  const unsubscribe = vi.fn<() => void>()
  const getRequestPostData = vi.fn<(id: string) => Promise<string>>(async (id) => {
    if (!(id in bodies)) throw new Error('no body')
    return bodies[id]!
  })
  const getResponseBody = vi.fn<NetworkService['getResponseBody']>(async (id) => {
    const body = bodies[`response:${id}`]
    if (body === undefined) throw new Error('no response')
    return { body, base64Encoded: false }
  })
  const service: NetworkService = {
    list: () => [...entries],
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        unsubscribe()
        listeners.delete(listener)
      }
    },
    getResponseBody,
    getRequestPostData,
  }
  const emit = () => listeners.forEach((listener) => listener())
  return { service, listeners, unsubscribe, getRequestPostData, getResponseBody, emit }
}

function fakeContext(service: NetworkService) {
  const wait = vi.fn<(id: string) => Promise<unknown>>(async () => service)
  return {
    context: {
      commands: { has: () => false },
      services: { wait },
      ui: { isActive: () => true },
    } as unknown as PluginContext,
    wait,
  }
}

let host: HTMLDivElement
let dispose: (() => void) | undefined

async function mount(service: NetworkService) {
  const { context, wait } = fakeContext(service)
  host = document.createElement('div')
  document.body.append(host)
  dispose = render(() => <GraphQLPanel context={context} />, host)
  await flush()
  expect(wait).toHaveBeenCalledWith('network')
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))
const rows = () => [...host.querySelectorAll<HTMLElement>('.gql-row')]
const rowNamed = (name: string) => rows().find((item) => item.textContent!.includes(name))!
const names = () => rows().map((row) => row.querySelector('.gql-name')!.textContent)

afterEach(() => {
  dispose?.()
  dispose = undefined
  host.remove()
})

describe('GraphQLPanel operations', () => {
  it('lists GraphQL fetch and XHR requests sent before it mounted', async () => {
    const { service } = fakeNetwork([
      entry('1', 1, { postData: gql('query Books { books { id } }') }),
      entry('2', 2, { type: 'XHR', postData: gql('mutation AddBook { add }') }),
      entry('3', 3, { postData: '{"hello":"world"}' }),
      entry('4', 4, { type: 'Script', postData: gql('query Hidden { x }') }),
      entry('5', 5, { url: '/graphql?query=%7B%20me%20%7B%20id%20%7D%20%7D', method: 'GET' }),
      entry('6', 6, { method: 'GET', url: '/api/books' }),
    ])
    await mount(service)

    expect(names()).toEqual(['(anonymous query)', 'AddBook', 'Books'])
    expect(rows().map((row) => row.querySelector('.gql-type')!.textContent)).toEqual([
      'Q',
      'M',
      'Q',
    ])
  })

  it('counts GraphQL errors in finished responses', async () => {
    const { service, getResponseBody } = fakeNetwork(
      [
        entry('1', 1, { postData: gql('query Bad { x }'), finished: true, status: 200, end: 31 }),
        entry('2', 2, { postData: gql('query Good { x }'), finished: true, status: 200, end: 12 }),
        entry('3', 3, { postData: gql('query Pending { x }') }),
      ],
      {
        'response:1': JSON.stringify({ errors: [{ message: 'a' }, { message: 'b' }] }),
        'response:2': JSON.stringify({ data: { x: 1 } }),
      },
    )
    await mount(service)
    await flush()

    expect(rowNamed('Bad').querySelector('.gql-errors')!.textContent).toBe('2 errors')
    expect(rowNamed('Bad').querySelector('.gql-meta')!.textContent).toBe('200 · 30 ms')
    expect(rowNamed('Good').querySelector('.gql-errors')).toBeNull()
    expect(rowNamed('Pending').querySelector('.gql-meta')!.textContent).toBe('…')
    expect(getResponseBody.mock.calls.map(([id]) => id).sort()).toEqual(['1', '2'])
  })

  it('shows one error in the singular', async () => {
    const { service } = fakeNetwork(
      [entry('1', 1, { postData: gql('query One { x }'), finished: true })],
      { 'response:1': JSON.stringify({ errors: [{ message: 'a' }] }) },
    )
    await mount(service)
    await flush()
    expect(host.querySelector('.gql-errors')!.textContent).toBe('1 error')
  })

  it('reads request bodies that were not inlined', async () => {
    const { service, getRequestPostData } = fakeNetwork(
      [entry('1', 1, { hasPostData: true }), entry('2', 2, { hasPostData: true })],
      { '1': gql('query Large { x }'), '2': 'not graphql' },
    )
    await mount(service)
    await flush()

    expect(getRequestPostData.mock.calls.map(([id]) => id)).toEqual(['1', '2'])
    expect(names()).toEqual(['Large'])
  })

  it('hides cleared requests but shows new ones', async () => {
    const entries = [
      entry('1', 1, { postData: gql('query First { x }') }),
      entry('2', 2, { postData: gql('query Second { x }') }),
    ]
    const { service, emit } = fakeNetwork(entries)
    await mount(service)
    expect(names()).toEqual(['Second', 'First'])

    host.querySelector<HTMLButtonElement>('button[aria-label="Clear"]')!.click()
    expect(rows()).toHaveLength(0)
    expect(host.textContent).toContain('No GraphQL requests yet')

    entries.push(entry('3', 3, { postData: gql('query Third { x }') }))
    emit()
    expect(names()).toEqual(['Third'])
  })

  it('lists subscriptions of GraphQL sockets and updates them in place', async () => {
    const payload = { query: 'subscription Ticks { tick }' }
    const socket = entry('1', 1, {
      type: 'WebSocket',
      responseHeaders: { 'sec-websocket-protocol': 'graphql-transport-ws' },
      messages: [message('sent', 2, { id: 'a', type: 'subscribe', payload })],
    })
    const { service, emit } = fakeNetwork([socket])
    await mount(service)
    expect(names()).toEqual(['Ticks'])

    const row = rows()[0]!
    row.click()
    ;[...host.querySelectorAll<HTMLElement>('.subtab')]
      .find((tab) => tab.textContent!.startsWith('Response'))!
      .click()
    expect(host.querySelector('.gql-body')!.textContent).toBe('Waiting for the response…')

    socket.messages.push(
      message('received', 9, { id: 'a', type: 'next', payload: { data: { tick: 41 } } }),
    )
    emit()
    expect(rows()[0]).toBe(row)
    expect(row.querySelector('.gql-meta')!.textContent).toBe('1 msg')
    expect(host.querySelector('.gql-body')!.textContent).toContain('41')
  })

  it('shows responses that are not JSON', async () => {
    const { service } = fakeNetwork(
      [entry('1', 1, { postData: gql('query Html { x }'), finished: true, status: 502 })],
      { 'response:1': '<h1>Bad gateway</h1>' },
    )
    await mount(service)
    await flush()
    rows()[0]!.click()
    ;[...host.querySelectorAll<HTMLElement>('.subtab')]
      .find((tab) => tab.textContent!.startsWith('Response'))!
      .click()
    expect(host.querySelector('.gql-body')!.textContent).toContain('<h1>Bad gateway</h1>')
  })

  it('removes its network listener on unmount', async () => {
    const { service, listeners, unsubscribe } = fakeNetwork([])
    await mount(service)
    expect(listeners.size).toBe(1)

    dispose!()
    dispose = undefined
    expect(unsubscribe).toHaveBeenCalledOnce()
    expect(listeners.size).toBe(0)
  })

  it('does not subscribe when unmounted before the service arrives', async () => {
    const { service, listeners } = fakeNetwork([])
    let resolve!: (value: unknown) => void
    const context = {
      commands: { has: () => false },
      services: { wait: () => new Promise((done) => (resolve = done)) },
      ui: { isActive: () => true },
    } as unknown as PluginContext
    host = document.createElement('div')
    dispose = render(() => <GraphQLPanel context={context} />, host)
    dispose()
    dispose = undefined
    resolve(service)
    await flush()
    expect(listeners.size).toBe(0)
  })
})
