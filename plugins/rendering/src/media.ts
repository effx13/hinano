import { replaceProperty, weakRef } from '@hinano/agent'
import type { WeakReference } from '@hinano/agent'

/** Media type and feature values to emulate. Leave one out to use the real value. */
export interface MediaEmulation {
  mediaType?: 'print' | 'screen'
  colorScheme?: 'light' | 'dark'
  reducedMotion?: 'reduce' | 'no-preference'
  contrast?: 'more' | 'less' | 'custom'
  forcedColors?: 'active' | 'none'
  reducedTransparency?: 'reduce' | 'no-preference'
}

type Feature = Exclude<keyof MediaEmulation, 'mediaType'>

/** The media feature each option of {@link MediaEmulation} stands for, and its values. */
export const MEDIA_FEATURES: Record<Feature, { name: string; values: readonly string[] }> = {
  colorScheme: { name: 'prefers-color-scheme', values: ['light', 'dark'] },
  forcedColors: { name: 'forced-colors', values: ['active', 'none'] },
  contrast: { name: 'prefers-contrast', values: ['more', 'less', 'custom'] },
  reducedMotion: { name: 'prefers-reduced-motion', values: ['reduce', 'no-preference'] },
  reducedTransparency: {
    name: 'prefers-reduced-transparency',
    values: ['reduce', 'no-preference'],
  },
}

/** The media types that can be emulated. */
export const MEDIA_TYPES: readonly string[] = ['print', 'screen']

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

/**
 * Key of the hidden `window` property that holds a {@link MediaRegistry} while emulation is
 * on. hinano's own panels read it so emulation does not change what they report.
 */
export const MEDIA_KEY = '__HINANO_MEDIA__'

/** What `window[MEDIA_KEY]` offers while emulation is on. */
export interface MediaRegistry {
  /** The page's own `matchMedia`, which answers with the real values. Call it on the window. */
  matchMedia: Window['matchMedia']
  /** The authored text of a media list that emulation rewrote, or `undefined` for any other. */
  mediaText(list: MediaList): string | undefined
}

const TRUE = '(min-width: 0px)'
const FALSE = '(max-width: 0px)'
const FEATURE =
  /\(\s*(prefers-color-scheme|prefers-reduced-motion|prefers-contrast|forced-colors|prefers-reduced-transparency)\s*(?::\s*([a-z-]+)\s*)?\)/gi
const TYPE = /^\s*(?:(not|only)\s+)?(print|screen)\b/i
const TYPE_ANYWHERE = /\b(?:print|screen)\b/i
const NEGATIVE = ['no-preference', 'none']
const RESCAN_MS = 50
const PRUNE_AT = 64

interface SheetRecord {
  rewritten: Set<MediaList>
  sheets: number
  blocked: number
}

const isStyle = (node: Node | null) =>
  !!node && (node.nodeName === 'STYLE' || node.nodeName === 'LINK')

const mayHoldStyles = (node: Node) => isStyle(node) || !!(node as Element).firstElementChild

