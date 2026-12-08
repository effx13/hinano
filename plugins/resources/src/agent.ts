import type { DomainFactory } from '@hinano/agent'
import { cacheStorageDomain } from './agent/cache-storage'
import { domStorageDomain } from './agent/dom-storage'
import { indexedDbDomain } from './agent/indexed-db'
import { storageDomain } from './agent/storage'

export { cacheStorageDomain, domStorageDomain, indexedDbDomain, storageDomain }
export { cookieDomains, cookiePaths, parseCookies } from './agent/storage'

/**
 * All page-side protocol domains behind the Resources panel: {@link domStorageDomain},
 * {@link indexedDbDomain}, {@link cacheStorageDomain} and {@link storageDomain}.
 *
 * {@link resourcesPlugin} already uses this array as its `agent`. Use it, or the individual
 * domains, only when assembling a custom agent with `createAgent`.
 */
export const resourcesDomains: DomainFactory[] = [
  domStorageDomain,
  indexedDbDomain,
  cacheStorageDomain,
  storageDomain,
]
