import { afterEach, describe, expect, it, vi } from 'vitest'
import { createStyles } from '../src/page/css'

const matchedRules = (element: Element) => createStyles().matched(element, () => 0).matchedCSSRules

const KEY = '__HINANO_MEDIA__'
const host = window as unknown as Record<string, unknown>

afterEach(() => {
  delete host[KEY]
  document.head.innerHTML = ''
  document.body.innerHTML = ''
})

function page() {
  const style = document.createElement('style')
  style.textContent = '@media (prefers-color-scheme: dark) { p { color: red } }'
  document.head.append(style)
  const element = document.createElement('p')
  document.body.append(element)
  return { element, media: (style.sheet!.cssRules[0] as CSSMediaRule).media }
}

describe('matchedRules under media emulation', () => {
  it('shows the authored media text and asks the real matchMedia', () => {
    const { element, media } = page()
    const authored = media.mediaText
    media.mediaText = '(min-width: 0px)'
    const real = window.matchMedia
    const patched = vi.fn<typeof window.matchMedia>(() => ({ matches: false }) as MediaQueryList)
    window.matchMedia = patched
    Object.defineProperty(host, KEY, {
      configurable: true,
      value: {
        matchMedia: real,
        mediaText: (list: MediaList) => (list === media ? authored : undefined),
      },
    })

    try {
      const rules = matchedRules(element)
      expect(rules).toHaveLength(1)
      expect(rules[0]!.media).toEqual([authored])
      expect(patched).not.toHaveBeenCalled()
    } finally {
      window.matchMedia = real
    }
  })

  it('shows the media text as it is without emulation', () => {
    const { element, media } = page()
    media.mediaText = '(min-width: 0px)'
    expect(matchedRules(element)[0]!.media).toEqual(['(min-width: 0px)'])
  })
})
