import type { HinanoBundlerOptions } from './options'
import { HinanoWebpackLikePlugin } from './webpack-like'

export type { HinanoBundlerOptions } from './options'

/**
 * Adds hinano to an Rspack app. For Rsbuild, Rspress and Modern.js use
 * `@hinano/bundler-plugin/rsbuild` instead, which also skips server environments for you.
 *
 * The plugin emits the hinano files next to the app's assets and adds a `<script>` to the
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
 * import { HinanoRspackPlugin } from '@hinano/bundler-plugin/rspack'
 *
 * export default {
 *   plugins: [new rspack.HtmlRspackPlugin(), new HinanoRspackPlugin({ open: true })],
 * }
 * ```
 */
export class HinanoRspackPlugin extends HinanoWebpackLikePlugin {
  /** @param options - When and how hinano is added. See {@link HinanoBundlerOptions}. */
  constructor(options?: HinanoBundlerOptions) {
    super(options, 'rspack')
  }
}

/**
 * Function form of {@link HinanoRspackPlugin}.
 *
 * @param options - When and how hinano is added. See {@link HinanoBundlerOptions}.
 * @returns An Rspack plugin instance.
 */
export default function hinano(options?: HinanoBundlerOptions): HinanoRspackPlugin {
  return new HinanoRspackPlugin(options)
}

export { hinano }
