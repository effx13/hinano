import { replace } from './patch'

/** Media feature values to emulate. Leave one out to use the real value. */
export interface MediaEmulation {
  colorScheme?: 'light' | 'dark'
  reducedMotion?: 'reduce' | 'no-preference'
}

/** What the last stylesheet scan found. */
export interface MediaStats {
  /** Media conditions rewritten, counting `@media`, `@import` and `<link media>`. */
  rules: number
  /** Stylesheets whose rules could be read. */
  sheets: number
  /** Cross-origin stylesheets whose rules cannot be read or changed. */
  blocked: number
}

/** Controls emulated media features on one window. */
export interface MediaEmulator {
  /** Applies new values. Passing no features restores everything. */
  set(emulation: MediaEmulation): MediaStats
  /** Restores stylesheets and `matchMedia`, and stops watching for new stylesheets. */
  dispose(): void
}

const TRUE = '(min-width: 0px)'
const FALSE = '(max-width: 0px)'
const FEATURE = /\(\s*(prefers-color-scheme|prefers-reduced-motion)\s*(?::\s*([a-z-]+)\s*)?\)/gi
const TRACK_LIMIT = 200

const isStyle = (node: Node | null) =>
  !!node && (node.nodeName === 'STYLE' || node.nodeName === 'LINK')

/**
 * Rewrites a media query list so the emulated features always or never match, keeping the
 * rest of each query. `(prefers-color-scheme: dark)` becomes a condition that is always true
 * while dark is emulated and never true while light is.
 *
 * @param text - Media query text, such as `screen and (prefers-color-scheme: dark)`.
 * @param emulation - Features to emulate.
 * @returns The rewritten text, or `text` itself when nothing applies.
 */
export function rewriteMedia(text: string, emulation: MediaEmulation): string {
  return text.replace(FEATURE, (match, feature: string, value: string | undefined) => {
    const wanted =
      feature.toLowerCase() === 'prefers-color-scheme'
        ? emulation.colorScheme
        : emulation.reducedMotion
    if (!wanted) return match
    const on = value ? value.toLowerCase() === wanted : wanted !== 'no-preference'
    return on ? TRUE : FALSE
  })
}

function isActive(emulation: MediaEmulation) {
  return !!(emulation.colorScheme || emulation.reducedMotion)
}

function changeEvent(win: Window & typeof globalThis, matches: boolean, media: string): Event {
  try {
    return new win.MediaQueryListEvent('change', { matches, media })
  } catch {
    const event = new win.Event('change')
    Object.defineProperties(event, { matches: { value: matches }, media: { value: media } })
    return event
  }
}

/**
 * Emulates `prefers-color-scheme` and `prefers-reduced-motion` for a page by rewriting the
 * conditions of matching CSSOM media rules (originals are kept for restoring), and by making
 * `MediaQueryList`s created through `matchMedia` report the emulated result and fire
 * `change` when it flips. Stylesheets added later are picked up while emulation is on.
 *
 * @param win - Page window.
 * @param onStats - Called with new counts when stylesheets added later were scanned.
 * @returns The emulator. Nothing changes until {@link MediaEmulator.set} is called.
 *
 * @remarks
 * Cross-origin stylesheets cannot be read, so only their `<link media>` attribute is
 * honored. Styles inside shadow roots, rules added later with `insertRule`, and
 * `MediaQueryList`s the page created before emulation started are not affected.
 */
