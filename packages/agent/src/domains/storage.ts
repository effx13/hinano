import { defineDomain } from '../domain'

export const storageDomain = defineDomain(() => ({
  names: ['DOMStorage', 'IndexedDB', 'CacheStorage', 'Storage'],
  handlers: {},
}))
