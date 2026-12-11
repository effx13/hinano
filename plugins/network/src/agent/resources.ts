import type { NetworkTiming, ResourceType } from '@hinano/protocol'
import { bodyLimit, bytesBody, readStream } from './body'
import type { Recorder, RequestRecord } from './recorder'

type Win = typeof globalThis

const EXTENSION_TYPES: Array<[RegExp, ResourceType, string]> = [
  [/\.m?js$/, 'Script', 'application/javascript'],
  [/\.css$/, 'Stylesheet', 'text/css'],
  [/\.(png|apng)$/, 'Image', 'image/png'],
  [/\.jpe?g$/, 'Image', 'image/jpeg'],
  [/\.gif$/, 'Image', 'image/gif'],
  [/\.webp$/, 'Image', 'image/webp'],
  [/\.avif$/, 'Image', 'image/avif'],
  [/\.svg$/, 'Image', 'image/svg+xml'],
  [/\.ico$/, 'Image', 'image/x-icon'],
  [/\.woff2$/, 'Font', 'font/woff2'],
  [/\.woff$/, 'Font', 'font/woff'],
  [/\.(ttf|otf)$/, 'Font', 'font/ttf'],
  [/\.(mp4|webm|mov)$/, 'Media', 'video/mp4'],
  [/\.(mp3|ogg|wav|m4a)$/, 'Media', 'audio/mpeg'],
  [/\.json$/, 'Fetch', 'application/json'],
  [/\.html?$/, 'Document', 'text/html'],
]

const INITIATOR_TYPES: Record<string, ResourceType> = {
  script: 'Script',
  img: 'Image',
  image: 'Image',
  imageset: 'Image',
  video: 'Media',
  audio: 'Media',
  track: 'Media',
  iframe: 'Document',
  frame: 'Document',
  navigation: 'Document',
  fetch: 'Fetch',
  xmlhttprequest: 'XHR',
  beacon: 'Beacon',
}

const CAPTURED_TYPES = new Set<ResourceType>(['Fetch', 'XHR', 'Beacon', 'EventSource'])

export function classify(url: string, initiatorType: string): { type: ResourceType; mime: string } {
  let path = url
  try {
    path = new URL(url).pathname.toLowerCase()
  } catch {}
  const match = EXTENSION_TYPES.find(([pattern]) => pattern.test(path))
  let type = INITIATOR_TYPES[initiatorType]

  if (!type && (initiatorType === 'link' || initiatorType === 'css' || initiatorType === 'other')) {
    type = match?.[1] === 'Font' || match?.[1] === 'Image' ? match[1] : undefined
    if (!type && initiatorType === 'link') type = match?.[1] ?? 'Stylesheet'
  }
  type ??= match?.[1] ?? 'Other'

  const mime = match && match[1] === type ? match[2] : type === 'Document' ? 'text/html' : ''
  return { type, mime }
}

function span(from: number, to: number): number | undefined {
  return from > 0 && to >= from ? to - from : undefined
}

function keyOf(entry: PerformanceEntry): string {
  return `${entry.startTime}|${entry.name}`
}

export function entryTiming(entry: PerformanceResourceTiming): NetworkTiming | undefined {
  if (!entry.requestStart) return undefined
  return {
    queueing: span(entry.startTime, entry.domainLookupStart || entry.requestStart),
    dns: span(entry.domainLookupStart, entry.domainLookupEnd) || undefined,
    connect: span(entry.connectStart, entry.connectEnd) || undefined,
    ssl: entry.secureConnectionStart
      ? span(entry.secureConnectionStart, entry.connectEnd)
      : undefined,
    waiting: span(entry.requestStart, entry.responseStart),
    download: span(entry.responseStart, entry.responseEnd),
  }
}

export interface ResourceOptions {
  // Original fetch, so loading a body on demand is not captured as a new request.
  fetch?: typeof fetch
  // URLs starting with any of these, such as hinano's own UI and plugin files, are skipped.
  ignorePrefixes?: string[]
  installedAt: number
}

