import type { PluginStorage } from './contract'

/**
 * Creates JSON storage under the `hinano:<namespace>:` prefix in `localStorage`. This is what
 * backs `context.storage`; use it directly for code that runs outside a plugin context.
 *
 * Never throws, even in private mode, sandboxed iframes, or when storage is full or blocked.
 * Reads then return the fallback and writes are dropped.
 *
 * @param namespace - Prefix that separates these keys from others. Plugins get
 * `plugin:<id>`.
 * @param backend - Storage to use instead of `localStorage`, such as `sessionStorage`.
 * @returns A {@link PluginStorage}.
 *
 * @example
 * const storage = createStorage('my-tool', sessionStorage)
 * storage.set('filter', 'errors')
 */
export function createStorage(namespace: string, backend?: Storage): PluginStorage {
  const prefix = `hinano:${namespace}:`
  const store = (): Storage | undefined => {
    try {
      return backend ?? globalThis.localStorage
    } catch {
      return undefined
    }
  }
  return {
    get(key, fallback) {
      try {
        const raw = store()?.getItem(prefix + key)
        return raw === null || raw === undefined ? fallback : JSON.parse(raw)
      } catch {
        return fallback
      }
    },
    set(key, value) {
      try {
        store()?.setItem(prefix + key, JSON.stringify(value))
      } catch {}
    },
    remove(key) {
      try {
        store()?.removeItem(prefix + key)
      } catch {}
    },
  }
}

/**
 * Copies text to the clipboard. Uses the async Clipboard API in secure contexts and falls
 * back to a hidden textarea with `execCommand('copy')` on plain HTTP pages and older iOS
 * Safari.
 *
 * @param text - Text to copy.
 * @param root - Where the fallback puts its temporary textarea. Pass `context.ui.root`.
 * When omitted, the devtools shadow root is used if hinano is mounted, and `document.body`
 * otherwise.
 * @returns Resolves to whether the copy worked. Never rejects.
 *
 * @remarks
 * Browsers only allow copying during a user gesture, so call it directly from a click or tap
 * handler, not after an `await` on a slow operation. The fallback textarea is styled through
 * the CSSOM, so it also works under a strict Content Security Policy, and inside the shadow
 * root it is invisible to the page's selectors and observers. The page can still observe the
 * `copy` event.
 *
 * @example
 * button.addEventListener('click', async () => {
 *   const ok = await copyText(toCurl(entry), context.ui.root)
 *   button.textContent = ok ? 'Copied' : 'Copy failed'
 * })
 */
export async function copyText(text: string, root?: ShadowRoot | HTMLElement): Promise<boolean> {
  try {
    if (navigator.clipboard && globalThis.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {}
  let ok = false
  const textarea = document.createElement('textarea')
  try {
    textarea.value = text
    textarea.readOnly = true
    Object.assign(textarea.style, {
      position: 'fixed',
      top: '0',
      left: '0',
      opacity: '0',
      fontSize: '16px',
    })
    const parent = root ?? document.querySelector('hinano-devtools')?.shadowRoot ?? document.body
    parent.appendChild(textarea)
    textarea.select()
    textarea.setSelectionRange(0, text.length)
    ok = document.execCommand('copy')
  } catch {}
  textarea.remove()
  return ok
}

/**
 * Saves text as a file through a temporary object URL and download link, for exporting logs,
 * HAR files or JSON dumps.
 *
 * @param fileName - Suggested file name, such as `requests.json`.
 * @param text - File contents.
 * @param type - MIME type of the file.
 *
 * @remarks
 * The link is never added to the page, so its click is not seen by the page's listeners.
 * iOS Safari may open the file in a new tab or a share sheet instead of saving it.
 *
 * @example
 * downloadText('requests.json', JSON.stringify(entries, null, 2), 'application/json')
 */
export function downloadText(fileName: string, text: string, type = 'text/plain'): void {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.rel = 'noopener'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * Whether the primary pointer is coarse, meaning a touch device. Use it to pick touch-friendly
 * layouts and hit targets. Returns `false` where `matchMedia` is unavailable.
 */
export function isMobile(): boolean {
  try {
    return matchMedia('(pointer: coarse)').matches
  } catch {
    return false
  }
}

/**
 * Whether a URL uses `http:`, `https:` or `blob:`, so it can be loaded or opened without
 * running script. Use it before putting page-provided URLs into `href` or `src`, which would
 * otherwise allow `javascript:` URLs.
 *
 * @param value - Absolute or relative URL.
 * @param base - Base for relative URLs.
 * @returns `false` for other schemes and unparsable values.
 */
export function isSafeUrl(value: string, base = location.href): boolean {
  try {
    const url = new URL(value, base)
    return url.protocol === 'https:' || url.protocol === 'http:' || url.protocol === 'blob:'
  } catch {
    return false
  }
}
