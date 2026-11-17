import type { PluginStorage } from './contract'

/**
 * JSON storage under the `noah:<namespace>:` prefix in localStorage. Never throws, even in
 * private mode or when storage is blocked.
 */
export function createStorage(namespace: string, backend?: Storage): PluginStorage {
  const prefix = `noah:${namespace}:`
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
 * Copies text to the clipboard, falling back to a hidden textarea on older iOS Safari.
 * Resolves to whether it worked.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && globalThis.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {}
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', '')
  textarea.setAttribute('style', 'position:fixed;top:0;left:0;opacity:0;font-size:16px')
  document.body.appendChild(textarea)
  textarea.select()
  textarea.setSelectionRange(0, text.length)
  let ok = false
  try {
    ok = document.execCommand('copy')
  } catch {}
  textarea.remove()
  return ok
}

/** Saves text as a file through a temporary download link. */
export function downloadText(fileName: string, text: string, type = 'text/plain'): void {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Whether the main pointer is coarse, meaning a touch device. */
export function isMobile(): boolean {
  try {
    return matchMedia('(pointer: coarse)').matches
  } catch {
    return false
  }
}

/** Whether a URL uses http, https or blob, so it can be loaded or opened safely. */
export function isSafeUrl(value: string, base = location.href): boolean {
  try {
    const url = new URL(value, base)
    return url.protocol === 'https:' || url.protocol === 'http:' || url.protocol === 'blob:'
  } catch {
    return false
  }
}
