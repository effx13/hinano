import { describe, expect, it } from 'vitest'
import { installHooks } from '../src'

const target = () => ({}) as typeof globalThis

describe('installHooks', () => {
  it('skips excluded hooks', () => {
    const registry = installHooks({ target: target(), exclude: ['react'] })
    expect(registry.react).toBeUndefined()
  })

  it.each([1, 'react', {}, null, true])('ignores a corrupt exclude list: %j', (exclude) => {
    const registry = installHooks({ target: target(), exclude: exclude as never })
    expect(registry.react).toBeDefined()
  })

  it.each([1, 'react', {}, null])('ignores a corrupt include list: %j', (include) => {
    const registry = installHooks({ target: target(), include: include as never })
    expect(registry.react).toBeDefined()
  })
})