function rewriteType(query: string, wanted: string): string {
  return query.replace(/[^,(]*(?:\([^)]*\)?[^,(]*)*/g, (part) => {
    const match = TYPE.exec(part)
    if (!match) return part
    const negated = match[1]?.toLowerCase() === 'not'
    if (match[2]!.toLowerCase() !== wanted) return negated ? ' all' : ' not all'
    return `${negated ? ' not' : ''} all${part.slice(match[0].length)}`
  })
}

/**
 * Rewrites a media query list so the emulated media type and features always or never match,
 * keeping the rest of each query. `(prefers-color-scheme: dark)` becomes a condition that is
 * always true while dark is emulated and never true while light is.
 *
 * @param text - Media query text, such as `screen and (prefers-color-scheme: dark)`.
 * @param emulation - What to emulate.
 * @returns The rewritten text, or `text` itself when nothing applies.
 *
 * @example
 * rewriteMedia('print', { mediaType: 'print' }) // 'all'
 */
export function rewriteMedia(text: string, emulation: MediaEmulation): string {
  const { mediaType } = emulation
  const typed = mediaType ? rewriteType(text, mediaType).trim() : text
  return typed.replace(FEATURE, (match, feature: string, value: string | undefined) => {
    const name = feature.toLowerCase()
    const key = (Object.keys(MEDIA_FEATURES) as Feature[]).find(
      (item) => MEDIA_FEATURES[item].name === name,
    )!
    const wanted = emulation[key]
    if (!wanted) return match
    const on = value ? value.toLowerCase() === wanted : !NEGATIVE.includes(wanted)
    return on ? TRUE : FALSE
  })
}

const isActive = (emulation: MediaEmulation) => Object.values(emulation).some(Boolean)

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
 * Emulates a CSS media type and features such as `prefers-color-scheme` for a page by
 * rewriting the conditions of matching CSSOM media rules (originals are kept for restoring), and by making
 * `MediaQueryList`s created through `matchMedia` report the emulated result and fire
 * `change` when it flips. Stylesheets added later are picked up while emulation is on, and
 * only those are read again.
 *
 * @param win - Page window.
 * @param onStats - Called with new counts when stylesheets were added, changed or removed.
 * @returns The emulator. Nothing changes until {@link MediaEmulator.set} is called.
 *
 * @remarks
 * Cross-origin stylesheets cannot be read, so only their `<link media>` attribute is
 * honored. Styles inside shadow roots, rules added later with `insertRule`, and
 * `MediaQueryList`s the page created before emulation started are not affected.
 *
 * Every `MediaQueryList` made while emulation is on is followed for as long as the page keeps
 * it, and gets its real `matches` back when emulation is turned off. Browsers without
 * `WeakRef` keep those lists alive until then. While emulation is on,
 * `window[MEDIA_KEY]` holds a {@link MediaRegistry} with the real `matchMedia` and the
 * authored media texts.
 *
 * @example
 * const emulator = emulateMedia(window)
 * emulator.set({ colorScheme: 'dark' })
 * emulator.dispose()
 */
export function emulateMedia(
  win: Window & typeof globalThis,
  onStats?: (stats: MediaStats) => void,
): MediaEmulator {
  const doc = win.document
  const host = win as unknown as Record<string, unknown>
  const originals = new Map<MediaList, string>()
  const records = new Map<CSSStyleSheet, SheetRecord>()
  const pending = new Set<Node>()
  const tracked = new Set<WeakReference<MediaQueryList>>()
  let reported = new WeakMap<MediaQueryList, boolean>()
  let pruneAt = PRUNE_AT
  const realMatchMedia = win.matchMedia
  let emulation: MediaEmulation = {}
  let restoreMatchMedia: (() => void) | undefined
  let observer: MutationObserver | undefined
  let timer: ReturnType<typeof setTimeout> | undefined

  const registry: MediaRegistry = {
    matchMedia: realMatchMedia,
    mediaText: (list) => originals.get(list),
  }

  const evaluate = (query: string) =>
    realMatchMedia.call(win, rewriteMedia(query, emulation)).matches

  const visitList = (list: MediaList | null | undefined, record: SheetRecord) => {
    if (!list) return
    const original = originals.get(list) ?? list.mediaText
    const next = rewriteMedia(original, emulation)
    if (next !== original) {
      originals.set(list, original)
      if (list.mediaText !== next) list.mediaText = next
      record.rewritten.add(list)
    } else if (originals.has(list)) {
      list.mediaText = original
      originals.delete(list)
    }
  }

  const visitSheet = (
    sheet: CSSStyleSheet | null,
    record: SheetRecord,
    seen: Set<CSSStyleSheet>,
  ) => {
    if (!sheet || seen.has(sheet)) return
    seen.add(sheet)
    visitList(sheet.media, record)
    let rules: CSSRuleList
    try {
      rules = sheet.cssRules
    } catch {
      record.blocked++
      return
    }
    record.sheets++
    visitRules(rules, record, seen)
  }

  const visitRules = (rules: CSSRuleList, record: SheetRecord, seen: Set<CSSStyleSheet>) => {
    for (let index = 0; index < rules.length; index++) {
      const rule = rules[index] as CSSRule & {
        media?: MediaList
        styleSheet?: CSSStyleSheet | null
        cssRules?: CSSRuleList
      }
      visitList(rule.media, record)
      if (rule.styleSheet) visitSheet(rule.styleSheet, record, seen)
      if (rule.cssRules) visitRules(rule.cssRules, record, seen)
    }
  }

  const scanSheet = (sheet: CSSStyleSheet) => {
    const previous = records.get(sheet)
    const record: SheetRecord = { rewritten: new Set(), sheets: 0, blocked: 0 }
    records.set(sheet, record)
    visitSheet(sheet, record, new Set())
    previous?.rewritten.forEach((list) => {
      if (!record.rewritten.has(list)) originals.delete(list)
    })
  }

  const forget = (sheet: CSSStyleSheet) => {
    records.get(sheet)!.rewritten.forEach((list) => {
      const original = originals.get(list)
      if (original !== undefined) list.mediaText = original
      originals.delete(list)
    })
    records.delete(sheet)
  }

  // Reads every stylesheet when `all` is set, otherwise only new ones and those of `pending`.
  const scan = (all: boolean) => {
    clearTimeout(timer)
    timer = undefined
    const current = new Set<CSSStyleSheet>([
      ...Array.from(doc.styleSheets),
      ...((doc as Document & { adoptedStyleSheets?: CSSStyleSheet[] }).adoptedStyleSheets ?? []),
    ])
    const changed = new Set<CSSStyleSheet | null | undefined>()
    pending.forEach((node) => changed.add((node as Partial<HTMLStyleElement>).sheet))
    pending.clear()
    let touched = false
    for (const sheet of Array.from(records.keys())) {
      if (current.has(sheet)) continue
      forget(sheet)
      touched = true
    }
    for (const sheet of current) {
      if (!all && records.has(sheet) && !changed.has(sheet)) continue
      scanSheet(sheet)
      touched = true
    }
    return touched
  }

  const count = (): MediaStats => {
    const stats = { rules: 0, sheets: 0, blocked: 0 }
    records.forEach((record) => {
      stats.rules += record.rewritten.size
      stats.sheets += record.sheets
      stats.blocked += record.blocked
    })
    return stats
  }

  const schedule = () => {
    timer ??= setTimeout(() => {
      if (scan(false)) onStats?.(count())
    }, RESCAN_MS)
  }

  const onLoad = (event: Event) => {
    const node = event.target as Node
    if (!isStyle(node)) return
    pending.add(node)
    schedule()
  }

  const watch = (on: boolean) => {
    if (on === !!observer) return
    if (on) {
      observer = new win.MutationObserver((mutations) => {
        let found = false
        for (const mutation of mutations) {
          if (isStyle(mutation.target)) {
            pending.add(mutation.target)
            found = true
          }
          found ||=
            Array.from(mutation.addedNodes).some(mayHoldStyles) ||
            Array.from(mutation.removedNodes).some(mayHoldStyles)
        }
        if (found) schedule()
      })
      observer.observe(doc, { childList: true, subtree: true })
      doc.addEventListener('load', onLoad, true)
    } else {
      observer!.disconnect()
      observer = undefined
      doc.removeEventListener('load', onLoad, true)
      clearTimeout(timer)
      timer = undefined
      pending.clear()
    }
  }

  const live = () => {
    const lists: MediaQueryList[] = []
    tracked.forEach((ref) => {
      const list = ref.deref()
      if (list) lists.push(list)
      else tracked.delete(ref)
    })
    pruneAt = Math.max(PRUNE_AT, tracked.size * 2)
    return lists
  }

  const track = (list: MediaQueryList, query: string) => {
    try {
      Object.defineProperty(list, 'matches', { configurable: true, get: () => evaluate(query) })
    } catch {
      return
    }
    reported.set(list, list.matches)
    tracked.add(weakRef(list))
    if (tracked.size >= pruneAt) live()
  }

  const notify = (lists: MediaQueryList[]) => {
    for (const list of lists) {
      const after = list.matches
      if (after === reported.get(list)) continue
      reported.set(list, after)
      if (typeof list.dispatchEvent === 'function') {
        list.dispatchEvent(changeEvent(win, after, list.media))
      }
    }
  }

  const patchMatchMedia = (on: boolean) => {
    if (on && !restoreMatchMedia && typeof realMatchMedia === 'function') {
      restoreMatchMedia = replaceProperty(
        win,
        'matchMedia',
        function (this: Window, query: string) {
          const list = realMatchMedia.call(this, query)
          FEATURE.lastIndex = 0
          if (FEATURE.test(String(query)) || TYPE_ANYWHERE.test(String(query)))
            track(list, String(query))
          return list
        },
      )
      Object.defineProperty(host, MEDIA_KEY, { configurable: true, value: registry })
    } else if (!on && restoreMatchMedia) {
      restoreMatchMedia()
      restoreMatchMedia = undefined
      if (host[MEDIA_KEY] === registry) delete host[MEDIA_KEY]
      const lists = live()
      for (const list of lists) delete (list as { matches?: boolean }).matches
      notify(lists)
      tracked.clear()
      reported = new WeakMap()
    }
  }

  const set = (next: MediaEmulation) => {
    emulation = { ...next }
    const active = isActive(emulation)
    if (active) scan(true)
    else {
      for (const [list, text] of originals) list.mediaText = text
      originals.clear()
      records.clear()
    }
    watch(active)
    patchMatchMedia(active)
    if (active) notify(live())
    return count()
  }

  return {
    set,
    dispose: () => void set({}),
  }
}
