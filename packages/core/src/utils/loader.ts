import { trustedScriptUrl } from '@hinano/plugin-kit'

export interface ScriptOptions {
  integrity?: string
  nonce?: string
}

const own = (options: ScriptOptions, key: keyof ScriptOptions) =>
  Object.prototype.hasOwnProperty.call(options, key) ? options[key] : undefined

/**
 * Loads a classic script by adding a `<script>` element, which is removed again once it ran.
 * hinano uses it for lazy plugin and panel bundles.
 *
 * @param url - Script URL. It goes through the `hinano` Trusted Types policy where the page
 * enforces Trusted Types.
 * @param options - `integrity` turns on Subresource Integrity (and CORS mode); `nonce` is
 * needed on pages whose Content Security Policy only allows scripts with that nonce. Only the
 * object's own properties are read.
 * @returns A promise that resolves after the script ran, or rejects when it failed to load
 * or did not match its integrity hash, which is what happens when a lazy file comes from a
 * different hinano version than the file that loads it.
 *
 * @example
 * await loadScript('https://cdn.example.com/my-plugin.js', { nonce: context.ui.nonce })
 */
export function loadScript(url: string, options: ScriptOptions = {}): Promise<void> {
  const nonce = own(options, 'nonce')
  const integrity = own(options, 'integrity')

  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = trustedScriptUrl(url)
    script.async = true
    script.charset = 'utf-8'

    if (nonce) script.setAttribute('nonce', nonce)
    if (integrity) {
      script.integrity = integrity
      script.crossOrigin = 'anonymous'
    }

    script.addEventListener('load', () => {
      script.remove()
      resolve()
    })
    script.addEventListener('error', () => {
      script.remove()
      reject(new Error(`Failed to load ${url}${integrity ? ' (or version mismatch)' : ''}`))
    })
    ;(document.head || document.documentElement).appendChild(script)
  })
}

export function loadModule(url: string): Promise<Record<string, unknown>> {
  return import(/* @vite-ignore */ url)
}

export function isUrl(value: string): boolean {
  return (
    /^(?:[a-z][a-z\d+.-]*:|\/|\.\.?\/)/i.test(value) ||
    value.endsWith('.js') ||
    value.endsWith('.mjs')
  )
}

/**
 * Returns the directory URL of a script element, ending with a slash, such as
 * `https://cdn.example.com/hinano/` for `.../hinano/hinano.js`. The script-tag bundle uses it with
 * `document.currentScript` to find its lazy plugin files next to itself.
 *
 * @param script - Usually `document.currentScript`, which is only set while a classic
 * script runs synchronously.
 * @returns The base URL, or `undefined` for inline scripts, modules and `null`.
 */
export function scriptBase(script: HTMLOrSVGScriptElement | null): string | undefined {
  const src = script && 'src' in script ? script.src : ''
  return src ? src.slice(0, src.lastIndexOf('/') + 1) : undefined
}
