import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { replay, setValue, Stopped } from '../src/replay'
import type { ReplayOptions } from '../src/replay'
import type { Step } from '../src/types'

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!

const started: number[] = []
const skipped: number[] = []
let abort: AbortController

const run = (steps: Step[], options: Partial<ReplayOptions> = {}) =>
  replay(window as Window & typeof globalThis, steps, {
    delay: 0,
    signal: abort.signal,
    survivesLoad: false,
    onStep: (index) => started.push(index),
    onDone: () => {},
    onSkip: (index) => skipped.push(index),
    ...options,
  })

beforeEach(() => {
  abort = new AbortController()
  started.length = skipped.length = 0
  vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList)
})

afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

describe('replay', () => {
  it('fires a whole click and ticks a checkbox', async () => {
    document.body.innerHTML = '<input type="checkbox" id="a">'
    const seen: string[] = []
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
      $('#a').addEventListener(type, () => seen.push(type))
    }
    await run([{ type: 'click', selectors: [['#a']] }])
    expect(seen).toEqual(['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'])
    expect($<HTMLInputElement>('#a').checked).toBe(true)
  })

  it('enters values past a setter on the element, as React needs', async () => {
    document.body.innerHTML = '<input id="a">'
    const field = $<HTMLInputElement>('#a')
    const proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!
    const tracked = vi.fn<(value: string) => void>()
    Object.defineProperty(field, 'value', {
      configurable: true,
      get: () => proto.get!.call(field) as string,
      set: tracked,
    })
    const events: string[] = []
    for (const type of ['input', 'change']) field.addEventListener(type, () => events.push(type))
    await run([{ type: 'change', value: 'hi', selectors: [['#a']] }])
    expect(field.value).toBe('hi')
    expect(tracked).not.toHaveBeenCalled()
    expect(events).toEqual(['input', 'change'])
    setValue(field, 'x')
    expect(field.value).toBe('x')
  })

  it('waits for an element to appear', async () => {
    const done = vi.fn<() => void>()
    setTimeout(() => {
      document.body.innerHTML = '<button id="late">x</button>'
      $('#late').addEventListener('click', done)
    }, 150)
    await run([{ type: 'click', selectors: [['#late']] }])
    expect(done).toHaveBeenCalledOnce()
  })

  it('says why a step failed', async () => {
    document.body.innerHTML =
      '<button id="off" disabled>x</button><select id="s"><option>a</option></select>'
    const click = (selector: string): Step[] => [
      { type: 'click', selectors: [[selector]], timeout: 50 },
    ]
    await expect(run(click('#none'))).rejects.toThrow('No element matched "#none" within 0.1 s.')
    await expect(run(click('#off'))).rejects.toThrow('"#off" was still disabled')
    vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([] as unknown as DOMRectList)
    await expect(run(click('#s'))).rejects.toThrow('"#s" was still hidden')
    vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList)
    await expect(run([{ type: 'change', value: 'z', selectors: [['#s']] }])).rejects.toThrow(
      'no option "z"',
    )
    await expect(run([{ type: 'navigate', url: 'https://other.test/' }])).rejects.toThrow(
      'another origin',
    )
    await expect(run([{ type: 'navigate', url: 'javascript:alert(1)' }])).rejects.toThrow(
      'another origin',
    )
  })

  it('skips masked steps without a value and steps it does not know', async () => {
    document.body.innerHTML = '<input id="a" type="password">'
    const steps: Step[] = [
      { type: 'change', value: '', masked: true, selectors: [['#a']] },
      { type: 'setViewport', width: 1, height: 1 },
      { type: 'waitForExpression', expression: 'alert(1)' },
    ]
    await run(steps)
    expect(skipped).toEqual([0, 1, 2])
    await run(steps, { secrets: { 0: 'pw' } })
    expect($<HTMLInputElement>('#a').value).toBe('pw')
  })

  it('submits a form on Enter, unless the page handles the key', async () => {
    document.body.innerHTML = '<form><input id="a"><button>Send</button></form>'
    const submit = vi.fn<(event: Event) => void>((event) => event.preventDefault())
    $('form').addEventListener('submit', submit)
    const steps: Step[] = [
      { type: 'click', selectors: [['#a']] },
      { type: 'keyDown', key: 'Enter' },
      { type: 'keyUp', key: 'Enter' },
    ]
    await run(steps)
    expect(submit).toHaveBeenCalledOnce()
    $('#a').addEventListener('keydown', (event) => event.preventDefault())
    await run(steps)
    expect(submit).toHaveBeenCalledOnce()
  })

  it('waits for conditions as the Recorder does', async () => {
    document.body.innerHTML = '<p id="a" lang="en">x</p>'
    const wait = (extra: object): Step => ({
      type: 'waitForElement',
      selectors: [['#a']],
      timeout: 1,
      ...extra,
    })
    await run([wait({ attributes: { lang: 'en' } }), wait({ properties: { id: 'a' } })])
    await run([wait({ selectors: [['#none']], visible: false })])
    await expect(run([wait({ visible: false })])).rejects.toThrow('did not go away')
    await expect(run([wait({ attributes: { lang: 'ko' } })])).rejects.toThrow('did not have')
  })

  it('opens the context menu on a secondary click', async () => {
    document.body.innerHTML = '<button id="a">A</button>'
    const heard: string[] = []
    for (const type of ['click', 'contextmenu']) {
      $('#a').addEventListener(type, () => heard.push(type))
    }
    await run([{ type: 'click', selectors: [['#a']], button: 'secondary' }])
    expect(heard).toEqual(['contextmenu'])
  })

  it('moves focus on Tab', async () => {
    document.body.innerHTML = '<input id="a"><input id="b"><input id="c">'
    $('#b').focus()
    await run([{ type: 'keyDown', key: 'Tab' }])
    expect(document.activeElement).toBe($('#c'))
    $('#b').focus()
    await run([
      { type: 'keyDown', key: 'Shift' },
      { type: 'keyDown', key: 'Tab' },
    ])
    expect(document.activeElement).toBe($('#a'))
  })

  it('counts elements', async () => {
    document.body.innerHTML = '<p></p><p></p>'
    const wait = (count: number, operator: string): Step[] => [
      { type: 'waitForElement', selectors: [['p']], count, operator, timeout: 10 },
    ]
    await run(wait(2, '=='))
    await run(wait(1, '>='))
    await expect(run(wait(3, '>='))).rejects.toThrow('matched 2 elements, not >= 3')
  })

  it('stops and continues', async () => {
    const steps: Step[] = [{ type: 'scroll' }, { type: 'scroll' }]
    const result = run(steps, { delay: 1000 })
    abort.abort()
    await expect(result).rejects.toBeInstanceOf(Stopped)
    expect(started).toEqual([0])
    abort = new AbortController()
    started.length = 0
    await run(steps, { from: 1 })
    expect(started).toEqual([1])
  })
})
