import type { JSX } from 'solid-js'
import { attach } from './attach'
import { NoahDevtools as Devtools } from './devtools'
import type { NoahDevtoolsProps } from './devtools'

export type { NoahDevtoolsProps } from './devtools'

/**
 * Adds noah to a Solid app. Render it once, anywhere; it renders nothing in the tree and
 * the devtools attach their own element to `document.body`.
 *
 * Outside development (`process.env.NODE_ENV !== 'development'`) this is an empty component
 * and the bundler drops every noah module from the build. Import from
 * `@noah/solid/production` to ship noah on purpose.
 *
 * @example
 * ```tsx
 * import { render } from 'solid-js/web'
 * import { NoahDevtools } from '@noah/solid'
 *
 * render(() => (
 *   <>
 *     <App />
 *     <NoahDevtools defaultOpen />
 *   </>
 * ), document.getElementById('root')!)
 * ```
 */
export const NoahDevtools: (props: NoahDevtoolsProps) => JSX.Element =
  process.env.NODE_ENV !== 'development' ? () => null : Devtools

/**
 * Connects Solid's development build to noah's Solid panel without rendering
 * `<NoahDevtools />`, for apps that load noah with the script tag or the bundler plugin.
 * `<NoahDevtools />` does this by itself.
 *
 * Call it at the top of your entry, before `render`, so every root is seen. Called from a
 * component instead, it also finds the roots that already exist above it.
 *
 * Outside development (`process.env.NODE_ENV !== 'development'`) it does nothing and is
 * dropped from the build.
 *
 * @param owner - An owner in the app, defaulting to the current one (`getOwner()`).
 *
 * @example
 * ```ts
 * import { attachSolid } from '@noah/solid'
 * import { render } from 'solid-js/web'
 *
 * attachSolid()
 * render(() => <App />, document.getElementById('root')!)
 * ```
 */
export const attachSolid: (owner?: unknown) => void =
  process.env.NODE_ENV !== 'development' ? () => undefined : attach
