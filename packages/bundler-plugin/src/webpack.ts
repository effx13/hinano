import type { HinanoBundlerOptions } from './options'
import { HinanoWebpackLikePlugin } from './webpack-like'

export type { HinanoBundlerOptions } from './options'

/**
 * Adds hinano to a webpack 5 app, including setups built on webpack such as Vue CLI, Umi,
 * Docusaurus and Next.js in webpack mode (prefer `@hinano/bundler-plugin/next` there).
 *
 * The plugin emits the hinano files next to the app's assets and adds a `<script>` to the
 * start of `<head>` in every emitted HTML file, such as the ones from `html-webpack-plugin`.
 * Compilations that target Node (SSR server bundles) are skipped.
 *
 * With the default `enabled: 'dev'` the plugin is active for `webpack serve`, `--watch` and
 * `mode: 'development'`, and does nothing in production builds.
 *
 * @example
 * ```js
 * // webpack.config.js
 * const { HinanoWebpackPlugin } = require('@hinano/bundler-plugin/webpack')
 *
 * module.exports = {
 *   plugins: [new HtmlWebpackPlugin(), new HinanoWebpackPlugin({ plugins: ['react'] })],
 * }
 * ```
 */
export class HinanoWebpackPlugin extends HinanoWebpackLikePlugin {
  /** @param options - When and how hinano is added. See {@link HinanoBundlerOptions}. */
  constructor(options?: HinanoBundlerOptions) {
    super(options, 'webpack')
  }
}

/**
 * Function form of {@link HinanoWebpackPlugin}, for configs that prefer factories.
 *
 * @param options - When and how hinano is added. See {@link HinanoBundlerOptions}.
 * @returns A webpack plugin instance.
 */
export default function hinano(options?: HinanoBundlerOptions): HinanoWebpackPlugin {
  return new HinanoWebpackPlugin(options)
}

export { hinano }
