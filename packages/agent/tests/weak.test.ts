import { afterEach, describe, expect, it, vi } from 'vitest'
import { weakRef } from '../src'

afterEach(() => vi.unstubAllGlobals())

describe('weakRef', () => {
  it('uses WeakRef where it exists', () => {
    const value = {}
    const ref = weakRef(value)
    expect(Object.prototype.toString.call(ref)).toBe('[object WeakRef]')
    expect(ref.deref()).toBe(value)
  })

  it('falls back to a plain reference', () => {
    vi.stubGlobal('WeakRef', undefined)
    const value = {}
    expect(weakRef(value).deref()).toBe(value)
  })
})
