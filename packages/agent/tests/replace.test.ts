import { describe, expect, it } from 'vitest'
import { replaceProperty } from '../src'

const own = () => 'own'
const theirs = () => 'theirs'

class Api {
  read(_key: string) {
    return 'real'
  }
}

describe('replaceProperty', () => {
  it('hides the patch and removes it without a trace', () => {
    const api = new Api()
    const restore = replaceProperty(api, 'read', () => 'patched')
    expect(api.read('a')).toBe('patched')
    expect(Object.keys(api)).toEqual([])
    expect(api.read.name).toBe('read')
    expect(api.read.length).toBe(1)

    restore()
    expect(Object.getOwnPropertyNames(api)).toEqual([])
    expect(api.read).toBe(Api.prototype.read)
  })

  it('puts back an own property exactly', () => {
    const api = { read: own }
    const restore = replaceProperty(api, 'read', () => 'patched')
    expect(Object.keys(api)).toEqual(['read'])
    restore()
    expect(Object.getOwnPropertyDescriptor(api, 'read')).toEqual({
      value: own,
      writable: true,
      enumerable: true,
      configurable: true,
    })
  })

  it('leaves a later patch by someone else in place', () => {
    const api = new Api()
    const restore = replaceProperty(api, 'read', () => 'patched')
    api.read = theirs
    restore()
    expect(api.read).toBe(theirs)
  })
})
