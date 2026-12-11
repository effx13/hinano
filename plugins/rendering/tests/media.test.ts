import { afterEach, describe, expect, it, vi } from 'vitest'
import { emulateMedia, MEDIA_KEY, rewriteMedia } from '../src/media'
import type { MediaRegistry } from '../src/media'

const registryOf = () => (window as unknown as Record<string, MediaRegistry | undefined>)[MEDIA_KEY]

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

describe('rewriteMedia for media types', () => {
  it('turns the type into all or nothing, keeping the rest of each query', () => {
    const print = { mediaType: 'print' } as const
    expect(rewriteMedia('print', print)).toBe('all')
    expect(rewriteMedia('only print and (min-width: 1px)', print)).toBe('all and (min-width: 1px)')
    expect(rewriteMedia('screen and (min-width: 1px)', print)).toBe('not all')
    expect(rewriteMedia('not screen and (color)', print)).toBe('all')
    expect(rewriteMedia('not print', print)).toBe('not all')
    expect(rewriteMedia('screen, print and (max-width: min(1px, 2px))', print)).toBe(
      'not all, all and (max-width: min(1px, 2px))',
    )
    expect(rewriteMedia('(min-width: 600px)', print)).toBe('(min-width: 600px)')
    expect(rewriteMedia('print', { colorScheme: 'dark' })).toBe('print')
    expect(
      rewriteMedia('screen and (prefers-color-scheme: dark)', {
        mediaType: 'screen',
        colorScheme: 'dark',
      }),
    ).toBe('all and (min-width: 0px)')
  })

  it('handles the other features and their boolean forms', () => {
    expect(rewriteMedia('(prefers-contrast: more)', { contrast: 'less' })).toBe('(max-width: 0px)')
    expect(rewriteMedia('(forced-colors)', { forcedColors: 'active' })).toBe('(min-width: 0px)')
    expect(rewriteMedia('(forced-colors)', { forcedColors: 'none' })).toBe('(max-width: 0px)')
    expect(
      rewriteMedia('(prefers-reduced-transparency: reduce)', { reducedTransparency: 'reduce' }),
    ).toBe('(min-width: 0px)')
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

  it('follows every list however many are made, and restores them all', () => {
    const emulator = emulateMedia(window)
    emulator.set({ colorScheme: 'dark' })
    const theme = window.matchMedia('(prefers-color-scheme: dark)')
    const listener = vi.fn<(event: Event) => void>()
    theme.addEventListener('change', listener)
    const others = Array.from({ length: 300 }, () =>
      window.matchMedia('(prefers-color-scheme: light)'),
    )

    emulator.set({ colorScheme: 'light' })
    expect(theme.matches).toBe(false)
    expect(listener).toHaveBeenCalledTimes(1)
    expect(others.every((list) => list.matches)).toBe(true)

    emulator.dispose()
    for (const list of [theme, ...others]) {
      expect(Object.getOwnPropertyNames(list)).not.toContain('matches')
    }
  })

  it('stops following lists the page dropped', () => {
    const dropped = new WeakSet<object>()
    class FakeRef {
      constructor(private readonly value: object) {}
      deref() {
        return dropped.has(this.value) ? undefined : this.value
      }
    }
    vi.stubGlobal('WeakRef', FakeRef)
    try {
      const emulator = emulateMedia(window)
      emulator.set({ colorScheme: 'dark' })
      const gone = window.matchMedia('(prefers-color-scheme: dark)')
      const listener = vi.fn<(event: Event) => void>()
      gone.addEventListener('change', listener)
      dropped.add(gone)
      emulator.set({ colorScheme: 'light' })
      expect(listener).not.toHaveBeenCalled()
      emulator.dispose()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('offers the real matchMedia and authored media texts to hinano panels', () => {
    const real = window.matchMedia
    const style = document.createElement('style')
    style.textContent =
      '@media (prefers-color-scheme: dark) { a { color: red } } @media print { a { color: blue } }'
    document.head.append(style)
    const [dark, print] = Array.from(style.sheet!.cssRules) as CSSMediaRule[]
    const authored = dark!.media.mediaText

    const emulator = emulateMedia(window)
    expect(registryOf()).toBeUndefined()
    emulator.set({ colorScheme: 'dark' })
    const registry = registryOf()!
    expect(Object.keys(window)).not.toContain(MEDIA_KEY)
    expect(registry.matchMedia).toBe(real)
    expect(dark!.media.mediaText).toBe('(min-width: 0px)')
    expect(registry.mediaText(dark!.media)).toBe(authored)
    expect(registry.mediaText(print!.media)).toBeUndefined()

    const list = registry.matchMedia.call(window, '(prefers-color-scheme: dark)')
    expect(Object.getOwnPropertyNames(list)).not.toContain('matches')

    emulator.dispose()
    expect(MEDIA_KEY in window).toBe(false)
  })

  it('reads only new stylesheets again and forgets removed ones', async () => {
    const first = document.createElement('style')
    first.textContent = '@media (prefers-reduced-motion: reduce) { a { color: red } }'
    document.head.append(first)
    const onStats = vi.fn<(stats: { rules: number; sheets: number }) => void>()
    const emulator = emulateMedia(window, onStats)
    expect(emulator.set({ reducedMotion: 'reduce' })).toEqual({ rules: 1, sheets: 1, blocked: 0 })

    const sheet = first.sheet!
    const rules = sheet.cssRules
    const read = vi.fn<() => CSSRuleList>(() => rules)
    Object.defineProperty(sheet, 'cssRules', { configurable: true, get: read })

    const second = document.createElement('style')
    second.textContent = '@media (prefers-reduced-motion) { b { color: red } }'
    document.head.append(second)
    await vi.waitFor(() => expect(onStats).toHaveBeenCalledTimes(1))
    expect(onStats).toHaveBeenLastCalledWith({ rules: 2, sheets: 2, blocked: 0 })
    expect(read).not.toHaveBeenCalled()

    const rule = second.sheet!.cssRules[0] as CSSMediaRule
    second.remove()
    await vi.waitFor(() => expect(onStats).toHaveBeenCalledTimes(2))
    expect(onStats).toHaveBeenLastCalledWith({ rules: 1, sheets: 1, blocked: 0 })
    expect(rule.media.mediaText).toBe('(prefers-reduced-motion)')
    expect(read).not.toHaveBeenCalled()

    emulator.dispose()
    expect((rules[0] as CSSMediaRule).media.mediaText).toBe('(prefers-reduced-motion: reduce)')
  })
})
