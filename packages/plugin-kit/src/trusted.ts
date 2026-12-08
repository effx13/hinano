/**
 * Global key (`window.__HINANO_TRUSTED__`) that holds the Trusted Types policy, so every hinano
 * bundle on the page shares one policy instead of creating a duplicate.
 */
export const TRUSTED_KEY = '__HINANO_TRUSTED__'

interface TrustedPolicy {
  createHTML(value: string): string
  createScript(value: string): string
  createScriptURL(value: string): string
}

const same = (value: string) => value

function policy(): TrustedPolicy {
  const host = globalThis as unknown as Record<string, TrustedPolicy | undefined> & {
    trustedTypes?: { createPolicy(name: string, rules: TrustedPolicy): TrustedPolicy }
  }
  let current = host[TRUSTED_KEY]
  if (!current) {
    current = { createHTML: same, createScript: same, createScriptURL: same }
    try {
      current = host.trustedTypes!.createPolicy('hinano', current)
    } catch {}
    host[TRUSTED_KEY] = current
  }
  return current
}

/**
 * Wraps a script URL for pages that enforce Trusted Types (`require-trusted-types-for
 * 'script'`), where assigning a plain string to `script.src` throws. hinano uses it for every
 * script it loads.
 *
 * @param url - Script URL you trust.
 * @returns A `TrustedScriptURL` from the `hinano` policy where Trusted Types exist, typed as a
 * string so it can be assigned to `script.src`. Otherwise the URL itself.
 *
 * @remarks
 * The policy is named `hinano`. A page that restricts policy names must allow it with
 * `trusted-types hinano` in its Content Security Policy; when the policy cannot be created,
 * the plain string is returned and the browser reports the violation. The policy does not
 * sanitize anything, so only pass values you would assign directly.
 *
 * @example
 * const script = document.createElement('script')
 * script.src = trustedScriptUrl(new URL('./frame.js', import.meta.url).href)
 */
export function trustedScriptUrl(url: string): string {
  return policy().createScriptURL(url)
}

/**
 * Wraps HTML for sinks that Trusted Types guard, such as `iframe.srcdoc` and
 * `DOMParser.parseFromString`.
 *
 * @param html - Markup you trust or have already made inert.
 * @returns A `TrustedHTML` from the `hinano` policy where Trusted Types exist, typed as a
 * string. Otherwise the markup itself.
 *
 * @remarks
 * Nothing is sanitized. See {@link trustedScriptUrl} for the policy name and CSP.
 *
 * @example
 * iframe.srcdoc = trustedHtml('<!doctype html><p>Preview</p>')
 */
export function trustedHtml(html: string): string {
  return policy().createHTML(html)
}

/**
 * Wraps inline script source for pages that enforce Trusted Types, where setting the text of
 * a `<script>` element to a plain string throws.
 *
 * @param code - Script source you trust.
 * @returns A `TrustedScript` from the `hinano` policy where Trusted Types exist, typed as a
 * string. Otherwise the source itself.
 *
 * @remarks
 * Nothing is sanitized. See {@link trustedScriptUrl} for the policy name and CSP.
 *
 * @example
 * script.textContent = trustedScript('window.ready = true')
 */
export function trustedScript(code: string): string {
  return policy().createScript(code)
}
