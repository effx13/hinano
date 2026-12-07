import { NoahDevtools as Devtools } from './devtools'
import type { NoahDevtoolsProps } from './devtools'

export type { NoahDevtoolsProps } from './devtools'

/**
 * Adds noah to a React app. Render it once, anywhere, typically next to your router or
 * providers. It renders nothing in the tree; the devtools attach their own element.
 *
 * Outside development (`process.env.NODE_ENV !== 'development'`) this is a component that
 * returns `null`, and the bundler drops every noah module from the build. To ship noah in a
 * production build on purpose, for example for a staging environment, import from
 * `@noah/react/production` instead.
 *
 * For the React tab to see the whole tree, the React DevTools hook must exist before
 * `react-dom` loads. `@noah/bundler-plugin` handles that; without it, import
 * `@noah/react/hook` first in your entry file.
 *
 * Works in Next.js client and server components (the package is marked `'use client'`).
 *
 * @example
 * ```tsx
 * // main.tsx
 * import '@noah/react/hook'
 * import { createRoot } from 'react-dom/client'
 * import { NoahDevtools } from '@noah/react'
 *
 * createRoot(document.getElementById('root')!).render(
 *   <>
 *     <App />
 *     <NoahDevtools defaultOpen={false} />
 *   </>,
 * )
 * ```
 */
export const NoahDevtools: (props: NoahDevtoolsProps) => null =
  process.env.NODE_ENV !== 'development' ? () => null : Devtools
