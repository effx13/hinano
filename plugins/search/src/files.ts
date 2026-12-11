import type { PluginContext } from '@hinano/plugin-kit'
import { documentText } from './html'
import type { Reader } from './reader'

export type Kind = 'html' | 'script' | 'style' | 'response' | 'request'

export interface SearchFile {
  kind: Kind
  name: string
  /** Where the file is from, shown next to the name. */
  path: string
  url: string
  /** Id in the Sources panel. */
  sourceId?: string
  /** Id in the Network panel. */
  requestId?: string
  /** Whether the Network panel still lists the request. */
  isListed?: () => boolean
  read(): Promise<string>
  elementAt?: (offset: number) => Element | undefined
}

interface Resource {
  id: string
  url: string
  type: string
  inline?: boolean
}

interface CapturedRequest {
  id: string
  type: string
  method: string
  url: string
  mimeType?: string
  finished: boolean
  failed?: string
  initiator: { type: string }
  status?: number
  statusText?: string
  requestHeaders?: Record<string, string>
  responseHeaders?: Record<string, string>
  postData?: string
}

interface NetworkLog {
  list(): readonly CapturedRequest[]
  getResponseBody(id: string): Promise<{ body: string; base64Encoded: boolean }>
}

const TEXT = /^$|^text\/|json|javascript|ecmascript|xml|graphql|urlencoded/i

function splitUrl(url: string): { name: string; path: string } {
  try {
    const { origin, pathname, search, host } = new URL(url)
    const slash = pathname.lastIndexOf('/') + 1
    return {
      name: (pathname.slice(slash) || pathname) + search,
      path: (origin === location.origin ? '' : host) + pathname.slice(0, slash),
    }
  } catch {
    return { name: url.slice(0, 80), path: '' }
  }
}

/** Base URL of hinano's own script, from a script tag named `hinano.js`. */
export function ownFiles(doc: Document): (url: string) => boolean {
  const bases = Array.from(doc.scripts).flatMap((script) =>
    /\/hinano(?:-ui)?\.js(?:\?|$)/.test(script.src) ? script.src.replace(/[^/]*$/, '') : [],
  )
  return (url) =>
    bases.some(
      (base) =>
        url.startsWith(base) && /^(?:hinano(?:-ui)?\.js|plugins\/)/.test(url.slice(base.length)),
    )
}

function domResources(doc: Document): Resource[] {
  return [
    ...Array.from(doc.scripts, (script) => ({
      id: `url:${script.src}`,
      url: script.src,
      type: 'Script',
    })).filter(({ url }) => url),
    ...inline(doc, 'script').map((_, index) => ({
      id: `inline-script:${index}`,
      url: doc.URL,
      type: 'Script',
      inline: true,
    })),
    ...Array.from(
      doc.querySelectorAll<HTMLLinkElement>('link[rel~="stylesheet"][href]'),
      ({ href }) => ({ id: `url:${href}`, url: href, type: 'Stylesheet' }),
    ),
    ...inline(doc, 'style').map((_, index) => ({
      id: `inline-style:${index}`,
      url: doc.URL,
      type: 'Stylesheet',
      inline: true,
    })),
  ]
}

function inline(doc: Document, type: 'script' | 'style'): Element[] {
  return type === 'script'
    ? Array.from(doc.scripts).filter((script) => !script.src)
    : Array.from(doc.querySelectorAll('style'))
}

function rulesText(sheet: CSSStyleSheet | null | undefined): string {
  try {
    return Array.from(sheet?.cssRules ?? [], (rule) => rule.cssText).join('\n')
  } catch {
    return ''
  }
}

/** The URL, headers and body of a request as text. */
export function requestText(request: CapturedRequest): string {
  const { method, url, status, statusText, requestHeaders, responseHeaders, postData } = request
  const section = (title: string, headers: Record<string, string> = {}) => {
    const lines = Object.entries(headers).map(([name, value]) => `${name}: ${value}`)
    return lines.length ? [title, ...lines] : []
  }
  return [
    `${method} ${url}`,
    ...(status ? [`Status: ${status} ${statusText ?? ''}`.trim()] : []),
    ...section('Request Headers', requestHeaders),
    ...section('Response Headers', responseHeaders),
    ...(postData ? ['Request Payload', postData] : []),
  ].join('\n')
}

/** Lists what can be searched: the live document, its scripts and styles, requests and responses. */
export async function listFiles(
  { session, services }: Pick<PluginContext, 'session' | 'services'>,
  reader: Pick<Reader, 'read'>,
  doc: Document = document,
): Promise<SearchFile[]> {
  let html: ReturnType<typeof documentText> | undefined
  const files: SearchFile[] = [
    {
      kind: 'html',
      name: splitUrl(doc.URL).name,
      path: 'Live document',
      url: doc.URL,
      read: async () => (html = documentText(doc)).text,
      elementAt: (offset) => html?.elementAt(offset),
    },
  ]

  const resources: Resource[] = await session
    .send('Page.getResourceTree', {})
    .then(({ frameTree }) => frameTree.resources)
    .catch(() => domResources(doc))

  const isOwn = ownFiles(doc)
  const seen = new Set<string>()
  for (const { id, url, type, inline: isInline } of resources) {
    const kind = type === 'Script' ? 'script' : type === 'Stylesheet' ? 'style' : undefined
    if (!kind || seen.has(id) || isOwn(url)) continue
    seen.add(id)
    if (!isInline) {
      files.push({ kind, ...splitUrl(url), url, sourceId: id, read: () => reader.read(url) })
      continue
    }
    const index = Number(id.split(':')[1])
    const element = inline(doc, kind)[index]
    const text = element?.textContent ?? ''
    const sheet = kind === 'style' && !text.trim() && (element as HTMLStyleElement)?.sheet
    files.push({
      kind,
      name: `<${kind}> #${index + 1}`,
      path: 'Inline',
      url,
      sourceId: sheet ? undefined : id,
      read: async () => (sheet ? rulesText(sheet) : text),
    })
  }

  Array.from(doc.adoptedStyleSheets ?? []).forEach((sheet, index) =>
    files.push({
      kind: 'style',
      name: `Constructed stylesheet #${index + 1}`,
      path: '',
      url: doc.URL,
      read: async () => rulesText(sheet),
    }),
  )

  const network = (services.get as (id: string) => unknown)('network') as NetworkLog | undefined
  for (const request of network?.list() ?? []) {
    const { id, url, method, type, finished, failed, initiator, mimeType = '' } = request
    if (isOwn(url)) continue
    const { name, path } = splitUrl(url)
    const common = {
      name,
      path: `${method} ${path}`,
      url,
      requestId: id,
      isListed: () => network!.list().some((item) => item.id === id),
    }
    files.push({ ...common, kind: 'request', read: async () => requestText(request) })
    if (!/^(?:Fetch|XHR)$/.test(type) || !finished || failed) continue
    // Requests known only from Resource Timing have no recorded body, and reading one sends it again.
    if (initiator.type === 'parser' || seen.has(`url:${url}`) || !TEXT.test(mimeType)) continue
    files.push({
      ...common,
      kind: 'response',
      read: () =>
        network!.getResponseBody(id).then(
          ({ body, base64Encoded }) => (base64Encoded ? '' : body),
          () => {
            throw new Error('Response body not kept')
          },
        ),
    })
  }
  return files
}
