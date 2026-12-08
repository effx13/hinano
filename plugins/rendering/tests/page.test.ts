import { afterEach, describe, expect, it } from 'vitest'
import { createRendering } from '../src/controller'
import { OUTLINE_CSS } from '../src/outline'
import { showTouches } from '../src/touches'

const host = () => document.querySelector('hinano-rendering') as HTMLElement | null

afterEach(() => localStorage.clear())

describe('showTouches', () => {
  it('draws circles for pressed pointers in a click-through layer', () => {
    const stop = showTouches(window)
    const target = document.createElement('div')
    document.body.append(target)
    let seen = 0
    target.addEventListener('pointerdown', () => seen++)

    const init = { bubbles: true, pointerId: 3, pointerType: 'mouse', clientX: 10, clientY: 20 }
    target.dispatchEvent(new PointerEvent('pointerdown', init))
    expect(seen).toBe(1)
    expect(host()?.style.cssText).toContain('pointer-events: none !important')
    expect(host()!.shadowRoot!.children).toHaveLength(1)

    window.dispatchEvent(new PointerEvent('pointerup', init))
    expect(host()!.shadowRoot!.children).toHaveLength(0)
    stop()
    expect(host()).toBeNull()
    target.remove()
  })
})

describe('createRendering', () => {
  it('saves settings and applies them again on load', () => {
    const real = window.matchMedia
    const first = createRendering(window)
    first.toggle('outline', true)
    expect(localStorage.getItem('hinano:rendering:outline')).toBe('true')
    first.dispose()

    const second = createRendering(window)
    expect(second.enabled('outline')).toBe(true)
    second.setMedia({ colorScheme: 'dark' })
    expect(JSON.parse(localStorage.getItem('hinano:rendering:media')!)).toEqual({
      colorScheme: 'dark',
    })
    second.dispose()
    expect(window.matchMedia).toBe(real)
  })

  it('outlines everything except hinano elements', () => {
    expect(OUTLINE_CSS).toContain(':not(hinano-devtools)')
    expect(OUTLINE_CSS.split('\n')).toHaveLength(6)
  })
})
