import { matches } from './media'
import type { Row } from './rows'

/** Rows to add to the groups of the same title. */
export type ExtraRows = Record<string, Row[]>

interface Brand {
  brand: string
  version: string
}

interface Agent {
  getHighEntropyValues(hints: string[]): Promise<{
    fullVersionList?: Brand[]
    platform?: string
    platformVersion?: string
    model?: string
  }>
}

// Chromium reports Windows 11 as version 13 and later, and Windows 10 as 1 to 10.
function osName(platform = '', version = ''): string {
  if (platform !== 'Windows' || !version) return `${platform} ${version}`
  return `Windows ${parseInt(version, 10) >= 13 ? 11 : 10}`
}

async function browserRows(nav: Navigator): Promise<Row[]> {
  const agent = (nav as { userAgentData?: Agent }).userAgentData
  if (!agent) return []
  try {
    const hints = ['fullVersionList', 'platformVersion', 'model']
    const { fullVersionList, platform, platformVersion, model } =
      await agent.getHighEntropyValues(hints)
    const brands = fullVersionList?.filter(({ brand }) => !/not.?a.?brand/i.test(brand)) ?? []
    const { brand, version } = brands.find((item) => item.brand !== 'Chromium') ?? brands[0] ?? {}
    return [
      ['Browser version', brand ? `${brand} ${version}` : ''],
      ['Operating system', osName(platform, platformVersion).trim()],
      ['Device model', model ?? ''],
    ]
  } catch {
    return []
  }
}

function safeArea(container: HTMLElement): string {
  const probe = container.appendChild(document.createElement('div'))
  const sides = ['top', 'right', 'bottom', 'left']
  probe.style.cssText = `position:absolute;visibility:hidden;padding:${sides
    .map((side) => `env(safe-area-inset-${side},0px)`)
    .join(' ')}`
  const style = getComputedStyle(probe)
  const insets = sides.map((side) => style.getPropertyValue(`padding-${side}`))
  probe.remove()
  return insets.join(' ')
}

// Reading it throws in a sandboxed frame.
function serviceWorker(nav: Navigator): ServiceWorker | null | undefined {
  try {
    return nav.serviceWorker?.controller
  } catch {
    return undefined
  }
}

/**
 * Reads details `Page.getInfo` has no fields for: the HTTP status and protocol of the page, its
 * rendering mode, viewport meta tag and service worker, safe area insets, color gamut, pointer
 * type, and, in Chromium, the full browser version, operating system and device model, which
 * the user agent string no longer tells.
 *
 * @param win - The window to describe.
 * @param container - Where to place a hidden element for a moment, to measure the insets.
 * @returns Rows by group title. Those that are unknown are left out.
 */
export async function extraRows(win: Window, container: HTMLElement): Promise<ExtraRows> {
  const { document: doc, navigator: nav } = win
  const [entry] = win.performance.getEntriesByType('navigation') as Array<
    PerformanceNavigationTiming & { responseStatus?: number }
  >
  const viewport = doc.querySelector<HTMLMetaElement>('meta[name=viewport]')
  const worker = serviceWorker(nav)
  const gamut = ['rec2020', 'p3', 'srgb'].find((name) => matches(win, `(color-gamut: ${name})`))
  const groups: ExtraRows = {
    Page: [
      ['HTTP status', entry?.responseStatus ? String(entry.responseStatus) : ''],
      ['Rendering mode', doc.compatMode === 'BackCompat' ? 'Quirks' : 'Standards'],
      ['Viewport meta tag', viewport?.content || '(none)'],
      ['Service worker', worker?.scriptURL ?? ''],
    ],
    Browser: await browserRows(nav),
    Display: [
      ['Safe area insets', safeArea(container)],
      ['Color gamut', gamut ?? ''],
      ['High dynamic range', matches(win, '(dynamic-range: high)') ? 'Yes' : 'No'],
      ['Primary pointer', matches(win, '(pointer: coarse)') ? 'Touch' : 'Mouse'],
    ],
    Performance: [['Protocol', entry?.nextHopProtocol ?? '']],
  }
  for (const [title, rows] of Object.entries(groups)) {
    groups[title] = rows.filter((row) => row[1])
  }
  return groups
}
