import { createElement } from 'react'
import type { ReactElement, ScriptHTMLAttributes } from 'react'

const REACT_NAMES: Record<string, string> = { crossorigin: 'crossOrigin' }

/** Props for {@link HinanoScript}. Any script attribute you pass overrides the generated one. */
export type HinanoScriptProps = ScriptHTMLAttributes<HTMLScriptElement>

/**
 * Renders hinano's `<script>` tag in a Next.js app wrapped with `withHinano` from
 * `@hinano/bundler-plugin/next`. Renders nothing while hinano is disabled, which by default is
 * every command except `next dev`.
 *
 * Put it first inside `<head>` of the root layout (App Router) or of `pages/_document`
 * (Pages Router). It is a plain blocking script on purpose: it has to run before Next.js
 * loads React so the React integration and the console and network capture see everything.
 * It is safe in Server Components and does not cause hydration mismatches.
 *
 * In the App Router, React hoists the `async` chunk scripts of Next.js above every other
 * `<head>` element, so hinano's tag is the first blocking script rather than the first script.
 * The browser fetches hinano's file in parallel with those chunks, and since it is small and
 * served from the same origin it runs before React DOM loads in practice.
 *
 * @param props - Extra or overriding script attributes, such as `nonce` from your CSP
 * middleware.
 * @returns The script element, or `null` when hinano is disabled.
 *
 * @example
 * ```tsx
 * // pages/_document.tsx
 * import { Head, Html, Main, NextScript } from 'next/document'
 * import { HinanoScript } from '@hinano/bundler-plugin/next/script'
 *
 * export default function Document() {
 *   return (
 *     <Html>
 *       <Head>
 *         <HinanoScript />
 *       </Head>
 *       <body>
 *         <Main />
 *         <NextScript />
 *       </body>
 *     </Html>
 *   )
 * }
 * ```
 */
export function HinanoScript(props: HinanoScriptProps = {}): ReactElement | null {
  const raw = process.env.HINANO_SCRIPT
  if (!raw) return null

  let attributes: Record<string, string>
  try {
    attributes = JSON.parse(raw) as Record<string, string>
  } catch {
    return null
  }

  const mapped = Object.fromEntries(
    Object.entries(attributes).map(([name, value]) => [REACT_NAMES[name] ?? name, value]),
  )
  return createElement('script', { ...mapped, ...props })
}

export default HinanoScript
