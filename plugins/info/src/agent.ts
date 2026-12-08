import { defineDomain } from '@hinano/agent'
import type { PageInfo, TimingPhase } from '@hinano/protocol'

interface NavigatorExtras {
  deviceMemory?: number
  standalone?: boolean
  userAgentData?: { platform?: string }
  connection?: {
    effectiveType?: string
    type?: string
    downlink?: number
    rtt?: number
    saveData?: boolean
  }
}

interface PerformanceMemory {
  usedJSHeapSize: number
  totalJSHeapSize: number
  jsHeapSizeLimit: number
}

interface MediaHost {
  __HINANO_MEDIA__?: { matchMedia?: Window['matchMedia'] }
}

function matches(win: Window, query: string): boolean {
  try {
    // The Rendering plugin keeps the page's own matchMedia here while it emulates media features.
    const real = (win as MediaHost).__HINANO_MEDIA__?.matchMedia ?? win.matchMedia
    return !!real?.call(win, query).matches
  } catch {
    return false
  }
}

function timezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? ''
  } catch {
    return ''
  }
}

function round(value: number): number {
  return Math.round(value * 10) / 10
}

/**
 * Turns a navigation timing entry into the phases drawn in the Info panel waterfall: Redirect,
 * DNS, Connect, TLS, Request, Response, DOM interactive, DOMContentLoaded, DOM complete and
 * Load event.
 *
 * Phases that did not happen (no redirect, a reused connection, plain HTTP) or have not
 * finished yet are left out. Times are milliseconds since navigation start, rounded to 0.1 ms.
 *
 * @param entry - Usually `performance.getEntriesByType('navigation')[0]`.
 * @returns The phases that have both a start and an end, in page order.
 *
 * @example
 * const [entry] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[]
 * if (entry) console.table(navigationPhases(entry))
 */
export function navigationPhases(entry: PerformanceNavigationTiming): TimingPhase[] {
  const phases: Array<[string, number, number]> = [
    ['Redirect', entry.redirectStart, entry.redirectEnd],
    ['DNS', entry.domainLookupStart, entry.domainLookupEnd],
    ['Connect', entry.connectStart, entry.connectEnd],
    ['TLS', entry.secureConnectionStart, entry.connectEnd],
    ['Request', entry.requestStart, entry.responseStart],
    ['Response', entry.responseStart, entry.responseEnd],
    ['DOM interactive', entry.responseEnd, entry.domInteractive],
    ['DOMContentLoaded', entry.domContentLoadedEventStart, entry.domContentLoadedEventEnd],
    ['DOM complete', entry.domInteractive, entry.domComplete],
    ['Load event', entry.loadEventStart, entry.loadEventEnd],
  ]

  return phases
    .filter(([, start, end]) => start > 0 && end > 0 && end >= start)
    .map(([name, start, end]) => ({ name, start: round(start), end: round(end) }))
}

function navigationInfo(win: Window): PageInfo['navigation'] {
  const entry = win.performance?.getEntriesByType?.('navigation')[0] as
    | PerformanceNavigationTiming
    | undefined
  if (!entry) return undefined

  return {
    type: entry.type,
    duration: round(entry.loadEventEnd || entry.duration),
    transferSize: entry.transferSize || undefined,
    phases: navigationPhases(entry),
  }
}

/**
 * Reads a snapshot of page, browser and device details: URL, title, user agent, languages,
 * platform, screen and viewport sizes, device pixel ratio, timezone, color scheme and reduced
 * motion preferences, touch support, memory, network connection, navigation timing, and
 * whether the page runs as an installed web app.
 *
 * This is what `Page.getInfo` returns and what the Info panel shows. It runs synchronously in
 * the page and has no side effects.
 *
 * @remarks
 * Several fields depend on non-standard APIs and are `undefined` where the browser lacks them:
 * `memory` (`performance.memory`, Chromium only), `connection` and `deviceMemory` (not in
 * Safari or Firefox). On iOS Safari `standalone` is read from `navigator.standalone`, elsewhere
 * from the `display-mode: standalone` media query.
 *
 * @param win - The window to describe, normally `window`.
 * @returns A plain, JSON-serializable object.
 */
export function collectPageInfo(win: Window): PageInfo {
  const nav = win.navigator as Navigator & NavigatorExtras
  const doc = win.document
  const memory = (win.performance as Performance & { memory?: PerformanceMemory }).memory
  const connection = nav.connection
  const visual = win.visualViewport

  return {
    url: win.location.href,
    title: doc.title,
    referrer: doc.referrer,
    readyState: doc.readyState,
    charset: doc.characterSet,
    userAgent: nav.userAgent,
    language: nav.language,
    languages: Array.from(nav.languages ?? []),
    platform: nav.userAgentData?.platform || nav.platform,
    vendor: nav.vendor ?? '',
    online: nav.onLine,
    cookieEnabled: nav.cookieEnabled,
    secureContext: !!win.isSecureContext,
    hardwareConcurrency: nav.hardwareConcurrency || undefined,
    deviceMemory: nav.deviceMemory,
    devicePixelRatio: win.devicePixelRatio,
    viewport: { width: win.innerWidth, height: win.innerHeight },
    visualViewport: visual
      ? { width: Math.round(visual.width), height: Math.round(visual.height), scale: visual.scale }
      : undefined,
    screen: {
      width: win.screen.width,
      height: win.screen.height,
      availWidth: win.screen.availWidth,
      availHeight: win.screen.availHeight,
      orientation: win.screen.orientation?.type,
    },
    timezone: timezone(),
    colorScheme: matches(win, '(prefers-color-scheme: dark)') ? 'dark' : 'light',
    reducedMotion: matches(win, '(prefers-reduced-motion: reduce)'),
    touchPoints: nav.maxTouchPoints ?? 0,
    memory: memory
      ? {
          usedJSHeapSize: memory.usedJSHeapSize,
          totalJSHeapSize: memory.totalJSHeapSize,
          jsHeapSizeLimit: memory.jsHeapSizeLimit,
        }
      : undefined,
    connection: connection
      ? {
          effectiveType: connection.effectiveType,
          type: connection.type,
          downlink: connection.downlink,
          rtt: connection.rtt,
          saveData: connection.saveData,
        }
      : undefined,
    navigation: navigationInfo(win),
    standalone: nav.standalone === true || matches(win, '(display-mode: standalone)'),
  }
}

/**
 * Page-side handlers for `Page.getInfo` (returns {@link collectPageInfo} for the page) and
 * `Page.reload` (reloads the page after a short delay so the response can be sent first).
 *
 * {@link infoPlugin} already includes it as its `agent`. Use it directly only when assembling a
 * custom agent with `createAgent`. It only adds these two handlers and emits no events, so it
 * can sit next to other domains that handle `Page` methods, such as `sourcesDomain` from
 * `@hinano/plugin-sources`.
 */
export const infoDomain = defineDomain(({ target }) => ({
  names: [],
  handlers: {
    'Page.getInfo': () => ({ info: collectPageInfo(target as unknown as Window) }),
    'Page.reload': () => {
      setTimeout(() => target.location.reload(), 50)
      return {}
    },
  },
}))
