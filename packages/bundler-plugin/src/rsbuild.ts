import type { NoahBundlerOptions } from './options'
import { NoahRspackPlugin } from './rspack'

export type { NoahBundlerOptions } from './options'

interface RspackConfigUtils {
  target?: string
  appendPlugins(plugins: unknown): void
}

/** The shape of an Rsbuild plugin, kept structural so `@rsbuild/core` stays optional. */
export interface RsbuildPluginLike {
  name: string
  setup(api: {
    modifyRspackConfig(callback: (config: unknown, utils: RspackConfigUtils) => void): void
  }): void
}

/**
 * Adds noah to an Rsbuild app. Also works for frameworks built on Rsbuild, such as Rspress
 * and Modern.js.
 *
 * Only `web` environments get noah; `node` (SSR) and `web-worker` environments are left
 * alone. With the default `enabled: 'dev'` it is active for `rsbuild dev` and does nothing
 * in `rsbuild build`.
 *
 * @param options - When and how noah is added. See {@link NoahBundlerOptions}.
 * @returns An Rsbuild plugin.
 *
 * @example
 * ```ts
 * // rsbuild.config.ts
 * import { defineConfig } from '@rsbuild/core'
 * import { pluginReact } from '@rsbuild/plugin-react'
 * import { pluginNoah } from '@noah/bundler-plugin/rsbuild'
 *
 * export default defineConfig({
 *   plugins: [pluginReact(), pluginNoah({ plugins: ['react'] })],
 * })
 * ```
 */
export function pluginNoah(options?: NoahBundlerOptions): RsbuildPluginLike {
  return {
    name: 'noah',
    setup(api) {
      api.modifyRspackConfig((_config, utils) => {
        if (utils.target && utils.target !== 'web') return
        utils.appendPlugins(new NoahRspackPlugin(options))
      })
    },
  }
}

export default pluginNoah
