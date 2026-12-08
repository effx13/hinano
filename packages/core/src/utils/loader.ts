export interface ScriptOptions {
  integrity?: string
  nonce?: string
}

/**
 * Loads a classic script by adding a `<script>` element, which is removed again once it ran.
 * hinano uses it for lazy plugin and panel bundles.
 *
 * @param url - Script URL.
 * @param options - `integrity` turns on Subresource Integrity (and CORS mode); `nonce` is
 * needed on pages whose Content Security Policy only allows scripts with that nonce.
 * @returns A promise that resolves after the script ran, or rejects when it failed to load
 * or did not match its integrity hash.
 */
export function loadScript(url: string, options: ScriptOptions = {}): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = url
    script.async = true

    if (options.nonce) script.setAttribute('nonce', options.nonce)
    if (options.integrity) {
      script.integrity = options.integrity
      script.crossOrigin = 'anonymous'
    }

    script.addEventListener('load', () => {
      script.remove()
      resolve()
    })
    script.addEventListener('error', () => {
      script.remove()
      reject(new Error(`Failed to load ${url}`))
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
