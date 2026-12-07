import type { NoahBundlerOptions } from './options'
import { NoahWebpackLikePlugin } from './webpack-like'

export type { NoahBundlerOptions } from './options'

/**
 * Adds noah to an Rspack app. For Rsbuild, Rspress and Modern.js use
 * `@noah/bundler-plugin/rsbuild` instead, which also skips server environments for you.
 *
 * The plugin emits the noah files next to the app's assets and adds a `<script>` to the
 * start of `<head>` in every emitted HTML file, such as the ones from `HtmlRspackPlugin`.
 * Compilations that target Node are skipped.
 *
 * With the default `enabled: 'dev'` the plugin is active for `rspack serve`, `--watch` and
 * `mode: 'development'`, and does nothing in production builds.
 *
 * @example
 * ```js
 * // rspack.config.mjs
 * import { rspack } from '@rspack/core'
 * import { NoahRspackPlugin } from '@noah/bundler-plugin/rspack'
 *
 * export default {
 *   plugins: [new rspack.HtmlRspackPlugin(), new NoahRspackPlugin({ open: true })],
 * }
 * ```
 */
export class NoahRspackPlugin extends NoahWebpackLikePlugin {
  /** @param options - When and how noah is added. See {@link NoahBundlerOptions}. */
  constructor(options?: NoahBundlerOptions) {
    super(options, 'rspack')
  }
}

/**
 * Function form of {@link NoahRspackPlugin}.
 *
 * @param options - When and how noah is added. See {@link NoahBundlerOptions}.
 * @returns An Rspack plugin instance.
 */
export default function noah(options?: NoahBundlerOptions): NoahRspackPlugin {
  return new NoahRspackPlugin(options)
}

export { noah }
