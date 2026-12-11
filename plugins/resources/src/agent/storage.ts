import { defineDomain } from '@hinano/agent'
import type { PageCookie, ServiceWorkerRegistrationInfo, SetPageCookie } from '@hinano/protocol'

const EXPIRED = 'expires=Thu, 01 Jan 1970 00:00:00 GMT; max-age=-1'

/** Parses `document.cookie` into name and value pairs. */
export function parseCookies(text: string): PageCookie[] {
  return text
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const index = part.indexOf('=')
      return index < 0
        ? { name: '', value: part }
        : { name: part.slice(0, index), value: part.slice(index + 1) }
    })
}

/** Paths a cookie visible on `pathname` may have been set with, from the root down. */
export function cookiePaths(pathname: string): string[] {
  const paths = ['/']
  const segments = pathname.split('/').filter(Boolean)
  let current = ''
  for (const segment of segments) {
    current += `/${segment}`
    paths.push(current, `${current}/`)
  }
  return paths
}

/** Domains a cookie visible on `hostname` may have been set with, plus "no domain". */
export function cookieDomains(hostname: string): Array<string | undefined> {
  const domains: Array<string | undefined> = [undefined]
  const labels = hostname.split('.')
  if (labels.length === 1 || /^[\d.]+$/.test(hostname) || hostname.includes(':')) {
    return domains.concat(hostname)
  }
  for (let index = 0; index < labels.length - 1; index++) {
    const domain = labels.slice(index).join('.')
    domains.push(domain, `.${domain}`)
  }
  return domains
}

function encodeCookieValue(value: string): string {
  return value.trim().replace(/[;\0\n\r]/g, encodeURIComponent)
}

function scopeOf(registration: ServiceWorkerRegistration): ServiceWorkerRegistrationInfo {
  const worker = registration.active ?? registration.waiting ?? registration.installing
  return {
    scope: registration.scope,
    scriptURL: worker?.scriptURL ?? '',
    state: worker?.state ?? 'none',
    updateViaCache: registration.updateViaCache,
  }
}

/**
 * Page-side `Storage` protocol domain: reads, sets and deletes cookies, reports storage usage
 * and quota from `navigator.storage.estimate()`, and lists or unregisters service workers.
 *
 * @remarks
 * Cookies go through `document.cookie`, so `HttpOnly` cookies are invisible and only name and
 * value can be read back. Deleting a cookie without a path or domain tries every path and
 * domain that could have set it on the current URL. Service workers need a secure context;
 * elsewhere `Storage.getServiceWorkers` reports `unsupported: true`.
 *
 * @see {@link resourcesDomains}
 */
export const storageDomain = defineDomain(({ target }) => {
  const doc = () => target.document
  const read = () => parseCookies(doc().cookie)
  const secure = () => target.location.protocol === 'https:'

  const workers = (): ServiceWorkerContainer | undefined =>
    (target.navigator as Navigator | undefined)?.serviceWorker

  return {
    names: ['Storage'],
    handlers: {
      'Storage.getCookies': () => ({ cookies: read() }),

      'Storage.setCookie': (cookie: SetPageCookie) => {
        if (!/^[^\s;,=]+$/.test(cookie.name)) throw new Error('Invalid cookie name')

        const value = encodeCookieValue(cookie.value)
        const path = cookie.path || '/'
        const parts = [`${cookie.name}=${value}`, `path=${path}`]
        if (cookie.domain) parts.push(`domain=${cookie.domain}`)
        if (cookie.maxAge !== undefined) parts.push(`max-age=${Math.floor(cookie.maxAge)}`)
        if (cookie.sameSite) parts.push(`samesite=${cookie.sameSite}`)
        if (cookie.secure || cookie.sameSite === 'None') parts.push('secure')
        doc().cookie = parts.join('; ')

        const covers = target.location.pathname.startsWith(path.replace(/\/$/, '') || '/')
        if (!covers || (cookie.maxAge !== undefined && cookie.maxAge <= 0)) return { success: true }
        return { success: read().some((item) => item.name === cookie.name && item.value === value) }
      },

      'Storage.deleteCookie': ({ name, path, domain }) => {
        const count = () => read().filter((item) => item.name === name).length
        const before = count()
        const paths = path ? [path] : cookiePaths(target.location.pathname)
        const domains = domain === undefined ? cookieDomains(target.location.hostname) : [domain]
        const suffix = secure() ? '; secure' : ''

        for (const cookiePath of paths) {
          for (const cookieDomain of domains) {
            const scope = cookieDomain ? `; domain=${cookieDomain}` : ''
            doc().cookie = `${name}=; ${EXPIRED}; path=${cookiePath}${scope}${suffix}`
          }
        }

        const after = count()
        return { deleted: after === 0 || after < before }
      },

      'Storage.getUsageAndQuota': async () => {
        const storage = (target.navigator as Navigator | undefined)?.storage
        if (typeof storage?.estimate !== 'function')
          return { usage: 0, quota: 0, unsupported: true }
        const estimate = await storage.estimate()
        const persisted =
          typeof storage.persisted === 'function' ? await storage.persisted() : undefined
        return { usage: estimate.usage ?? 0, quota: estimate.quota ?? 0, persisted }
      },

      'Storage.getServiceWorkers': async () => {
        const container = workers()
        if (typeof container?.getRegistrations !== 'function') {
          return { registrations: [], unsupported: true }
        }
        const registrations = await container.getRegistrations()
        return { registrations: registrations.map(scopeOf) }
      },

      'Storage.unregisterServiceWorker': async ({ scope }) => {
        const registrations = (await workers()?.getRegistrations()) ?? []
        const registration = registrations.find((item) => item.scope === scope)
        return { success: registration ? await registration.unregister() : false }
      },
    },
  }
})
