import { HinanoDevtools as Devtools } from './devtools'
import type { HinanoDevtoolsProps } from './devtools'

export type { HinanoDevtoolsProps } from './devtools'

/**
 * Adds hinano to a React app. Render it once, anywhere, typically next to your router or
 * providers. It renders nothing in the tree; the devtools attach their own element.
 *
 * Outside development (`process.env.NODE_ENV !== 'development'`) this is a component that
 * returns `null`, and the bundler drops every hinano module from the build. To ship hinano in a
 * production build on purpose, for example for a staging environment, import from
 * `@hinano/react/production` instead.
 *
 * For the React tab to see the whole tree, the React DevTools hook must exist before
 * `react-dom` loads. `@hinano/bundler-plugin` handles that; without it, import
 * `@hinano/react/hook` first in your entry file.
 *
 * Works in Next.js client and server components (the package is marked `'use client'`).
 *
 * @example
 * ```tsx
 * // main.tsx
 * import '@hinano/react/hook'
 * import { createRoot } from 'react-dom/client'
 * import { HinanoDevtools } from '@hinano/react'
 *
 * createRoot(document.getElementById('root')!).render(
 *   <>
 *     <App />
 *     <HinanoDevtools defaultOpen={false} />
 *   </>,
 * )
 * ```
 */
export const HinanoDevtools: (props: HinanoDevtoolsProps) => null =
  process.env.NODE_ENV !== 'development' ? () => null : Devtools
