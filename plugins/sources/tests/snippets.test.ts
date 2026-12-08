import { createAgent } from '@hinano/agent'
import { createMemoryTransportPair, createSession } from '@hinano/protocol'
import { afterEach, describe, expect, it } from 'vitest'
import {
  benchmarkSource,
  benchmarkSummary,
  createSnippetStore,
  SNIPPETS_KEY,
  summarize,
  uniqueName,
} from '../src/snippets'

afterEach(() => localStorage.clear())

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
