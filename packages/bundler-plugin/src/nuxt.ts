import { join } from 'node:path'
import { devtoolsDir, scriptUrl, servesLocalFiles } from './files'
import { scriptAttributes } from './html'
import { isEnabled, resolveOptions } from './options'
import type { HinanoBundlerOptions } from './options'

export type { HinanoBundlerOptions } from './options'

interface NuxtLike {
  options: {
    dev: boolean
    hinano?: HinanoBundlerOptions
    app: { baseURL?: string; head: { script?: Array<Record<string, unknown>> } }
    nitro: { publicAssets?: Array<{ dir: string; baseURL: string; maxAge?: number }> }
  }
}

/**
 * Nuxt 3 and 4 module that adds hinano to every page, in development and, when enabled, in
 * production too. Options come from the module tuple or the `hinano` key of `nuxt.config`.
 *
 * The script is added through `app.head` with critical priority, so it is the first
 * script in `<head>` of server-rendered and prerendered pages. With `source: 'local'` the
 * hinano files are served by Nitro under `/__hinano/`.
 *
 * @param inlineOptions - Options from the `modules` tuple. Merged over the `hinano` key.
 * @param nuxt - The Nuxt instance, passed by Nuxt.
 *
 * @example
 * ```ts
 * // nuxt.config.ts
 * export default defineNuxtConfig({
 *   modules: ['@hinano/bundler-plugin/nuxt'],
 *   hinano: { plugins: ['vue'] },
 * })
 * ```
 */
export default function hinanoNuxtModule(
  inlineOptions: HinanoBundlerOptions | undefined,
  nuxt: NuxtLike,
): void {
  const options = resolveOptions({ ...nuxt.options.hinano, ...inlineOptions })
  const command = nuxt.options.dev ? 'serve' : 'build'
  const mode = nuxt.options.dev ? 'development' : 'production'
  if (!isEnabled(options, { bundler: 'nuxt', command, mode })) return

  const baseURL = nuxt.options.app.baseURL ?? '/'
  if (servesLocalFiles(options)) {
    nuxt.options.nitro.publicAssets ??= []
    nuxt.options.nitro.publicAssets.push({
      dir: join(devtoolsDir(), 'dist'),
      baseURL: `/${options.path}`,
      maxAge: 0,
    })
  }

  nuxt.options.app.head.script ??= []
  nuxt.options.app.head.script.unshift({
    ...scriptAttributes(options, scriptUrl(options, baseURL)),
    tagPriority: 'critical',
  })
}

hinanoNuxtModule.meta = { name: '@hinano/bundler-plugin', configKey: 'hinano' }
hinanoNuxtModule.getMeta = () => Promise.resolve(hinanoNuxtModule.meta)
hinanoNuxtModule.getOptions = (inline?: HinanoBundlerOptions) => Promise.resolve(inline ?? {})
