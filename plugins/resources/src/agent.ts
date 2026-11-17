import { defineDomain } from '@noah/agent'

/** Page-side protocol domains used by the Resources panel. */
export const resourcesDomain = defineDomain(() => ({
  names: ['DOMStorage', 'IndexedDB', 'CacheStorage', 'Storage'],
  handlers: {},
}))
