import { HinanoDevtools as Devtools } from './devtools'
import type { HinanoDevtoolsProps } from './devtools'

export type { HinanoDevtoolsProps } from './devtools'

/**
 * Adds hinano to a Preact app. Render it once, anywhere; it renders nothing in the tree and
 * the devtools attach their own element to `document.body`.
 *
 * Outside development (`process.env.NODE_ENV !== 'development'`) this is an empty component
 * and the bundler drops every hinano module from the build. Import from
 * `@hinano/preact/production` to ship hinano on purpose.
 *
 * @example
 * ```tsx
 * import { render } from 'preact'
 * import { HinanoDevtools } from '@hinano/preact'
 *
 * render(
 *   <>
 *     <App />
 *     <HinanoDevtools defaultOpen />
 *   </>,
 *   document.getElementById('root')!,
 * )
 * ```
 */
export const HinanoDevtools: (props: HinanoDevtoolsProps) => null =
  process.env.NODE_ENV !== 'development' ? () => null : Devtools
