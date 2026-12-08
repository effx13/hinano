import { afterEach, describe, expect, it, vi } from 'vitest'
import { showLayoutShifts } from '../src/shifts'

type Callback = (list: { getEntries(): object[] }) => void

let callback: Callback | undefined

class FakeObserver {
  static supportedEntryTypes = ['layout-shift']
  constructor(handler: Callback) {
    callback = handler
  }
  observe() {}
  disconnect() {
    callback = undefined
  }
}

const rect = (left: number) => ({ left, top: 5, width: 30, height: 20 })
const flashes = () =>
  Array.from(document.querySelector('hinano-rendering')?.shadowRoot?.children ?? []).map(
    (box) => (box as HTMLElement).style.transform,
  )

afterEach(() => {
  document.querySelector('hinano-devtools')?.remove()
  vi.unstubAllGlobals()
})

describe('showLayoutShifts', () => {
  it('flashes the page regions that moved and skips hinano’s own', () => {
    vi.stubGlobal('PerformanceObserver', FakeObserver)
    const host = document.createElement('hinano-devtools')
    document.documentElement.append(host)
    const hit = vi.spyOn(document, 'elementFromPoint')
    const scores: number[] = []
    const stop = showLayoutShifts(window, (value) => scores.push(value))

    hit.mockReturnValue(host)
    callback!({
      getEntries: () => [
        { value: 0.5, sources: [{ node: null, currentRect: rect(0) }] },
        { value: 0.4, sources: [{ node: host, currentRect: rect(10) }] },
        {
          value: 0.1,
          sources: [
            { node: document.body, currentRect: rect(100) },
            { node: null, currentRect: rect(200) },
          ],
        },
      ],
    })
    expect(scores).toEqual([0.1])
    expect(flashes()).toEqual(['translate(100px, 5px)'])

    hit.mockReturnValue(document.body)
    callback!({
      getEntries: () => [
        { value: 0.2, sources: [{ node: null, currentRect: rect(300) }] },
        { value: 0.3 },
      ],
    })
    expect(scores).toEqual([0.1, 0.2, 0.3])
    expect(flashes()).toEqual(['translate(100px, 5px)', 'translate(300px, 5px)'])

    stop()
    expect(callback).toBeUndefined()
    expect(document.querySelector('hinano-rendering')).toBeNull()
  })
})
