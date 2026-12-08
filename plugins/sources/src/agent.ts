import { defineDomain } from '@hinano/agent'
import type { FrameResource, ResourceType } from '@hinano/protocol'

/**
 * Largest content `Page.getResourceContent` returns, in characters (one million). Longer files
 * are cut at this length and the result has `truncated: true`.
 */
export const MAX_CONTENT = 1_000_000

const MAX_RESOURCES = 2000

const pageFetch: typeof fetch | undefined =
  typeof fetch === 'function' ? fetch.bind(globalThis) : undefined

const EXTENSIONS: Array<[RegExp, ResourceType, string]> = [
  [/\.(m?js|cjs|jsx|ts|tsx)$/, 'Script', 'text/javascript'],
  [/\.css$/, 'Stylesheet', 'text/css'],
  [/\.(png|jpe?g|gif|webp|avif|svg|ico|bmp)$/, 'Image', 'image'],
  [/\.(woff2?|ttf|otf|eot)$/, 'Font', 'font'],
  [/\.(mp4|webm|mp3|ogg|wav|m4a)$/, 'Media', 'media'],
  [/\.(json|map)$/, 'Fetch', 'application/json'],
  [/\.html?$/, 'Document', 'text/html'],
]

const INITIATORS: Record<string, ResourceType> = {
  script: 'Script',
  img: 'Image',
  image: 'Image',
  fetch: 'Fetch',
  xmlhttprequest: 'XHR',
  beacon: 'Beacon',
  video: 'Media',
  audio: 'Media',
  iframe: 'Document',
}

function guess(url: string, initiator?: string): { type: ResourceType; mimeType: string } {
  let path = url
  try {
    path = new URL(url).pathname.toLowerCase()
  } catch {}
  const match = EXTENSIONS.find(([pattern]) => pattern.test(path))
  if (match) return { type: match[1], mimeType: match[2] }
  return { type: (initiator && INITIATORS[initiator]) || 'Other', mimeType: '' }
}

function truncate(content: string) {
  return content.length > MAX_CONTENT
    ? { content: content.slice(0, MAX_CONTENT), base64Encoded: false, truncated: true }
    : { content, base64Encoded: false }
}

async function fetchText(url: string): Promise<string> {
  if (!pageFetch) throw new Error('This browser cannot fetch resources')
  let response: Response
  try {
    response = await pageFetch(url, { credentials: 'same-origin' })
  } catch {
    throw new Error(
      'Could not read this file. It is probably on another origin that does not allow reading it (CORS).',
    )
  }
  if (!response.ok) throw new Error(`Could not read this file: HTTP ${response.status}`)
  return response.text()
}

/**
 * Page-side handlers for `Page.getResourceTree` and `Page.getResourceContent`, behind the
 * Sources panel.
 *
 * The resource tree lists the document, external and inline scripts, stylesheet links and
 * inline styles, and every `http(s)` resource in Resource Timing, de-duplicated by URL and
 * capped at 2000 files. Resource types are guessed from the file extension or initiator.
 *
 * Content is read with the page's own `fetch` (same-origin credentials), so it may come from the
 * HTTP cache or be a newer version than the one the page ran. Inline blocks are read from the
 * DOM, and the document falls back to the current `outerHTML` when it cannot be fetched.
 *
 * {@link sourcesPlugin} already includes it as its `agent`. Use it directly only when
 * assembling a custom agent with `createAgent`.
 *
 * @remarks
 * Cross-origin files fail with a CORS error message unless the server allows reading them.
 * Resource Timing buffers only a limited number of entries (250 by default), so on busy pages
 * early resources may be missing.
 *
 * @see {@link MAX_CONTENT}
 */
export const sourcesDomain = defineDomain(({ target }) => {
  const doc = () => target.document

  const inlineScripts = () => Array.from(doc().scripts).filter((script) => !script.src)

  const inlineStyles = () => Array.from(doc().querySelectorAll('style'))

  const collect = (): FrameResource[] => {
    const byUrl = new Map<string, FrameResource>()
    const resources: FrameResource[] = []
    const add = (resource: FrameResource) => {
      if (!resource.inline) {
        if (byUrl.has(resource.url) || byUrl.size >= MAX_RESOURCES) return
        byUrl.set(resource.url, resource)
      }
      resources.push(resource)
    }

    add({ id: 'document', url: target.location.href, type: 'Document', mimeType: 'text/html' })

    for (const script of Array.from(doc().scripts)) {
      if (script.src) {
        add({
          id: `url:${script.src}`,
          url: script.src,
          type: 'Script',
          mimeType: 'text/javascript',
        })
      }
    }
    inlineScripts().forEach((script, index) =>
      add({
        id: `inline-script:${index}`,
        url: target.location.href,
        type: 'Script',
        mimeType:
          script.type && !/javascript|module/.test(script.type) ? script.type : 'text/javascript',
        inline: true,
        contentSize: script.text.length,
      }),
    )

    for (const link of Array.from(
      doc().querySelectorAll<HTMLLinkElement>('link[rel~="stylesheet"][href]'),
    )) {
      add({ id: `url:${link.href}`, url: link.href, type: 'Stylesheet', mimeType: 'text/css' })
    }
    inlineStyles().forEach((style, index) =>
      add({
        id: `inline-style:${index}`,
        url: target.location.href,
        type: 'Stylesheet',
        mimeType: 'text/css',
        inline: true,
        contentSize: (style.textContent ?? '').length,
      }),
    )

    const entries = (target.performance?.getEntriesByType?.('resource') ??
      []) as PerformanceResourceTiming[]
    for (const entry of entries) {
      const existing = byUrl.get(entry.name)
      if (existing) {
        existing.contentSize ??= entry.decodedBodySize || undefined
        continue
      }
      if (!/^https?:/.test(entry.name)) continue
      const { type, mimeType } = guess(entry.name, entry.initiatorType)
      add({
        id: `url:${entry.name}`,
        url: entry.name,
        type,
        mimeType,
        contentSize: entry.decodedBodySize || undefined,
      })
    }

    return resources
  }

  const content = async (id: string) => {
    if (id === 'document') {
      try {
        return await fetchText(target.location.href)
      } catch {
        return `<!doctype html>\n${doc().documentElement.outerHTML}`
      }
    }

    const inline = /^inline-(script|style):(\d+)$/.exec(id)
    if (inline) {
      const list = inline[1] === 'script' ? inlineScripts() : inlineStyles()
      const element = list[Number(inline[2])]
      if (!element) throw new Error('This inline element is no longer in the page')
      return element.textContent ?? ''
    }

    if (id.startsWith('url:')) return fetchText(id.slice(4))
    throw new Error(`Unknown resource ${id}`)
  }

  return {
    names: ['Page'],
    handlers: {
      'Page.getResourceTree': () => ({
        frameTree: { url: target.location.href, resources: collect() },
      }),
      'Page.getResourceContent': async ({ id }) => truncate(await content(id)),
    },
  }
})
