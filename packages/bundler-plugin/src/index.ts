import { scriptUrl } from './files'
import { scriptAttributes, scriptTag } from './html'
import { resolveOptions } from './options'
import type { NoahBundlerOptions } from './options'

export type { Bundler, EnabledContext, NoahBundlerOptions } from './options'

/**
 * Builds noah's `<script>` tag as an HTML string, for setups no integration covers: custom
 * SSR servers, Express templates, SvelteKit's `transformPageChunk`, or HTML written by
 * hand. Put it first in `<head>`.
 *
 * It ignores {@link NoahBundlerOptions.enabled}; decide yourself whether to render it. With
 * `source: 'local'` you also need to serve the files of `@noah/devtools/dist` under
 * `<base><path>`, for example with `express.static`.
 *
 * @param options - How noah is loaded. See {@link NoahBundlerOptions}.
 * @param base - The app's base URL, which the local script path is resolved against.
 * @returns A `<script ...></script>` string.
 *
 * @example
 * ```ts
 * // src/hooks.server.ts (SvelteKit)
 * import { dev } from '$app/environment'
 * import { noahScriptTag } from '@noah/bundler-plugin'
 *
 * const tag = noahScriptTag({ source: 'cdn' })
 *
 * export const handle = ({ event, resolve }) =>
 *   resolve(event, {
 *     transformPageChunk: ({ html }) => (dev ? html.replace('<head>', `<head>${tag}`) : html),
 *   })
 * ```
 */
export function noahScriptTag(options?: NoahBundlerOptions, base = '/'): string {
  const resolved = resolveOptions(options)
  return scriptTag(scriptAttributes(resolved, scriptUrl(resolved, base)))
}
