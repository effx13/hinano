import { defineDomain } from '@noah/agent'
import type { PageInfo, TimingPhase } from '@noah/protocol'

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

function matches(win: Window, query: string): boolean {
  try {
    return !!win.matchMedia?.(query).matches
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

/** Navigation timing phases that have happened, in page order. */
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

/** Collects page, browser and device details. */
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

/** Page-side `Page.getInfo` and `Page.reload`. */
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
