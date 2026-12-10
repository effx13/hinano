import { createDisposables, createStorage } from '@hinano/plugin-kit'
import type { PluginStorage } from '@hinano/plugin-kit'
import type {
  Evidence,
  Hint,
  HintState,
  LinkStatus,
  PrefetchKind,
  RuleCondition,
  RuleSet,
  Situation,
  Summary,
  Timing,
  Visit,
} from './model'
import {
  applyEvidence,
  isConnect,
  isPrefetchRequest,
  isPreload,
  isSpeculation,
  linkKinds,
  linkStatus,
  matchesRule,
  pageOf,
  parseRules,
  prefetchedPages,
  ruleLabel,
  stateOf,
  summarize,
  warningsOf,
} from './model'
import { createOverlay } from './overlay'
import type { Overlay } from './overlay'

const UPDATE_MS = 250
const POLL_MS = 500
const MAX_HISTORY = 200
const MAX_URLS = 3000
const MAX_TIMINGS = 5
const USERS =
  'script[src],link[rel~="stylesheet" i][href],img,iframe[src],video,audio,source[src],track[src]'

/** A row of the list of prefetches. */
export interface HintRow {
  key: string
  kind: PrefetchKind
  text: string
  as?: string
  eagerness?: string
  state: HintState
  size?: number
  hidden?: boolean
  cached?: boolean
  duration?: number
  /** Path of the earlier page that declared it, unless it is the current one. */
  from?: string
  warnings: string[]
}

/** A row of the list of links. */
export interface LinkRow {
  id: number
  label: string
  url: string
  status: LinkStatus
}

/** Everything the panel shows. */
export interface Snapshot {
  hints: HintRow[]
  links: LinkRow[]
  summary: Summary
  /** What is wrong with the page's speculation rules. */
  errors: string[]
  notes: string[]
}

/** The part of the Network panel's service this plugin reads. */
export interface NetworkSource {
  list(): ReadonlyArray<{
    url: string
    requestHeaders: Record<string, string>
    start: number
    end?: number
    status?: number
    size?: number
    failed?: string
    finished: boolean
  }>
  subscribe(listener: () => void): () => void
}

/** Watches the page's prefetches. */
export interface Tracker {
  snapshot(): Snapshot
  /** Calls back after something changed, while {@link Tracker.setActive} is on. */
  subscribe(listener: () => void): () => void
  /** Collects links and notifies subscribers while on. */
  setActive(on: boolean): void
  overlay(): boolean
  setOverlay(on: boolean): void
  /** The link a row stands for, if it is still known. */
  linkOf(id: number): Element | undefined
  /** Forgets what earlier pages prefetched, and which pages were visited. */
  forget(): void
  /** Reads `fetch` prefetches from the Network panel. */
  connect(network: NetworkSource): void
  dispose(): void
}

type NavigationTiming = PerformanceNavigationTiming & {
  activationStart?: number
  deliveryType?: string
}

const sessionStore = (): PluginStorage => {
  try {
    return createStorage('prefetch', sessionStorage)
  } catch {
    return { get: (_key, fallback) => fallback, set() {}, remove() {} }
  }
}