export function emulateMedia(
  win: Window & typeof globalThis,
  onStats?: (stats: MediaStats) => void,
): MediaEmulator {
  const doc = win.document
  const originals = new Map<MediaList, string>()
  const tracked = new Map<MediaQueryList, boolean>()
  const realMatchMedia = win.matchMedia
  let emulation: MediaEmulation = {}
  let stats: MediaStats = { rules: 0, sheets: 0, blocked: 0 }
  let restoreMatchMedia: (() => void) | undefined
  let observer: MutationObserver | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let visited = new Set<MediaList>()

  const evaluate = (query: string) =>
    realMatchMedia.call(win, rewriteMedia(query, emulation)).matches

  const visitList = (list: MediaList | null | undefined) => {
    if (!list) return
    visited.add(list)
    const original = originals.get(list) ?? list.mediaText
    const next = rewriteMedia(original, emulation)
    if (next !== original) {
      originals.set(list, original)
      if (list.mediaText !== next) list.mediaText = next
      stats.rules++
    } else if (originals.has(list)) {
      list.mediaText = original
      originals.delete(list)
    }
  }

  const visitSheet = (sheet: CSSStyleSheet | null, seen: Set<CSSStyleSheet>) => {
    if (!sheet || seen.has(sheet)) return
    seen.add(sheet)
    visitList(sheet.media)
    let rules: CSSRuleList
    try {
      rules = sheet.cssRules
    } catch {
      stats.blocked++
      return
    }
    stats.sheets++
    visitRules(rules, seen)
  }

  const visitRules = (rules: CSSRuleList, seen: Set<CSSStyleSheet>) => {
    for (let index = 0; index < rules.length; index++) {
      const rule = rules[index] as CSSRule & {
        media?: MediaList
        styleSheet?: CSSStyleSheet | null
        cssRules?: CSSRuleList
      }
      visitList(rule.media)
      if (rule.styleSheet) visitSheet(rule.styleSheet, seen)
      if (rule.cssRules) visitRules(rule.cssRules, seen)
    }
  }

  const scan = () => {
    clearTimeout(timer)
    timer = undefined
    stats = { rules: 0, sheets: 0, blocked: 0 }
    const seen = new Set<CSSStyleSheet>()
    const sheets = [
      ...Array.from(doc.styleSheets),
      ...((doc as Document & { adoptedStyleSheets?: CSSStyleSheet[] }).adoptedStyleSheets ?? []),
    ]
    visited = new Set()
    for (const sheet of sheets) visitSheet(sheet as CSSStyleSheet, seen)
    for (const list of originals.keys()) if (!visited.has(list)) originals.delete(list)
  }

  const schedule = () => {
    timer ??= setTimeout(() => {
      scan()
      onStats?.({ ...stats })
    }, 50)
  }

  const onLoad = (event: Event) => {
    if (isStyle(event.target as Node)) schedule()
  }

  const watch = (on: boolean) => {
    if (on === !!observer) return
    if (on) {
      observer = new win.MutationObserver((records) => {
        for (const record of records) {
          if (isStyle(record.target) || Array.from(record.addedNodes).some(isStyle)) {
            return schedule()
          }
        }
      })
      observer.observe(doc, { childList: true, subtree: true })
      doc.addEventListener('load', onLoad, true)
    } else {
      observer!.disconnect()
      observer = undefined
      doc.removeEventListener('load', onLoad, true)
      clearTimeout(timer)
      timer = undefined
    }
  }

  const track = (list: MediaQueryList, query: string) => {
    if (tracked.size >= TRACK_LIMIT) tracked.delete(tracked.keys().next().value!)
    try {
      Object.defineProperty(list, 'matches', { configurable: true, get: () => evaluate(query) })
      tracked.set(list, list.matches)
    } catch {}
  }

  const notify = () => {
    for (const [list, before] of tracked) {
      const after = list.matches
      tracked.set(list, after)
      if (after !== before && typeof list.dispatchEvent === 'function') {
        list.dispatchEvent(changeEvent(win, after, list.media))
      }
    }
  }

  const patchMatchMedia = (on: boolean) => {
    if (on && !restoreMatchMedia && typeof realMatchMedia === 'function') {
      restoreMatchMedia = replace(win, 'matchMedia', function (this: Window, query: string) {
        const list = realMatchMedia.call(this, query)
        FEATURE.lastIndex = 0
        if (FEATURE.test(String(query))) track(list, String(query))
        return list
      })
    } else if (!on && restoreMatchMedia) {
      restoreMatchMedia()
      restoreMatchMedia = undefined
      for (const list of tracked.keys()) delete (list as { matches?: boolean }).matches
      notify()
      tracked.clear()
    }
  }

  const set = (next: MediaEmulation) => {
    emulation = { ...next }
    const active = isActive(emulation)
    if (active) scan()
    else {
      for (const [list, text] of originals) list.mediaText = text
      originals.clear()
      stats = { rules: 0, sheets: 0, blocked: 0 }
    }
    watch(active)
    if (active) {
      patchMatchMedia(true)
      notify()
    } else patchMatchMedia(false)
    return { ...stats }
  }

  return {
    set,
    dispose: () => void set({}),
  }
}
