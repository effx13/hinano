import { defineDomain, replaceProperty } from '@hinano/agent'
import type { Cookie } from '@hinano/protocol'
import { decodeBody } from './body'
import { patchBeacon, patchFetch, patchXhr } from './http'
import { createRecorder, now } from './recorder'
import { observeResources } from './resources'
import { patchEventSource, patchWebSocket } from './sockets'

type Win = typeof globalThis

function hinanoFiles(target: Win): string[] | undefined {
  const script = target.document?.currentScript as HTMLScriptElement | null | undefined
  if (script?.tagName !== 'SCRIPT' || !script.src) return undefined
  const base = script.src.replace(/[^/]*$/, '')
  return [`${base}plugins/`, `${base}hinano-ui.js`]
}

function readCookies(target: Win): Cookie[] {
  const raw = target.document?.cookie ?? ''
  return raw
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const index = part.indexOf('=')
      const name = index < 0 ? '' : part.slice(0, index)
      const value = index < 0 ? part : part.slice(index + 1)
      try {
        return { name: decodeURIComponent(name), value: decodeURIComponent(value) }
      } catch {
        return { name, value }
      }
    })
}

function watchNavigation(target: Win, onChange: (url: string) => void): () => void {
  const history = target.history
  let last = target.location?.href
  const check = () => {
    const url = target.location?.href
    if (url && url !== last) {
      last = url
      onChange(url)
    }
  }

  const pushState = history?.pushState
  const restore =
    pushState &&
    replaceProperty(
      history,
      'pushState',
      function (this: History, ...args: Parameters<History['pushState']>) {
        const result = pushState.apply(this, args)
        check()
        return result
      },
    )
  target.addEventListener?.('popstate', check)

  return () => {
    target.removeEventListener?.('popstate', check)
    restore?.()
  }
}

/**
 * Page-side `Network` protocol domain behind the Network panel.
 *
 * When installed it wraps `fetch`, `XMLHttpRequest`, `navigator.sendBeacon`, `WebSocket` and
 * `EventSource`, reads Resource Timing for everything else the page loads, and patches
 * `history.pushState` to report `Network.navigated`. It also answers `Network.getCookies`,
 * `Network.setCookie` and `Network.deleteCookies` from `document.cookie`.
 *
 * {@link networkPlugin} already includes it as its `agent`, and `init()` installs it with the
 * default panels. Use it directly only when assembling a custom agent with `createAgent`.
 *
 * @remarks
 * Headers, bodies and socket messages are captured only from the moment the domain is
 * installed, so start hinano as early as possible (first in `<head>` for the script tag).
 * Requests that happened earlier still appear from Resource Timing, but with less detail. The
 * agent keeps at most 500 requests, 500 messages per socket, 1 MB of text and 256 KB of binary
 * data per body. Lazily loaded hinano plugin bundles are left out of the list. Uninstalling
 * restores the original globals, except those another script has wrapped since: putting the
 * original back would remove that wrapper too, so hinano's stays underneath and records nothing.
 */
export const networkDomain = defineDomain(({ target, emit }) => {
  const recorder = createRecorder(emit)
  const originalFetch = typeof target.fetch === 'function' ? target.fetch : undefined

  const record = (requestId: string) => {
    const item = recorder.get(requestId)
    if (!item) throw new Error(`No resource with given identifier found`)
    return item
  }

  return {
    names: ['Network'],

    install() {
      const installedAt = now()
      const cleanups = [
        patchFetch(target, recorder),
        patchXhr(target, recorder),
        patchBeacon(target, recorder),
        patchWebSocket(target, recorder),
        patchEventSource(target, recorder),
        observeResources(target, recorder, {
          fetch: originalFetch,
          ignorePrefixes: hinanoFiles(target),
          installedAt,
        }),
        watchNavigation(target, (url) => emit('Network.navigated', { url, timestamp: now() })),
      ]

      return () => {
        cleanups.forEach((cleanup) => cleanup?.())
        recorder.stop()
      }
    },

    replay: () => recorder.replay(),

    handlers: {
      async 'Network.getResponseBody'({ requestId }) {
        const item = record(requestId)
        if (!item.body && item.load) {
          const loaded = await item.load()
          if (loaded) recorder.store(item, loaded)
        }
        if (!item.body) throw new Error('No data found for resource with given identifier')
        return decodeBody(item.body)
      },

      'Network.getRequestPostData'({ requestId }) {
        const item = record(requestId)
        if (item.postData === undefined) throw new Error('No post data available for the request')
        return { postData: item.postData }
      },

      'Network.replayXHR'({ requestId }) {
        const item = record(requestId)
        if (!item.replay) throw new Error('This request cannot be replayed')
        item.replay()
        return {}
      },

      'Network.clearLog'() {
        recorder.clear()
        return {}
      },

      'Network.getCookies'() {
        return { cookies: readCookies(target) }
      },

      'Network.setCookie'({ name, value, path, expires }) {
        let cookie = `${encodeURIComponent(name)}=${encodeURIComponent(value)}; path=${path ?? '/'}`
        if (expires !== undefined) cookie += `; expires=${new Date(expires).toUTCString()}`
        target.document.cookie = cookie
        return { success: readCookies(target).some((item) => item.name === name) }
      },

      'Network.deleteCookies'({ name, path }) {
        const expired = `${encodeURIComponent(name)}=; expires=Thu, 01 Jan 1970 00:00:00 GMT`
        target.document.cookie = `${expired}; path=${path ?? '/'}`
        if (!path) target.document.cookie = expired
        return {}
      },
    },
  }
}, 'network')