export function observeResources(
  target: Win,
  recorder: Recorder,
  options: ResourceOptions,
): (() => void) | undefined {
  const performance = target.performance
  if (!performance?.getEntriesByType) return undefined
  const origin = performance.timeOrigin
  const initial = new Set<string>()

  const loader = (url: string, mime: string) => async () => {
    if (!options.fetch) return undefined
    const response = await options.fetch.call(target, url, { cache: 'force-cache' })
    if (!response.body) return undefined
    const { bytes, truncated } = await readStream(response.body, bodyLimit(mime))
    return bytesBody(bytes, mime, truncated)
  }

  // EventSource connections show up as `other` resources; they are already recorded.
  const isCaptured = (url: string) => {
    for (const record of recorder.records.values()) {
      if (record.request.url === url && CAPTURED_TYPES.has(record.type)) return true
    }
    return false
  }

  const enrich = (entry: PerformanceResourceTiming) => {
    let match: RequestRecord | undefined
    for (const record of recorder.records.values()) {
      if (record.request.url !== entry.name || record.finished?.timing) continue
      if (!CAPTURED_TYPES.has(record.type)) continue
      if (
        !match ||
        Math.abs(record.start - origin - entry.startTime) <
          Math.abs(match.start - origin - entry.startTime)
      ) {
        match = record
      }
    }
    if (!match?.finished) return
    const timing = entryTiming(entry)
    recorder.finish(match, {
      timestamp: match.finished.timestamp,
      encodedDataLength:
        entry.transferSize || (entry.decodedBodySize ? 0 : match.finished.encodedDataLength),
      timing,
    })
  }

  const add = (entry: PerformanceResourceTiming, initiatorType: string) => {
    const url = entry.name
    if (options.ignorePrefixes?.some((prefix) => url.startsWith(prefix))) return
    if (!/^https?:/.test(url)) return

    const { type, mime } = classify(url, initiatorType)
    const status = (entry as { responseStatus?: number }).responseStatus || 0
    const contentType = (entry as { contentType?: string }).contentType || mime

    const record = recorder.begin({
      type,
      request: { url, method: 'GET', headers: {} },
      initiator: {
        type: 'parser',
        url: initiatorType === 'navigation' ? undefined : target.location?.href,
      },
      start: origin + entry.startTime,
    })
    recorder.respond(
      record,
      {
        url,
        status,
        statusText: '',
        headers: {},
        mimeType: contentType,
        encodedDataLength: entry.transferSize,
      },
      origin + (entry.responseStart || entry.startTime),
    )
    recorder.finish(record, {
      timestamp: origin + (entry.responseEnd || entry.startTime),
      encodedDataLength: entry.transferSize || 0,
      decodedBodySize: entry.decodedBodySize || undefined,
      timing: entryTiming(entry),
    })

    record.load = loader(url, contentType)
    record.replay = () => void target.fetch?.(url).catch(() => undefined)
  }

  const handle = (entry: PerformanceEntry) => {
    const resource = entry as PerformanceResourceTiming
    const initiatorType = resource.initiatorType || 'other'
    const known = INITIATOR_TYPES[initiatorType]
    const late = entry.startTime + origin >= options.installedAt
    try {
      if (late && (known ? CAPTURED_TYPES.has(known) : isCaptured(entry.name))) enrich(resource)
      else add(resource, initiatorType)
    } catch {}
  }

  performance.getEntriesByType('navigation').forEach(handle)
  performance.getEntriesByType('resource').forEach((entry) => {
    initial.add(keyOf(entry))
    handle(entry)
  })

  if (typeof target.PerformanceObserver !== 'function') return undefined
  const observer = new target.PerformanceObserver((list) =>
    list.getEntries().forEach((entry) => {
      if (initial.has(keyOf(entry))) initial.delete(keyOf(entry))
      else handle(entry)
    }),
  )
  try {
    observer.observe({ type: 'resource', buffered: true })
  } catch {
    try {
      observer.observe({ entryTypes: ['resource'] })
    } catch {}
  }
  return () => observer.disconnect()
}
