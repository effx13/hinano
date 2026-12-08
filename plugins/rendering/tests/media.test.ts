import { afterEach, describe, expect, it, vi } from 'vitest'
import { emulateMedia, rewriteMedia } from '../src/media'

afterEach(() => {
  document.head.innerHTML = ''
})

describe('rewriteMedia', () => {
  it('turns emulated features into always or never matching conditions', () => {
    const dark = { colorScheme: 'dark' } as const
    expect(rewriteMedia('(prefers-color-scheme: dark)', dark)).toBe('(min-width: 0px)')
    expect(rewriteMedia('screen and (prefers-color-scheme:light)', dark)).toBe(
      'screen and (max-width: 0px)',
    )
    expect(rewriteMedia('(PREFERS-COLOR-SCHEME: Dark)', dark)).toBe('(min-width: 0px)')
    expect(rewriteMedia('(prefers-reduced-motion: reduce)', dark)).toBe(
      '(prefers-reduced-motion: reduce)',
    )
    expect(rewriteMedia('(min-width: 600px)', dark)).toBe('(min-width: 600px)')
  })

  it('handles reduced motion and the boolean form', () => {
    const reduce = { reducedMotion: 'reduce' } as const
    expect(rewriteMedia('(prefers-reduced-motion: no-preference)', reduce)).toBe('(max-width: 0px)')
    expect(rewriteMedia('(prefers-reduced-motion)', reduce)).toBe('(min-width: 0px)')
    expect(rewriteMedia('(prefers-reduced-motion)', { reducedMotion: 'no-preference' })).toBe(
      '(max-width: 0px)',
    )
    expect(
      rewriteMedia('(prefers-reduced-motion: reduce), print', {
        reducedMotion: 'reduce',
        colorScheme: 'light',
      }),
    ).toBe('(min-width: 0px), print')
  })
})

describe('emulateMedia', () => {
  it('rewrites media rules and restores them', () => {
    const style = document.createElement('style')
    style.textContent =
      '@media (prefers-color-scheme: dark) { a { color: red } } @media print { a { color: blue } }'
    document.head.append(style)
    const sheet = style.sheet!
    const rule = sheet.cssRules[0] as CSSMediaRule
    const before = rule.media.mediaText

    const emulator = emulateMedia(window)
    expect(emulator.set({ colorScheme: 'dark' })).toEqual({ rules: 1, sheets: 1, blocked: 0 })
    expect(rule.media.mediaText).toBe('(min-width: 0px)')
    expect(emulator.set({ colorScheme: 'light' }).rules).toBe(1)
    expect(rule.media.mediaText).toBe('(max-width: 0px)')
    emulator.dispose()
    expect(rule.media.mediaText).toBe(before)
    expect((sheet.cssRules[1] as CSSMediaRule).media.mediaText).toBe('print')
  })

  it('patches matchMedia while active and fires change', () => {
    const real = window.matchMedia
    const emulator = emulateMedia(window)
    emulator.set({ colorScheme: 'dark' })
    expect(Object.getOwnPropertyNames(window)).toContain('matchMedia')
    const list = window.matchMedia('(prefers-color-scheme: dark)')
    expect(list.matches).toBe(true)
    expect(list.media).toBe('(prefers-color-scheme: dark)')
    const listener = vi.fn<(event: Event) => void>()
    list.addEventListener('change', listener)
    emulator.set({ colorScheme: 'light' })
    expect(list.matches).toBe(false)
    expect(listener).toHaveBeenCalledTimes(1)
    emulator.dispose()
    expect(window.matchMedia).toBe(real)
    expect(Object.getOwnPropertyNames(list)).not.toContain('matches')
  })

  it('picks up stylesheets added later', async () => {
    const onStats = vi.fn<() => void>()
    const emulator = emulateMedia(window, onStats)
    emulator.set({ reducedMotion: 'reduce' })
    const style = document.createElement('style')
    style.textContent = '@media (prefers-reduced-motion: reduce) { * { animation: none } }'
    document.head.append(style)
    await vi.waitFor(() => expect(onStats).toHaveBeenCalled())
    expect((style.sheet!.cssRules[0] as CSSMediaRule).media.mediaText).toBe('(min-width: 0px)')
    emulator.dispose()
  })
})
