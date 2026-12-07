import { NoahDevtools as Devtools } from './devtools'
import type { NoahDevtoolsProps } from './devtools'

export type { NoahDevtoolsProps } from './devtools'

/**
 * Adds noah to a Preact app. Render it once, anywhere; it renders nothing in the tree and
 * the devtools attach their own element to `document.body`.
 *
 * Outside development (`process.env.NODE_ENV !== 'development'`) this is an empty component
 * and the bundler drops every noah module from the build. Import from
 * `@noah/preact/production` to ship noah on purpose.
 *
 * @example
 * ```tsx
 * import { render } from 'preact'
 * import { NoahDevtools } from '@noah/preact'
 *
 * render(
 *   <>
 *     <App />
 *     <NoahDevtools defaultOpen />
 *   </>,
 *   document.getElementById('root')!,
 * )
 * ```
 */
export const NoahDevtools: (props: NoahDevtoolsProps) => null =
  process.env.NODE_ENV !== 'development' ? () => null : Devtools
