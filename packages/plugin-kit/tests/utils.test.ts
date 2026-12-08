import { describe, expect, it, vi } from 'vitest'
import {
  createDisposables,
  createEmitter,
  createRingBuffer,
  createState,
  createStorage,
  debounce,
  definePlugin,
  API_VERSION,
  formatBytes,
  formatDuration,
  h,
  injectStyle,
  onGlobalAssigned,
  patchMethod,
  readPath,
  safeStringify,
  toPlain,
  waitForGlobal,
} from '../src'

function greet(name: string, punctuation: string) {
  return `hi ${name}${punctuation}`
}

const later = () => 'later'

describe('contract', () => {
  it('stamps the api version', () => {
    expect(definePlugin({ id: 'x', name: 'X' }).apiVersion).toBe(API_VERSION)
  })
})

describe('events', () => {
  it('emits to typed listeners and isolates errors', () => {
    vi.useFakeTimers()
    const emitter = createEmitter<{ change: number }>()
    const seen: number[] = []
    emitter.on('change', () => {
      throw new Error('boom')
    })
    emitter.on('change', (value) => seen.push(value))
    emitter.emit('change', 1)
    expect(seen).toEqual([1])
    expect(() => vi.runAllTimers()).toThrow('boom')
    vi.useRealTimers()
  })

  it('tracks state changes', () => {
    const state = createState(1)
    const values: number[] = []
    state.subscribe((value) => values.push(value))
    state.set((previous) => previous + 1)
    state.set(2)
    expect(values).toEqual([2])
  })

  it('disposes in reverse order', () => {
    const order: number[] = []
    const bag = createDisposables()
    bag.add(() => order.push(1))
    bag.add(() => order.push(2))
    bag.dispose()
    expect(order).toEqual([2, 1])
  })
})

describe('timing', () => {
  it('debounces to the last call', () => {
    vi.useFakeTimers()
    const fn = vi.fn<(value: number) => void>()
    const run = debounce(fn, 50)
    run(1)
    run(2)
    vi.advanceTimersByTime(60)
    expect(fn).toHaveBeenCalledExactlyOnceWith(2)
    vi.useRealTimers()
  })
})

describe('globals', () => {
  it('reads paths and waits for globals', async () => {
    const target = { a: { b: 1 } } as Record<string, unknown>
    expect(readPath(target, 'a.b')).toBe(1)
    setTimeout(() => (target.late = 'ok'), 10)
    await expect(waitForGlobal('late', { target, interval: 5 })).resolves.toBe('ok')
  })

  it('observes assignments and restores the property', () => {
    const target: Record<string, unknown> = {}
    const seen: unknown[] = []
    const restore = onGlobalAssigned('client', (value) => seen.push(value), target)
    target.client = 1
    restore()
    target.client = 2
    expect(seen).toEqual([1])
    expect(target.client).toBe(2)
  })

  it('patches and restores methods', () => {
    const target = { greet: (name: string) => `hi ${name}` }
    const restore = patchMethod(
      target,
      'greet',
      (original) => (name) => original(name).toUpperCase(),
    )
    expect(target.greet('a')).toBe('HI A')
    restore()
    expect(target.greet('a')).toBe('hi a')
  })

  it('disguises patched methods as the original', () => {
    const target = { greet }
    const restore = patchMethod(
      target,
      'greet',
      () =>
        (...args: [string, string]) =>
          greet(...args).toUpperCase(),
    )

    expect(target.greet).not.toBe(greet)
    expect(target.greet.name).toBe('greet')
    expect(target.greet.length).toBe(2)
    expect(String(target.greet)).toBe(String(greet))
    expect(target.greet('a', '!')).toBe('HI A!')

    restore()
    expect(target.greet).toBe(greet)
  })

  it('does not restore over a later patch', () => {
    const target = { greet: (name: string) => `hi ${name}` }
    const restore = patchMethod(target, 'greet', () => () => 'patched')
    target.greet = later
    restore()
    expect(target.greet).toBe(later)
  })
})

describe('data', () => {
  it('formats values', () => {
    expect(formatBytes(1234)).toBe('1.2 kB')
    expect(formatDuration(1500)).toBe('1.50 s')
  })

  it('converts cyclic values to plain data', () => {
    const value: Record<string, unknown> = { map: new Map([['k', 1]]), fn() {} }
    value.self = value
    expect(toPlain(value)).toEqual({ map: [['k', 1]], fn: 'ƒ fn()', self: '[Circular]' })
    expect(safeStringify(BigInt(1))).toBe('"1n"')
  })

  it('keeps the newest items in a ring buffer', () => {
    const ring = createRingBuffer<number>(2)
    ring.push(1)
    ring.push(2)
    expect(ring.push(3)).toBe(1)
    expect(ring.toArray()).toEqual([2, 3])
  })
})

describe('browser', () => {
  it('namespaces storage', () => {
    const storage = createStorage('test')
    storage.set('key', { a: 1 })
    expect(localStorage.getItem('hinano:test:key')).toBe('{"a":1}')
    expect(storage.get('key', null)).toEqual({ a: 1 })
    expect(storage.get('missing', 5)).toBe(5)
  })
})

describe('dom', () => {
  it('builds elements without parsing html', () => {
    const el = h('div', { className: 'x', innerHTML: '<b>no</b>' } as never, '<i>text</i>')
    expect(el.className).toBe('x')
    expect(el.children).toHaveLength(0)
    expect(el.textContent).toBe('<i>text</i>')
  })

  it('adopts constructable stylesheets when supported', () => {
    const root = document.createElement('div').attachShadow({ mode: 'open' })
    const remove = injectStyle(root, 'p{}', 'abc')

    expect(root.adoptedStyleSheets).toHaveLength(1)
    expect(root.querySelector('style')).toBeNull()

    remove()
    expect(root.adoptedStyleSheets).toHaveLength(0)
  })

  it('falls back to a style tag with a nonce', () => {
    const root = document.createElement('div').attachShadow({ mode: 'open' })
    Object.defineProperty(root, 'adoptedStyleSheets', { value: undefined })
    const remove = injectStyle(root, 'p{}', 'abc')

    expect(root.querySelector('style')?.getAttribute('nonce')).toBe('abc')
    remove()
    expect(root.querySelector('style')).toBeNull()
  })
})
