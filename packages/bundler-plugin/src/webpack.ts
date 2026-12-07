import type { NoahBundlerOptions } from './options'
import { NoahWebpackLikePlugin } from './webpack-like'

export type { NoahBundlerOptions } from './options'

/**
 * Adds noah to a webpack 5 app, including setups built on webpack such as Vue CLI, Umi,
 * Docusaurus and Next.js in webpack mode (prefer `@noah/bundler-plugin/next` there).
 *
 * The plugin emits the noah files next to the app's assets and adds a `<script>` to the
 * start of `<head>` in every emitted HTML file, such as the ones from `html-webpack-plugin`.
 * Compilations that target Node (SSR server bundles) are skipped.
 *
 * With the default `enabled: 'dev'` the plugin is active for `webpack serve`, `--watch` and
 * `mode: 'development'`, and does nothing in production builds.
 *
 * @example
 * ```js
 * // webpack.config.js
 * const { NoahWebpackPlugin } = require('@noah/bundler-plugin/webpack')
 *
 * module.exports = {
 *   plugins: [new HtmlWebpackPlugin(), new NoahWebpackPlugin({ plugins: ['react'] })],
 * }
 * ```
 */
export class NoahWebpackPlugin extends NoahWebpackLikePlugin {
  /** @param options - When and how noah is added. See {@link NoahBundlerOptions}. */
  constructor(options?: NoahBundlerOptions) {
    super(options, 'webpack')
  }
}

/**
 * Function form of {@link NoahWebpackPlugin}, for configs that prefer factories.
 *
 * @param options - When and how noah is added. See {@link NoahBundlerOptions}.
 * @returns A webpack plugin instance.
 */
export default function noah(options?: NoahBundlerOptions): NoahWebpackPlugin {
  return new NoahWebpackPlugin(options)
}

export { noah }
