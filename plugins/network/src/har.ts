import type { NetworkTiming } from '@hinano/protocol'
import { categoryOf, duration, parseQuery } from './format'
import type { NetworkEntry, NetworkStore } from './store'

/**
 * The phases of a request: Resource Timing when the browser exposed it, otherwise what the
 * agent measured, which is only the wait for the headers and the download of the body.
 *
 * @param entry - The request.
 * @returns Phase lengths in milliseconds.
 */
export function phasesOf(entry: NetworkEntry): NetworkTiming {
  const { start, responseTime, end, timing } = entry
  if (timing) return timing
  return {
    waiting: responseTime === undefined ? undefined : responseTime - start,
    download: responseTime === undefined || end === undefined ? undefined : end - responseTime,
  }
}

const nothing = () => undefined

const pairs = (entries: Array<[string, string]>) =>
  entries.map(([name, value]) => ({ name, value }))

const headerPairs = (headers: Record<string, string>) =>
  pairs(Object.entries(headers).filter(([name]) => name !== 'authorization'))

/**
 * Builds an HTTP Archive of the requests, like "Export HAR (sanitized)" in Chrome DevTools:
 * the `Authorization` header is left out (scripts cannot see cookie headers in the first place),
 * but URLs and bodies are kept as they are.
 *
 * @param entries - Requests to export.
 * @param store - Where their bodies are read from.
 * @returns A HAR 1.2 document.
 *
 * @remarks
 * Only bodies of `fetch` and XHR requests made while hinano was running are included. Other
 * bodies would have to be downloaded again.
 */
export async function toHar(
  entries: readonly NetworkEntry[],
  store: Pick<NetworkStore, 'getResponseBody' | 'getRequestPostData'>,
) {
  return {
    log: {
      version: '1.2',
      creator: { name: 'hinano', version: '1' },
      pages: [],
      entries: await Promise.all(
        entries.map(async (entry) => {
          const {
            queueing = -1,
            dns = -1,
            connect = -1,
            waiting = 0,
            download = 0,
          } = phasesOf(entry)
          const { status = 0, statusText = '', responseHeaders = {}, size = 0, cached } = entry
          const post = await store.getRequestPostData(entry.id).catch(nothing)
          const body =
            categoryOf(entry.type) === 'Fetch/XHR' && entry.initiator.type !== 'parser'
              ? await store.getResponseBody(entry.id).catch(nothing)
              : undefined
          return {
            startedDateTime: new Date(entry.start).toISOString(),
            time: duration(entry) ?? 0,
            _resourceType: entry.type === 'Beacon' ? 'ping' : entry.type.toLowerCase(),
            request: {
              method: entry.method,
              url: entry.url.split('#')[0],
              httpVersion: '',
              headers: headerPairs(entry.requestHeaders),
              queryString: pairs(parseQuery(entry.url)),
              cookies: [],
              headersSize: -1,
              bodySize: -1,
              postData:
                post === undefined
                  ? undefined
                  : {
                      mimeType: entry.requestHeaders['content-type'] ?? '',
                      text: post,
                    },
            },
            response: {
              status,
              statusText,
              httpVersion: '',
              headers: headerPairs(responseHeaders),
              cookies: [],
              content: {
                size: entry.decodedSize ?? size,
                mimeType: entry.mimeType || 'x-unknown',
                text: body?.body,
                encoding: body?.base64Encoded ? 'base64' : undefined,
              },
              redirectURL: '',
              headersSize: -1,
              bodySize: -1,
              _transferSize: cached ? 0 : size,
              _error: entry.failed,
            },
            cache: {},
            timings: {
              blocked: queueing,
              dns,
              connect,
              send: 0,
              wait: waiting,
              receive: download,
            },
          }
        }),
      ),
    },
  }
}
