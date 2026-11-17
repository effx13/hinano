import { defineDomain } from '@noah/agent'

/** Page-side protocol domains used by the Sources panel. */
export const sourcesDomain = defineDomain(() => ({
  names: ['Page'],
  handlers: {},
}))
