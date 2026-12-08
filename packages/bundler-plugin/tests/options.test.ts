import { describe, expect, it } from 'vitest'
import { isEnabled, resolveOptions } from '../src/options'

const serve = { bundler: 'vite', command: 'serve', mode: 'development' } as const
const build = { bundler: 'vite', command: 'build', mode: 'production' } as const

describe('enabled', () => {
  it('defaults to dev servers only', () => {
    const options = resolveOptions()
    expect(isEnabled(options, serve, {})).toBe(true)
    expect(isEnabled(options, build, {})).toBe(false)
  })

  it('accepts booleans and functions', () => {
    expect(isEnabled(resolveOptions({ enabled: true }), build, {})).toBe(true)
    expect(isEnabled(resolveOptions({ enabled: false }), serve, {})).toBe(false)
    const staging = resolveOptions({ enabled: ({ mode }) => mode === 'staging' })
    expect(isEnabled(staging, { ...build, mode: 'staging' }, {})).toBe(true)
    expect(isEnabled(staging, build, {})).toBe(false)
  })

  it('lets the HINANO env variable override the config', () => {
    expect(isEnabled(resolveOptions({ enabled: false }), serve, { HINANO: 'true' })).toBe(true)
    expect(isEnabled(resolveOptions(), serve, { HINANO: 'false' })).toBe(false)
    expect(isEnabled(resolveOptions(), build, { HINANO: '1' })).toBe(true)
  })

  it('normalizes the path', () => {
    expect(resolveOptions({ path: '/tools/hinano' }).path).toBe('tools/hinano/')
  })
})
