import { describe, expect, it } from 'vitest'
import type { SvelteLegacyComponent } from '../src/svelte'
import { svelteHook } from '../src/svelte'

const component = (name: string): SvelteLegacyComponent => ({
  $$: { fragment: {} },
  constructor: { name },
})

function setup() {
  const target = new EventTarget() as unknown as typeof globalThis & {
    __svelte?: { v?: Set<string> }
  }
  return { target, handle: svelteHook.install(target)! }
}

const register = (target: EventTarget, detail: unknown) =>
  target.dispatchEvent(new CustomEvent('SvelteRegisterComponent', { detail }))

describe('svelte hook', () => {
  it('needs a target that dispatches events', () => {
    expect(svelteHook.install({} as never)).toBeUndefined()
  })

  it('records components from SvelteRegisterComponent events', () => {
    const { target, handle } = setup()
    expect(handle.detected()).toBe(false)

    const first = component('App')
    const second = component('Counter')
    register(target, { component: first })
    register(target, { component: second })
    register(target, {})
    register(target, null)

    expect(handle.legacy()).toEqual([first, second])
    expect(handle.detected()).toBe(true)
  })

  it('drops destroyed components', () => {
    const { target, handle } = setup()
    const kept = component('Kept')
    const destroyed = component('Destroyed')
    const nulled = component('Nulled')
    register(target, { component: kept })
    register(target, { component: destroyed })
    register(target, { component: nulled })

    destroyed.$$ = {}
    nulled.$$ = null
    expect(handle.legacy()).toEqual([kept])
  })

  it('returns a copy', () => {
    const { target, handle } = setup()
    register(target, { component: component('App') })
    handle.legacy().length = 0
    expect(handle.legacy()).toHaveLength(1)
  })

  it('detects Svelte 5 through __svelte.v', () => {
    const { target, handle } = setup()
    target.__svelte = { v: new Set() }
    expect(handle.detected()).toBe(false)
    target.__svelte.v!.add('5')
    expect(handle.detected()).toBe(true)
  })
})
