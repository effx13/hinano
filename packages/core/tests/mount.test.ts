import { afterEach, describe, expect, it } from 'vitest'
import { createHinano } from '../src'
import type { HinanoInstance } from '../src'

let hinano: HinanoInstance | undefined

afterEach(() => {
  hinano?.destroy()
  hinano = undefined
  document.body.replaceChildren()
  localStorage.clear()
})

const hosts = () => document.querySelectorAll('hinano-devtools')

describe('mount', () => {
  it('appends the host to the root element, not the body', () => {
    hinano = createHinano('test', { hooks: false })

    const host = document.querySelector('hinano-devtools') as HTMLElement
    expect(host).not.toBeNull()
    expect(host.parentElement).toBe(document.documentElement)
    expect(document.body.contains(host)).toBe(false)
    expect(host.shadowRoot).not.toBeNull()
  })

  it('appends the host to the given container', () => {
    const container = document.body.appendChild(document.createElement('section'))
    hinano = createHinano('test', { hooks: false, container })

    expect(hosts()).toHaveLength(1)
    expect(container.querySelector('hinano-devtools')?.parentElement).toBe(container)
  })

  it('pins the host style with important declarations', () => {
    hinano = createHinano('test', { hooks: false })
    const host = document.querySelector('hinano-devtools') as HTMLElement

    expect(host.style.cssText).toContain('direction: ltr !important')
    expect(host.style.getPropertyValue('direction')).toBe('ltr')
    expect(host.style.getPropertyPriority('direction')).toBe('important')
    expect(host.style.getPropertyPriority('position')).toBe('important')
    expect(host.style.getPropertyValue('z-index')).toBe('2147483647')
  })

  it('removes the host on destroy', () => {
    hinano = createHinano('test', { hooks: false })
    expect(hosts()).toHaveLength(1)

    hinano.destroy()
    hinano = undefined
    expect(hosts()).toHaveLength(0)
  })
})
