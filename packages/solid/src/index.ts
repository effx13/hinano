import type { JSX } from 'solid-js'
import { attach } from './attach'
import { HinanoDevtools as Devtools } from './devtools'
import type { HinanoDevtoolsProps } from './devtools'

export type { HinanoDevtoolsProps } from './devtools'

/**
 * Adds hinano to a Solid app. Render it once, anywhere; it renders nothing in the tree and
 * the devtools attach their own element to `document.body`.
 *
 * Outside development (`process.env.NODE_ENV !== 'development'`) this is an empty component
 * and the bundler drops every hinano module from the build. Import from
 * `@hinano/solid/production` to ship hinano on purpose.
 *
 * @example
 * ```tsx
 * import { render } from 'solid-js/web'
 * import { HinanoDevtools } from '@hinano/solid'
 *
 * render(() => (
 *   <>
 *     <App />
 *     <HinanoDevtools defaultOpen />
 *   </>
 * ), document.getElementById('root')!)
 * ```
 */
export const HinanoDevtools: (props: HinanoDevtoolsProps) => JSX.Element =
  process.env.NODE_ENV !== 'development' ? () => null : Devtools

/**
 * Connects Solid's development build to hinano's Solid panel without rendering
 * `<HinanoDevtools />`, for apps that load hinano with the script tag or the bundler plugin.
 * `<HinanoDevtools />` does this by itself.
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
 * import { attachSolid } from '@hinano/solid'
 * import { render } from 'solid-js/web'
 *
 * attachSolid()
 * render(() => <App />, document.getElementById('root')!)
 * ```
 */
export const attachSolid: (owner?: unknown) => void =
  process.env.NODE_ENV !== 'development' ? () => undefined : attach
