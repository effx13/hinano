import type { DomainFactory } from '@noah/agent'
import { cacheStorageDomain } from './agent/cache-storage'
import { domStorageDomain } from './agent/dom-storage'
import { indexedDbDomain } from './agent/indexed-db'
import { storageDomain } from './agent/storage'

export { cacheStorageDomain, domStorageDomain, indexedDbDomain, storageDomain }
export { cookieDomains, cookiePaths, parseCookies } from './agent/storage'

/** Page-side protocol domains used by the Resources panel. */
export const resourcesDomains: DomainFactory[] = [
  domStorageDomain,
  indexedDbDomain,
  cacheStorageDomain,
  storageDomain,
]
