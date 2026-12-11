import { injectStyle } from '@hinano/plugin-kit'

/** Forces the color scheme a page picks for itself, made by {@link createSchemeOverride}. */
export interface SchemeOverride {
  /**
   * Forces a scheme, or stops forcing one. Call it again after stylesheets changed, since a
   * page that did not support both schemes may do so now.
   */
  set(scheme?: 'light' | 'dark'): void
}

/**
 * Makes a page that declares `color-scheme: light dark`, in CSS on its root or in a
 * `<meta name="color-scheme">`, use one of the two, whatever the device prefers. That decides
 * its default colors, form controls, scrollbars and `light-dark()` values, which rewriting
 * media queries does not reach. Pages that support one scheme only are left alone.
 *
 * @param win - Page window.
 * @param nonce - CSP nonce for browsers without constructable stylesheets.
 * @returns The override. Nothing changes until {@link SchemeOverride.set} is called.
 */
export function createSchemeOverride(win: Window, nonce?: string): SchemeOverride {
  const doc = win.document
  let current: string | undefined
  let restore: (() => void) | undefined

  const declared = () => {
    const value = win.getComputedStyle(doc.documentElement).colorScheme
    if (value && value !== 'normal') return value
    return doc.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')?.content ?? ''
  }

  return {
    set(scheme) {
      if (restore && scheme === current) return
      restore?.()
      restore = undefined
      current = scheme
      if (scheme && /\blight\b/i.test(declared()) && /\bdark\b/i.test(declared())) {
        restore = injectStyle(doc, `:root{color-scheme:${scheme}!important}`, nonce)
      }
    },
  }
}