const withoutHash = (url: string) => url.split('#')[0]!
const unquote = (text: string) => text.replace(/["']/g, '')

/**
 * Starts watching prefetches on the page of `win`. Reads the DOM, Resource Timing and the
 * Navigation API without patching anything, and keeps the prefetches and visited pages of
 * the tab in `sessionStorage` under `hinano:prefetch:`.
 *
 * @param win - Window of the page.
 */
export function createTracker(win: Window & typeof globalThis): Tracker {
  const doc = win.document
  const cleanups = createDisposables()
  const storage = sessionStore()
  const listeners = new Set<() => void>()
  const hints = new Map<string, Hint>()
  const timings = new Map<string, Timing[]>()
  const origins = new Set<string>()
  const touched = new WeakSet<Element>()
  const ids = new WeakMap<Element, number>()
  const links = new Map<number, Element>()
  let nextId = 0
  let visits: Visit[] = []
  let current = ''
  let conditions: RuleCondition[] = []
  let ruleErrors = new Set<string>()
  let saved = ''
  const ruleSets = new Map<string, RuleSet>()
  let listed = new Set<string>()
  let network: NetworkSource | undefined
  let overlay: Overlay | undefined
  let active = false
  let styleKey = ''
  let blindStyles = false
  let styleUrls = new Set<string>()
  let fontFamilies = new Map<string, string[]>()
  let timer: ReturnType<typeof setTimeout> | undefined

  const supportsRel = (kind: string) => {
    try {
      return doc.createElement('link').relList.supports(kind)
    } catch {
      return true
    }
  }
  const unsupported = new Set<PrefetchKind>(
    (['prefetch', 'preload', 'modulepreload', 'dns-prefetch', 'preconnect'] as const).filter(
      (kind) => !supportsRel(kind),
    ),
  )
  const Script = win.HTMLScriptElement as { supports?(type: string): boolean } | undefined
  const speculation = !!Script?.supports?.('speculationrules')
  if (!speculation) unsupported.add('speculative prefetch').add('speculative prerender')

  const absolute = (url: string | null | undefined, base = doc.baseURI) => {
    try {
      return url ? new URL(url, base) : undefined
    } catch {
      return undefined
    }
  }
  const navigationTiming = () =>
    win.performance.getEntriesByType?.('navigation')?.[0] as NavigationTiming | undefined

  const load = () => {
    const storedVisits = storage.get<unknown>('visits', [])
    visits = Array.isArray(storedVisits) ? storedVisits : []
    const stored = storage.get<unknown>('hints', [])
    if (!Array.isArray(stored)) return
    for (const hint of stored as Hint[]) {
      if (!hint?.key || !hint.kind || !/^https?:/.test(hint.url)) continue
      const known = hints.get(hint.key)
      if (known) known.used ||= hint.used
      else hints.set(hint.key, { ...hint, here: false, count: 0 })
    }
  }
  const save = () => {
    const kept = [...hints.values()].filter(
      (hint) => hint.url && !isPreload(hint.kind) && !isConnect(hint.kind),
    )
    visits = visits.slice(-MAX_HISTORY)
    const next = { hints: kept.slice(-MAX_HISTORY), visits }
    const text = JSON.stringify(next)
    if (!current || text === saved) return
    saved = text
    storage.set('hints', next.hints)
    storage.set('visits', visits)
  }

  const add = (kind: PrefetchKind, url: string, extra: Partial<Hint> = {}): Hint => {
    const key = `${kind} ${url || extra.rule}`
    const page = win.location.pathname
    let hint = hints.get(key)
    if (!hint) {
      hint = { key, kind, url, count: 0, time: Date.now(), page, here: true }
      hints.set(key, hint)
    } else if (!hint.here) Object.assign(hint, { here: true, page, failed: false })
    return Object.assign(hint, extra)
  }

  const readLink = (link: HTMLLinkElement): Hint[] => {
    const kinds = linkKinds(link.getAttribute('rel') ?? '')
    const url = kinds.length ? absolute(link.getAttribute('href')) : undefined
    if (!url || !/^https?:$/.test(url.protocol)) return []
    url.hash = ''
    return kinds.map((kind) => {
      if (isConnect(kind)) return add(kind, url.origin)
      if (kind !== 'preload') return add(kind, url.href)
      const as = link.getAttribute('as')?.toLowerCase() || undefined
      return add(kind, url.href, {
        as,
        needsCors: as === 'font' && !link.hasAttribute('crossorigin'),
      })
    })
  }

  const readRules = (script: HTMLScriptElement) => {
    const text = script.textContent ?? ''
    const key = `${doc.baseURI} ${text}`
    let set = ruleSets.get(key)
    if (!set) {
      if (ruleSets.size >= 100) ruleSets.clear()
      ruleSets.set(key, (set = parseRules(text, doc.baseURI)))
    }
    set.errors.forEach((error) => ruleErrors.add(error))
    set.rules.forEach((rule) => {
      const { eagerness } = rule
      rule.urls.forEach((url) => {
        listed.add(pageOf(url))
        add(rule.kind, withoutHash(url), { eagerness })
      })
      if (!rule.where) return
      conditions.push(rule.where)
      add(rule.kind, '', { rule: ruleLabel(rule.where), eagerness })
    })
  }

  const scan = () => {
    hints.forEach((hint) => {
      hint.count = 0
    })
    conditions = []
    ruleErrors = new Set()
    listed = new Set()
    doc.querySelectorAll<HTMLLinkElement>('link[rel]').forEach((link) =>
      readLink(link).forEach((hint) => {
        hint.count++
      }),
    )
    doc.querySelectorAll<HTMLScriptElement>('script[type="speculationrules" i]').forEach(readRules)
  }

  const readNetwork = () => {
    const entries = network?.list() ?? []
    const latest = new Map<string, number>()
    for (const entry of entries) {
      if (!isPrefetchRequest(entry.requestHeaders)) {
        const page = pageOf(entry.url)
        latest.set(page, Math.max(latest.get(page) ?? 0, entry.start))
        continue
      }
      const url = absolute(entry.url)
      if (!url) continue
      const hint = add('fetch', url.href)
      hint.time = Math.min(hint.time, entry.start)
      hint.loaded = entry.finished
      hint.size = entry.size
      hint.duration = entry.end === undefined ? undefined : entry.end - entry.start
      hint.status = entry.status || undefined
      hint.failed = !!entry.failed || (entry.status ?? 0) >= 400
    }
    hints.forEach((hint) => {
      if (hint.kind !== 'fetch' || hint.used) return
      hint.used = (latest.get(pageOf(hint.url)) ?? 0) > hint.time
    })
  }

  const readStyles = () => {
    const key = `${doc.styleSheets.length} ${doc.readyState}`
    if (key === styleKey) return
    styleKey = key
    styleUrls = new Set()
    fontFamilies = new Map()
    blindStyles = false
    const readSheet = (sheet: CSSStyleSheet) => {
      try {
        walk(sheet.cssRules, sheet.href ?? doc.baseURI)
      } catch {
        blindStyles = true
      }
    }
    const walk = (rules: CSSRuleList, base: string) => {
      for (const rule of Array.from(rules)) {
        const { cssRules, styleSheet, style } = rule as Partial<CSSStyleRule & CSSImportRule>
        const isFont = rule.cssText.startsWith('@font-face')
        if (styleSheet) readSheet(styleSheet)
        else if (cssRules?.length) walk(cssRules, base)
        for (const match of styleSheet ? [] : rule.cssText.matchAll(/url\(\s*["']?([^"')]+)/g)) {
          const url = absolute(match[1], base)?.href
          if (!url) continue
          if (!isFont) styleUrls.add(url)
          else {
            const family = unquote(style?.getPropertyValue('font-family') ?? '')
            fontFamilies.set(url, [...(fontFamilies.get(url) ?? []), family])
          }
        }
      }
    }
    Array.from(doc.styleSheets).forEach(readSheet)
  }

  const usedUrls = (): Set<string> => {
    const urls = new Set<string>()
    const waiting = [...hints.values()].filter(
      (hint) => !hint.used && (isPreload(hint.kind) || hint.kind === 'prefetch'),
    )
    if (!waiting.length) return urls
    doc.querySelectorAll(USERS).forEach((element) => {
      const { currentSrc, src, href, poster } = element as HTMLElement &
        Partial<HTMLVideoElement & HTMLLinkElement>
      for (const url of [currentSrc, src, href, poster]) {
        if (url) urls.add(withoutHash(url))
      }
    })
    if (active && waiting.some((hint) => hint.as === 'font' || hint.as === 'image')) {
      readStyles()
      styleUrls.forEach((url) => urls.add(withoutHash(url)))
      const loaded = new Set<string>()
      doc.fonts?.forEach((face) => {
        if (face.status === 'loaded') loaded.add(unquote(face.family))
      })
      fontFamilies.forEach((families, url) => {
        if (families.some((family) => loaded.has(family))) urls.add(withoutHash(url))
      })
    }
    return urls
  }

  const situation = (): Situation => {
    const end = navigationTiming()?.loadEventEnd
    return {
      now: Date.now(),
      loadedAt: end ? win.performance.timeOrigin + end : 0,
      unsupported,
      blindStyles,
    }
  }

  const assess = () => {
    scan()
    readNetwork()
    const evidence: Evidence = { timings, visits, origins, urls: usedUrls() }
    hints.forEach((hint) => applyEvidence(hint, evidence))
    save()
  }

  const readLinks = (): Array<LinkRow & { element: Element }> => {
    const pages = prefetchedPages([...hints.values()], unsupported)
    const found: Array<LinkRow & { element: Element }> = []
    links.clear()
    doc.querySelectorAll('a[href],area[href]').forEach((element) => {
      const href = element.getAttribute('href')!
      const url = absolute(href)
      if (url?.origin !== win.location.origin) return
      if (href.startsWith('#') || element.hasAttribute('download')) return
      let id = ids.get(element)
      if (!id) ids.set(element, (id = ++nextId))
      links.set(id, element)
      const page = pageOf(url.href)
      const label =
        element.getAttribute('aria-label') ||
        (element.textContent ?? '').replace(/\s+/g, ' ').trim() ||
        element.querySelector('img[alt]')?.getAttribute('alt') ||
        ''
      const candidate =
        speculation &&
        (listed.has(page) || conditions.some((where) => matchesRule(where, element, url.href)))
      found.push({
        id,
        element,
        label: label.slice(0, 120),
        url: url.pathname + url.search,
        status: linkStatus(page, pages, { candidate, touched: touched.has(element) }),
      })
    })
    return found
  }

  const notesOf = (summary: Summary): string[] => {
    const notes: string[] = []
    const navigation = navigationTiming()
    if (navigation?.activationStart) notes.push('This page was prerendered.')
    else if (navigation?.deliveryType === 'navigational-prefetch')
      notes.push('This page was loaded from a prefetch.')
    const { connection } = win.navigator as { connection?: { saveData?: boolean } }
    if (connection?.saveData) notes.push('Data Saver is on, so the browser may ignore prefetches.')
    if (unsupported.has('prefetch'))
      notes.push('This browser does not support rel=prefetch and ignores those links.')
    if ([...hints.values()].some((hint) => isSpeculation(hint.kind)))
      notes.push(
        speculation
          ? 'The browser does not tell the page which speculation rules it acted on.'
          : 'This browser does not support speculation rules.',
      )
    if (summary.hidden)
      notes.push(
        `${summary.hidden} cross-origin ${summary.hidden === 1 ? 'size is' : 'sizes are'} not counted: the server sends no Timing-Allow-Origin.`,
      )
    return notes
  }

  const textOf = (hint: Hint) => {
    if (!hint.url) return hint.rule ?? ''
    const url = new URL(hint.url)
    if (isConnect(hint.kind) || url.origin !== win.location.origin) return hint.url
    return url.pathname + url.search
  }

  const snapshot = (): Snapshot => {
    assess()
    const now = situation()
    const all = [...hints.values()]
    const summary = summarize(all, now)
    const found = readLinks()
    overlay?.set(found)
    return {
      hints: all.map((hint) => ({
        key: hint.key,
        kind: hint.kind,
        text: textOf(hint),
        as: hint.as,
        eagerness: hint.eagerness,
        state: stateOf(hint, now),
        size: hint.size,
        hidden: hint.hidden,
        cached: hint.cached,
        duration: hint.duration,
        from: hint.here ? undefined : hint.page,
        warnings: warningsOf(hint, now),
      })),
      links: found.map(({ id, label, url, status }) => ({ id, label, url, status })),
      summary,
      errors: [...ruleErrors],
      notes: notesOf(summary),
    }
  }

  const update = () => {
    clearTimeout(timer)
    timer = undefined
    if (active) listeners.forEach((listener) => listener())
    else if (overlay) snapshot()
    else assess()
  }
  const schedule = () => {
    timer ??= setTimeout(update, UPDATE_MS)
  }
  const scheduleLinks = () => {
    if (active || overlay) schedule()
  }

  const visit = () => {
    const url = withoutHash(win.location.href)
    if (!current || url === current) return
    current = url
    visits.push({ url, time: Date.now() })
    schedule()
  }

  const begin = () => {
    load()
    current = withoutHash(win.location.href)
    visits.push({ url: current, time: win.performance.timeOrigin || Date.now() })
    assess()
  }
  if ((doc as { prerendering?: boolean }).prerendering)
    cleanups.listen(doc, 'prerenderingchange', begin, { once: true })
  else begin()

  const addTiming = (entry: PerformanceResourceTiming & { responseStatus?: number }) => {
    const url = withoutHash(entry.name)
    const items = timings.get(url) ?? []
    if (items.length >= MAX_TIMINGS || timings.size >= MAX_URLS) return
    timings.set(url, items)
    items.push({
      initiator: entry.initiatorType,
      transfer: entry.transferSize ?? 0,
      decoded: entry.decodedBodySize ?? 0,
      duration: entry.duration,
      status: entry.responseStatus ?? 0,
    })
    const origin = absolute(url)?.origin
    if (origin) origins.add(origin)
  }
  if (typeof win.PerformanceObserver === 'function') {
    const observer = new win.PerformanceObserver((list) => {
      list.getEntries().forEach((entry) => addTiming(entry as PerformanceResourceTiming))
      schedule()
    })
    cleanups.add(() => observer.disconnect())
    try {
      observer.observe({ type: 'resource', buffered: true })
    } catch {}
  }

  const readNode = (node: Node) => {
    const { localName, type } = node as HTMLScriptElement
    if (localName === 'link') readLink(node as Element as HTMLLinkElement)
    else if (localName === 'script' && type === 'speculationrules')
      readRules(node as HTMLScriptElement)
    else return
    schedule()
  }
  const mutations = new win.MutationObserver((records) => {
    for (const record of records) {
      record.addedNodes.forEach(readNode)
      if (record.type === 'attributes') readNode(record.target)
    }
    scheduleLinks()
  })
  mutations.observe(doc, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['href', 'rel'],
  })
  cleanups.add(() => mutations.disconnect())

  const onPoint = (event: Event) => {
    const link = (event.target as Element | null)?.closest?.('a[href],area[href]')
    if (!link || touched.has(link)) return
    touched.add(link)
    scheduleLinks()
  }
  const onResult = (event: Event) => {
    const link = event.target as HTMLLinkElement | null
    if (link?.localName !== 'link') return
    readLink(link).forEach((hint) => {
      if (event.type === 'error') hint.failed = true
      else hint.loaded = true
    })
    schedule()
  }
  for (const type of ['pointerover', 'touchstart'])
    cleanups.listen(doc, type, onPoint, { passive: true, capture: true })
  for (const type of ['load', 'error']) cleanups.listen(doc, type, onResult, true)

  const { navigation } = win as unknown as { navigation?: EventTarget }
  if (navigation) cleanups.listen(navigation, 'currententrychange', visit)
  else cleanups.interval(visit, POLL_MS)
  cleanups.listen(win, 'pagehide', () => {
    if (current) assess()
  })
  cleanups.listen(win, 'pageshow', (event) => {
    if (!event.persisted) return
    load()
    visits.push({ url: withoutHash(win.location.href), time: Date.now() })
    schedule()
  })

  return {
    snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    setActive(on) {
      active = on
      if (on) schedule()
    },
    overlay: () => !!overlay,
    setOverlay(on) {
      if (on === !!overlay) return
      overlay?.dispose()
      overlay = on ? createOverlay(win) : undefined
      if (on) schedule()
    },
    linkOf: (id) => links.get(id),
    forget() {
      hints.forEach((hint, key) => {
        if (!hint.here) hints.delete(key)
        else hint.used = false
      })
      visits = []
      update()
    },
    connect(source) {
      network = source
      cleanups.add(source.subscribe(schedule))
      schedule()
    },
    dispose() {
      listeners.clear()
      overlay?.dispose()
      cleanups.dispose()
      clearTimeout(timer)
    },
  }
}
