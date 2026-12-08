import { describe, expect, it } from 'vitest'
import { disguise } from '../src'

function fetch(_input: string, _init: object) {
  return 'original'
}

function plain(_a: unknown) {}

function original() {}

describe('disguise', () => {
  it('copies name, length and source from the original', () => {
    const wrapper = (...args: [string, object]) => fetch(...args)

    expect(disguise(wrapper, fetch)).toBe(wrapper)
    expect(wrapper.name).toBe('fetch')
    expect(wrapper.length).toBe(2)
    expect(wrapper.toString()).toBe(fetch.toString())
    expect(String(wrapper)).toBe(String(fetch))
    expect(wrapper('a', {})).toBe('original')
  })

  it('reports native code for native originals', () => {
    const wrapper = disguise(() => undefined, Math.max)
    expect(wrapper.name).toBe('max')
    expect(String(wrapper)).toBe(String(Math.max))
    expect(String(wrapper)).toContain('[native code]')
  })

  it('leaves the wrapper alone when the original is not a function', () => {
    const source = plain.toString()

    expect(disguise(plain, undefined)).toBe(plain)
    expect(disguise(plain, { name: 'other' })).toBe(plain)
    expect(plain.name).toBe('plain')
    expect(plain.length).toBe(1)
    expect(plain.toString()).toBe(source)
  })

  it('leaves Function.prototype.toString alone', () => {
    const wrapper = disguise(function wrapper() {}, original)
    expect(Function.prototype.toString.call(wrapper)).toContain('wrapper')
  })
})
