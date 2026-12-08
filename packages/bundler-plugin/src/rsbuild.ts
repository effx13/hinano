import type { HinanoBundlerOptions } from './options'
import { HinanoRspackPlugin } from './rspack'

export type { HinanoBundlerOptions } from './options'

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
 * Adds hinano to an Rsbuild app. Also works for frameworks built on Rsbuild, such as Rspress
 * and Modern.js.
 *
 * Only `web` environments get hinano; `node` (SSR) and `web-worker` environments are left
 * alone. With the default `enabled: 'dev'` it is active for `rsbuild dev` and does nothing
 * in `rsbuild build`.
 *
 * @param options - When and how hinano is added. See {@link HinanoBundlerOptions}.
 * @returns An Rsbuild plugin.
 *
 * @example
 * ```ts
 * // rsbuild.config.ts
 * import { defineConfig } from '@rsbuild/core'
 * import { pluginReact } from '@rsbuild/plugin-react'
 * import { pluginHinano } from '@hinano/bundler-plugin/rsbuild'
 *
 * export default defineConfig({
 *   plugins: [pluginReact(), pluginHinano({ plugins: ['react'] })],
 * })
 * ```
 */
export function pluginHinano(options?: HinanoBundlerOptions): RsbuildPluginLike {
  return {
    name: 'hinano',
    setup(api) {
      api.modifyRspackConfig((_config, utils) => {
        if (utils.target && utils.target !== 'web') return
        utils.appendPlugins(new HinanoRspackPlugin(options))
      })
    },
  }
}

export default pluginHinano
