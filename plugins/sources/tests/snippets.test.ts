import { createAgent } from '@hinano/agent'
import { createMemoryTransportPair, createSession } from '@hinano/protocol'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Snippet } from '../src/snippets'
import {
  benchmarkSource,
  benchmarkSummary,
  createSnippetStore,
  SAVE_DELAY,
  SNIPPETS_KEY,
  summarize,
  uniqueName,
} from '../src/snippets'

afterEach(() => {
  vi.useRealTimers()
  localStorage.clear()
})

function spied() {
  const setItem = vi.fn<(key: string, value: string) => void>((key, value) =>
    localStorage.setItem(key, value),
  )
  const storage = { getItem: (key: string) => localStorage.getItem(key), setItem }
  return { setItem, store: createSnippetStore(() => storage as unknown as Storage) }
}

const stored = () => JSON.parse(localStorage.getItem(SNIPPETS_KEY) ?? '[]') as Snippet[]

describe('uniqueName', () => {
  it('keeps free names and numbers taken ones from 2', () => {
    expect(uniqueName('Snippet', [])).toBe('Snippet')
    expect(uniqueName('Snippet', ['Snippet'])).toBe('Snippet #2')
    expect(uniqueName('Snippet', ['Snippet', 'Snippet #2'])).toBe('Snippet #3')
    expect(uniqueName('  ', [])).toBe('Snippet')
    expect(uniqueName(' log ', ['log'])).toBe('log #2')
  })
})

describe('snippet store', () => {
  it('creates, saves, renames and removes snippets in localStorage', () => {
    const store = createSnippetStore()
    const first = store.create()
    const second = store.create()
    expect([first.name, second.name]).toEqual(['Snippet', 'Snippet #2'])

    store.save(first.id, 'console.log(1)')
    store.flush()
    expect(store.rename(second.id, 'Snippet')).toBe('Snippet #2')
    expect(store.rename(second.id, 'timer')).toBe('timer')
    expect(store.rename(first.id, 'Snippet')).toBe('Snippet')

    const saved = JSON.parse(localStorage.getItem(SNIPPETS_KEY)!)
    expect(saved).toEqual([
      { id: first.id, name: 'Snippet', code: 'console.log(1)' },
      { id: second.id, name: 'timer', code: '' },
    ])
    expect(createSnippetStore().list()).toEqual(saved)

    store.remove(first.id)
    expect(
      createSnippetStore()
        .list()
        .map((snippet) => snippet.name),
    ).toEqual(['timer'])
  })

  it('drops invalid stored data', () => {
    localStorage.setItem(SNIPPETS_KEY, '{oops')
    expect(createSnippetStore().list()).toEqual([])
    localStorage.setItem(SNIPPETS_KEY, JSON.stringify([{ id: 'a', name: 'ok', code: '' }, 1, {}]))
    expect(createSnippetStore().list()).toEqual([{ id: 'a', name: 'ok', code: '' }])
  })

  it('keeps working in memory when storage throws', () => {
    const broken = {
      getItem() {
        throw new Error('blocked')
      },
      setItem() {
        throw new Error('full')
      },
    } as unknown as Storage
    const store = createSnippetStore(() => broken)
    const snippet = store.create()
    store.save(snippet.id, '1 + 1')
    expect(store.list()).toEqual([{ id: snippet.id, name: 'Snippet', code: '1 + 1' }])

    const missing = createSnippetStore(() => {
      throw new Error('denied')
    })
    expect(missing.create().name).toBe('Snippet')
    expect(missing.list()).toHaveLength(1)
  })
})

