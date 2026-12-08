import { afterEach, describe, expect, it } from 'vitest'
import { createNoah } from '../src'
import type { NoahInstance } from '../src'

let noah: NoahInstance | undefined

afterEach(() => {
  noah?.destroy()
  noah = undefined
  document.body.replaceChildren()
  localStorage.clear()
})

const hosts = () => document.querySelectorAll('noah-devtools')

describe('mount', () => {
  it('appends the host to the root element, not the body', () => {
    noah = createNoah('test', { hooks: false })

    const host = document.querySelector('noah-devtools') as HTMLElement
    expect(host).not.toBeNull()
    expect(host.parentElement).toBe(document.documentElement)
    expect(document.body.contains(host)).toBe(false)
    expect(host.shadowRoot).not.toBeNull()
  })

  it('appends the host to the given container', () => {
    const container = document.body.appendChild(document.createElement('section'))
    noah = createNoah('test', { hooks: false, container })

    expect(hosts()).toHaveLength(1)
    expect(container.querySelector('noah-devtools')?.parentElement).toBe(container)
  })

  it('pins the host style with important declarations', () => {
    noah = createNoah('test', { hooks: false })
    const host = document.querySelector('noah-devtools') as HTMLElement

    expect(host.style.cssText).toContain('direction: ltr !important')
    expect(host.style.getPropertyValue('direction')).toBe('ltr')
    expect(host.style.getPropertyPriority('direction')).toBe('important')
    expect(host.style.getPropertyPriority('position')).toBe('important')
    expect(host.style.getPropertyValue('z-index')).toBe('2147483647')
  })

  it('removes the host on destroy', () => {
    noah = createNoah('test', { hooks: false })
    expect(hosts()).toHaveLength(1)

    noah.destroy()
    noah = undefined
    expect(hosts()).toHaveLength(0)
  })
})
