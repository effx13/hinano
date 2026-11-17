import { defineDomain } from '@noah/agent'

/** Page-side protocol domains used by the Network panel. */
export const networkDomain = defineDomain(() => ({
  names: ['Network'],
  handlers: {},
}))
