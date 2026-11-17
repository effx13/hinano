import { defineDomain } from '@noah/agent'

/** Page-side protocol domains used by the Elements panel. */
export const elementsDomain = defineDomain(() => ({
  names: ['DOM', 'CSS', 'Overlay'],
  handlers: {},
}))
