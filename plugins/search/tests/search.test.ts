import { describe, expect, it, vi } from 'vitest'
import type { SearchFile } from '../src/files'
import { createPattern } from '../src/scan'
import { RISKY, search, SLOW } from '../src/search'
import type { SearchOptions } from '../src/search'

const file = (name: string, read: () => Promise<string>): SearchFile => ({
  kind: 'script',
  name,
  path: '',
  url: name,
  read,
})

const options = (query: string, extra: Partial<SearchOptions> = {}): SearchOptions => ({
  pattern: createPattern(query, { matchCase: false, regex: !!extra.regex }),
  regex: false,
  signal: new AbortController().signal,
  onUpdate() {},
  ...extra,
})

class FakeWorker {
  onmessage?: (event: { data: unknown }) => void
  onerror?: (event: object) => void
  terminate = vi.fn<() => void>()
  constructor(private source: string) {}
  postMessage(data: unknown) {
    const run = new Function(
      'data',
      `let out;const postMessage=(v)=>{out=v};let onmessage;${this.source};onmessage({data});return out`,
    )
    queueMicrotask(() => this.onmessage?.({ data: run(data) }))
  }
}

describe('search', () => {
  it('reports matches in file order and unreadable files', async () => {
    const onUpdate = vi.fn<() => void>()
    const result = await search(
      [
        file('a', () => new Promise((resolve) => setTimeout(resolve, 20, 'x needle'))),
        file('b', () => Promise.reject(new Error('HTTP 404'))),
        file('c', async () => 'NEEDLE needle'),
        file('d', async () => 'nothing'),
      ],
      options('needle', { onUpdate }),
    )
    expect(result.results.map((item) => [item.file.name, item.count])).toEqual([
      ['a', 1],
      ['c', 2],
    ])
    expect(result.skipped.map((item) => item.reason)).toEqual(['HTTP 404'])
    expect(result).toMatchObject({ done: 4, total: 4, stopped: undefined })
    expect(onUpdate).toHaveBeenCalledTimes(4)
  })

  it('attaches the element of each match', async () => {
    const element = document.createElement('p')
    const elementAt = vi.fn<(offset: number) => Element>(() => element)
    const { results } = await search(
      [{ ...file('a', async () => 'x needle'), elementAt }],
      options('needle'),
    )
    expect(results[0]!.elements).toEqual([element])
    expect(elementAt).toHaveBeenCalledWith(2)
  })

  it('stops when aborted', async () => {
    const controller = new AbortController()
    const read = vi.fn<() => Promise<string>>(async () => {
      controller.abort()
      return 'needle'
    })
    const onUpdate = vi.fn<() => void>()
    await search(
      Array.from({ length: 50 }, (_, index) => file(String(index), read)),
      options('needle', { signal: controller.signal, onUpdate }),
    )
    expect(read.mock.calls.length).toBeLessThanOrEqual(4)
    expect(onUpdate).not.toHaveBeenCalled()
  })

  it('searches a large file in slices', async () => {
    let now = 0
    vi.spyOn(Date, 'now').mockImplementation(() => (now += 5))
    const pauses = vi.spyOn(globalThis, 'setTimeout')
    const { results } = await search(
      [
        file('big', async () =>
          `lorem ipsum
`
            .repeat(5000)
            .concat('needle'),
        ),
      ],
      options('needle'),
    )
    expect(pauses.mock.calls.length).toBeGreaterThan(3)
    expect(results[0]!.matches[0]!.line).toBe(5001)
    vi.restoreAllMocks()
  })

  it('runs regular expressions in a worker', async () => {
    const worker: FakeWorker[] = []
    const { results } = await search(
      [file('a', async () => 'a1 b2'), file('b', async () => 'c3')],
      options('\\w\\d', {
        regex: true,
        createWorker: (source) => {
          worker.push(new FakeWorker(source))
          return worker[0] as unknown as Worker
        },
      }),
    )
    expect(results.map((item) => item.count)).toEqual([2, 1])
    expect(worker).toHaveLength(1)
    expect(worker[0]!.terminate).toHaveBeenCalled()
  })

  it('gives up on a pattern that never finishes', async () => {
    vi.useFakeTimers()
    const terminate = vi.fn<() => void>()
    const pending = search(
      [file('a', async () => 'x'), file('b', async () => 'y')],
      options('(a+)+$', {
        regex: true,
        createWorker: () => ({ postMessage() {}, terminate }) as unknown as Worker,
      }),
    )
    await vi.advanceTimersByTimeAsync(4100)
    expect((await pending).stopped).toBe(SLOW)
    expect(terminate).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })

  it('searches in the page when workers are blocked', async () => {
    const blocked = () => {
      const worker = {
        terminate() {},
        postMessage: () => queueMicrotask(() => (worker as unknown as FakeWorker).onerror?.({})),
      }
      return worker as unknown as Worker
    }
    const extra = { regex: true, createWorker: blocked }
    const ok = await search([file('a', async () => 'a1')], options('\\d', extra))
    expect(ok.results[0]!.count).toBe(1)
    const risky = await search([file('a', async () => 'a1')], options('(a+)+$', extra))
    expect(risky.stopped).toBe(RISKY)
  })
})