describe('saving code', () => {
  it('writes once, a moment after the last edit', () => {
    vi.useFakeTimers()
    const { store, setItem } = spied()
    const snippet = store.create()
    setItem.mockClear()
    for (const code of ['1', '12', '123']) {
      store.save(snippet.id, code)
      vi.advanceTimersByTime(SAVE_DELAY - 1)
    }
    expect(setItem).not.toHaveBeenCalled()
    expect(store.list()[0]!.code).toBe('123')
    vi.advanceTimersByTime(1)
    expect(setItem).toHaveBeenCalledTimes(1)
    expect(stored()[0]!.code).toBe('123')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('flushes on request, when the page is hidden and on pagehide', () => {
    vi.useFakeTimers()
    const { store, setItem } = spied()
    const snippet = store.create()

    store.save(snippet.id, 'a')
    store.flush()
    expect(stored()[0]!.code).toBe('a')
    expect(vi.getTimerCount()).toBe(0)

    store.save(snippet.id, 'b')
    window.dispatchEvent(new Event('pagehide'))
    expect(stored()[0]!.code).toBe('b')

    const state = vi.spyOn(document, 'visibilityState', 'get')
    store.save(snippet.id, 'c')
    state.mockReturnValue('visible')
    document.dispatchEvent(new Event('visibilitychange'))
    expect(stored()[0]!.code).toBe('b')
    state.mockReturnValue('hidden')
    document.dispatchEvent(new Event('visibilitychange'))
    expect(stored()[0]!.code).toBe('c')
    state.mockRestore()

    setItem.mockClear()
    window.dispatchEvent(new Event('pagehide'))
    store.flush()
    expect(setItem).not.toHaveBeenCalled()
  })
})

describe('two tabs', () => {
  it('merge by id instead of overwriting each other', () => {
    vi.useFakeTimers()
    const here = createSnippetStore()
    const mine = here.create()
    const shared = here.create()

    const there = createSnippetStore()
    const theirs = there.create()
    there.save(shared.id, 'theirs')
    there.flush()
    there.rename(shared.id, 'shared')

    here.save(mine.id, 'mine')
    vi.advanceTimersByTime(SAVE_DELAY)
    expect(stored()).toEqual([
      { id: mine.id, name: 'Snippet', code: 'mine' },
      { id: shared.id, name: 'shared', code: 'theirs' },
      { id: theirs.id, name: 'Snippet #3', code: '' },
    ])
    expect(here.list()).toEqual(stored())

    there.remove(mine.id)
    expect(here.create().name).toBe('Snippet')
    expect(stored().map((snippet) => snippet.id)).not.toContain(mine.id)
    here.remove(theirs.id)
    expect(there.rename(theirs.id, 'gone')).toBe('gone')
    expect(stored().map((snippet) => snippet.name)).toEqual(['shared', 'Snippet'])
  })

  it('follow the storage event while subscribed, keeping unsaved edits', () => {
    vi.useFakeTimers()
    const here = createSnippetStore()
    const first = here.create()
    const second = here.create()
    const listener = vi.fn<() => void>()
    const unsubscribe = here.subscribe(listener)
    here.save(first.id, 'typing')

    const there = createSnippetStore()
    there.save(second.id, 'remote')
    there.flush()
    const added = there.create()
    window.dispatchEvent(new StorageEvent('storage', { key: 'unrelated' }))
    expect(listener).not.toHaveBeenCalled()
    window.dispatchEvent(new StorageEvent('storage', { key: SNIPPETS_KEY }))

    expect(listener).toHaveBeenCalledTimes(1)
    expect(here.list()).toEqual([
      { id: first.id, name: 'Snippet', code: 'typing' },
      { id: second.id, name: 'Snippet #2', code: 'remote' },
      { id: added.id, name: 'Snippet #3', code: '' },
    ])
    vi.advanceTimersByTime(SAVE_DELAY)
    expect(stored()).toEqual(here.list())

    unsubscribe()
    there.remove(added.id)
    window.dispatchEvent(new StorageEvent('storage', { key: SNIPPETS_KEY }))
    expect(listener).toHaveBeenCalledTimes(1)
    expect(here.list()).toHaveLength(3)
  })

  it('keeps changes in memory when writing fails and saves them later', () => {
    const { store, setItem } = spied()
    const write = setItem.getMockImplementation()!
    setItem.mockImplementation(() => {
      throw new Error('full')
    })
    const snippet = store.create()
    store.rename(snippet.id, 'kept')
    expect(store.list()).toEqual([{ id: snippet.id, name: 'kept', code: '' }])
    expect(stored()).toEqual([])
    setItem.mockImplementation(write)
    expect(store.create().name).toBe('Snippet')
    expect(stored().map((item) => item.name)).toEqual(['kept', 'Snippet'])
  })
})

describe('benchmark', () => {
  it('runs the code once to warm up and then the given number of times', async () => {
    const agent = createAgent()
    const [client, server] = createMemoryTransportPair()
    agent.connect(server)
    const counter = { runs: 0 }
    Object.assign(globalThis, { counter })
    const { result, exceptionDetails } = await createSession(client).send('Runtime.evaluate', {
      expression: benchmarkSource('counter.runs++ // trailing comment', 100),
      returnByValue: true,
    })
    agent.dispose()
    expect(exceptionDetails).toBeUndefined()
    expect(counter.runs).toBe(101)
    expect(typeof result.value).toBe('number')
    expect(benchmarkSource('x', 0)).toContain('i<1;')
  })

  it('reports ops per second and mean time', () => {
    expect(benchmarkSummary(1000, 50)).toBe('20,000 ops/sec, mean 50 µs (1000 runs)')
    expect(benchmarkSummary(100, 250)).toBe('400 ops/sec, mean 2.5 ms (100 runs)')
    expect(benchmarkSummary(100, 0)).toBe('100,000,000 ops/sec, mean 0.01 µs (100 runs)')
  })
})

describe('summarize', () => {
  it('describes evaluation results on one line', () => {
    expect(summarize({ type: 'string', value: 'hi' })).toBe('"hi"')
    expect(summarize({ type: 'number', value: 3, description: '3' })).toBe('3')
    expect(summarize({ type: 'undefined' })).toBe('undefined')
    expect(summarize({ type: 'object', subtype: 'null', value: null })).toBe('null')
    expect(summarize({ type: 'boolean', value: false })).toBe('false')
    expect(
      summarize({ type: 'object', subtype: 'error', description: 'Error: no\n    at x' }),
    ).toBe('Error: no')
    expect(summarize({ type: 'string', value: 'a'.repeat(300) })).toHaveLength(201)
  })
})
