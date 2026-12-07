import { join } from 'node:path'
import { devtoolsDir, scriptUrl, servesLocalFiles } from './files'
import { scriptAttributes } from './html'
import { isEnabled, resolveOptions } from './options'
import type { NoahBundlerOptions } from './options'

export type { NoahBundlerOptions } from './options'

interface NuxtLike {
  options: {
    dev: boolean
    noah?: NoahBundlerOptions
    app: { baseURL?: string; head: { script?: Array<Record<string, unknown>> } }
    nitro: { publicAssets?: Array<{ dir: string; baseURL: string; maxAge?: number }> }
  }
}

/**
 * Nuxt 3 and 4 module that adds noah to every page, in development and, when enabled, in
 * production too. Options come from the module tuple or the `noah` key of `nuxt.config`.
 *
 * The script is added through `app.head` with critical priority, so it is the first
 * script in `<head>` of server-rendered and prerendered pages. With `source: 'local'` the
 * noah files are served by Nitro under `/__noah/`.
 *
 * @param inlineOptions - Options from the `modules` tuple. Merged over the `noah` key.
 * @param nuxt - The Nuxt instance, passed by Nuxt.
 *
 * @example
 * ```ts
 * // nuxt.config.ts
 * export default defineNuxtConfig({
 *   modules: ['@noah/bundler-plugin/nuxt'],
 *   noah: { plugins: ['vue'] },
 * })
 * ```
 */
export default function noahNuxtModule(
  inlineOptions: NoahBundlerOptions | undefined,
  nuxt: NuxtLike,
): void {
  const options = resolveOptions({ ...nuxt.options.noah, ...inlineOptions })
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

noahNuxtModule.meta = { name: '@noah/bundler-plugin', configKey: 'noah' }
noahNuxtModule.getMeta = () => Promise.resolve(noahNuxtModule.meta)
noahNuxtModule.getOptions = (inline?: NoahBundlerOptions) => Promise.resolve(inline ?? {})
