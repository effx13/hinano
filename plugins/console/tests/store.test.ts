import type { RemoteObject, Session, StackTrace } from '@hinano/protocol'
import { describe, expect, it } from 'vitest'
import { createConsoleStore, createFilter, entryText, isGroup, sourceName } from '../src/store'

const str = (value: string): RemoteObject => ({ type: 'string', value })
const stack = (url: string, line = 1): StackTrace => ({
  callFrames: [{ functionName: 'f', url, lineNumber: line - 1, columnNumber: 0 }],
})

function setup() {
  const listeners = new Map<string, (event: unknown) => void>()
  const sent: Array<{ method: string; params: Record<string, unknown> }> = []
  const session = {
    on: (name: string, listener: (event: unknown) => void) => {
      listeners.set(name, listener)
      return () => {}
    },
    send: async (method: string, params: Record<string, unknown>) => {
      sent.push({ method, params })
      return { result: { type: 'undefined' } }
    },
  } as unknown as Session
  let errors = 0
  const store = createConsoleStore(session, (count) => (errors = count))
  const log = (args: RemoteObject[], type = 'log', stackTrace = stack('https://x.dev/app.js')) =>
    listeners.get('Runtime.consoleAPICalled')!({ type, args, stackTrace })
  return { store, log, sent, errors: () => errors, texts: () => store.entries().map(entryText) }
}

describe('repeated messages', () => {
  it('are counted instead of listed', async () => {
    const { store, log, errors } = setup()
    log([str('a')], 'error')
    log([str('a')], 'error')
    await Promise.resolve()
    log([str('a')], 'error')
    await Promise.resolve()
    expect(store.entries().map((entry) => entry.count[0]())).toEqual([3])
    expect(errors()).toBe(3)
  })

  it('stay apart when the text, level, place or group differs', async () => {
    const { store, log } = setup()
    log([str('a')])
    log([str('b')])
    log([str('b')], 'warning')
    log([str('b')], 'warning', stack('https://x.dev/other.js'))
    log([str('g')], 'startGroup')
    log([str('g')], 'startGroup')
    await Promise.resolve()
    expect(store.entries().map((entry) => entry.count[0]())).toEqual([1, 1, 1, 1, 1, 1])
  })

  it('stay apart when they log objects', async () => {
    const { store, log } = setup()
    const object: RemoteObject = { type: 'object', description: 'Object', objectId: '1' }
    log([object])
    log([object])
    await Promise.resolve()
    expect(store.entries()).toHaveLength(2)
  })

  it('start over after a clear', async () => {
    const { store, log } = setup()
    log([str('a')])
    await Promise.resolve()
    store.clear()
    log([str('a')])
    await Promise.resolve()
    expect(store.entries().map((entry) => entry.count[0]())).toEqual([1])
  })
})

describe('groups', () => {
  it('nest entries and start closed for groupCollapsed', async () => {
    const { store, log } = setup()
    log([str('outer')], 'startGroup')
    log([str('inner')], 'startGroupCollapsed')
    log([str('x')])
    log([], 'endGroup')
    log([], 'endGroup')
    log([], 'endGroup')
    log([str('y')])
    await Promise.resolve()
    const [outer, inner, x, y] = store.entries()
    expect([outer, inner, x].map((entry) => isGroup(entry!))).toEqual([true, true, false])
    expect(x!.parent).toBe(inner)
    expect(inner!.parent).toBe(outer)
    expect(y!.parent).toBeUndefined()
    expect([outer!.open[0](), inner!.open[0]()]).toEqual([true, false])
  })
})

describe('evaluate', () => {
  it('waits for top-level await only', async () => {
    const { store, sent } = setup()
    await store.evaluate('1 + 1')
    await store.evaluate('await 1')
    const calls = sent.filter(({ method }) => method === 'Runtime.evaluate')
    expect(calls.map(({ params }) => [params.expression, params.awaitPromise])).toEqual([
      ['1 + 1', false],
      ['(async()=>(await 1\n))()', true],
    ])
  })
})

describe('createFilter', () => {
  it('wants every word and drops excluded ones', () => {
    const passes = createFilter('Fetch -done')
    expect(passes('fetch failed')).toBe(true)
    expect(passes('fetch done')).toBe(false)
    expect(passes('other')).toBe(false)
    expect(createFilter('')('anything')).toBe(true)
    expect(createFilter('-')('a')).toBe(false)
  })
})

describe('sourceName', () => {
  it('names the file and line', () => {
    expect(sourceName(stack('https://x.dev/js/app.js?v=1/2#a', 12))).toBe('app.js:12')
    expect(sourceName(stack('https://x.dev/', 3))).toBe('(index):3')
    expect(sourceName(stack('eval at f (https://x.dev/a.js:1:2), <anonymous>'))).toBe(
      '<anonymous>:1',
    )
    expect(sourceName({ callFrames: [] })).toBeUndefined()
    expect(sourceName(undefined)).toBeUndefined()
  })
})
