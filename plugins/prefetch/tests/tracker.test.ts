import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { NetworkSource, Tracker } from '../src/tracker'
import { createTracker } from '../src/tracker'

let tracker: Tracker

const start = () => (tracker = createTracker(window as unknown as Window & typeof globalThis))
const store = (hints: object[]) =>
  sessionStorage.setItem('hinano:prefetch:hints', JSON.stringify(hints))

const entry = (id: string, time: number, requestHeaders = {}) => ({
  url: `http://localhost/b?_rsc=${id}`,
  requestHeaders,
  start: time,
  end: time + 5,
  status: 200,
  size: 70,
  finished: true,
})

beforeEach(() => {
  window.location.href = 'http://localhost/start'
  sessionStorage.clear()
  document.head.innerHTML = ''
  document.body.innerHTML = ''
})

afterEach(() => tracker.dispose())

describe('createTracker', () => {
  it('lists declared prefetches and counts repeats', () => {
    document.head.innerHTML = `
      <link rel="prefetch" href="/a"><link rel="prefetch" href="/a#x">
      <link rel="preconnect" href="https://cdn.example/x">
      <link rel="prefetch" href="data:text/plain,x">`
    const { hints } = start().snapshot()
    expect(hints.map((row) => [row.kind, row.text, row.warnings])).toEqual([
      ['prefetch', '/a', ['Declared 2 times.']],
      ['preconnect', 'https://cdn.example', []],
    ])
  })

  it('notices a prefetch link that is removed right away', async () => {
    start()
    const link = document.createElement('link')
    link.rel = 'prefetch'
    link.href = '/gone'
    document.head.append(link)
    link.remove()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(tracker.snapshot().hints.map((row) => row.text)).toEqual(['/gone'])
  })

  it('gives links a status and leaves out other origins', () => {
    document.head.innerHTML = '<link rel="prefetch" href="/a">'
    document.body.innerHTML = `<a href="/a">A</a><a id="b" href="/b">B</a>
      <a href="https://other.example/">O</a><a href="#x">X</a>`
    start()
    const b = document.getElementById('b')!
    const rows = () => tracker.snapshot().links.map((row) => row.status)
    const first = rows()
    b.dispatchEvent(new Event('touchstart', { bubbles: true }))
    expect(rows().length).toBe(2)
    expect([first[1], rows()[1]]).toEqual(['none', 'touched'])
    expect(tracker.linkOf(tracker.snapshot().links[1]!.id)).toBe(b)
  })

  it('remembers prefetches of the previous page', () => {
    const hint = { kind: 'prefetch', page: '/old', loaded: true }
    store([
      { ...hint, key: 'k', url: 'http://localhost/start', time: 1 },
      { ...hint, key: 'l', url: 'http://localhost/x', time: 1 },
    ])
    const { hints } = start().snapshot()
    expect(hints.map((row) => [row.state === 'used', row.from])).toEqual([
      [true, '/old'],
      [false, '/old'],
    ])
    tracker.forget()
    expect(tracker.snapshot().hints).toEqual([])
  })

  it('reports speculation rules the browser ignores', () => {
    document.head.innerHTML = '<script type="speculationrules">{"prefetch":[{"urls":7}]}</script>'
    expect(start().snapshot().errors).toEqual(['"prefetch" rule 1: "urls" is not a list'])
    document.head.innerHTML = ''
    expect(tracker.snapshot().errors).toEqual([])
  })

  it('survives broken stored data', () => {
    sessionStorage.setItem('hinano:prefetch:hints', '[null,{"key":"x","kind":"fetch","url":"no"}]')
    sessionStorage.setItem('hinano:prefetch:visits', '7')
    expect(start().snapshot().hints).toEqual([])
  })

  it('reads prefetch requests and their later use from the network list', () => {
    const entries = [entry('1', 10, { 'Next-Router-Prefetch': '1' })]
    const source: NetworkSource = { list: () => entries, subscribe: () => () => {} }
    start().connect(source)
    expect(tracker.snapshot().hints[0]).toMatchObject({ kind: 'fetch', size: 70, state: 'ready' })
    entries.push(entry('2', 20))
    expect(tracker.snapshot().hints[0]!.state).toBe('used')
  })

  it('takes the overlay off the page when disposed', async () => {
    document.body.innerHTML = '<a href="/a">A</a>'
    start().setOverlay(true)
    tracker.snapshot()
    await new Promise((resolve) => setTimeout(resolve, 60))
    expect(document.querySelector('hinano-prefetch')).not.toBeNull()
    tracker.dispose()
    expect(document.querySelector('hinano-prefetch')).toBeNull()
  })
})
