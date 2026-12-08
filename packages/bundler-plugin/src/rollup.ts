import { readFileSync } from 'node:fs'
import { posix } from 'node:path'
import { devtoolsFiles, scriptUrl, servesLocalFiles } from './files'
import { injectIntoHtml, scriptAttributes, scriptTag } from './html'
import { isEnabled, resolveOptions } from './options'
import type { HinanoBundlerOptions } from './options'

export type { HinanoBundlerOptions } from './options'

interface OutputAsset {
  type: 'asset'
  fileName: string
  source: string | Uint8Array
}

interface RollupContext {
  meta: { watchMode?: boolean }
  emitFile(file: { type: 'asset'; fileName: string; source: string | Uint8Array }): string
}

/** The shape of a Rollup plugin, kept structural so `rollup` stays optional. */
export interface RollupPluginLike {
  name: string
  generateBundle(
    this: RollupContext,
    options: unknown,
    bundle: Record<string, OutputAsset | { type: 'chunk' }>,
  ): void
}

/**
 * Adds hinano to a Rollup or Rolldown build that emits HTML, for example through
 * `@rollup/plugin-html`. The plugin emits the hinano files and adds a `<script>` to the start
 * of `<head>` of every HTML asset in the bundle.
 *
 * Rollup has no dev server, so the default `enabled: 'dev'` means watch mode (`rollup -w`).
 * Builds without HTML get the files but no script tag; add it yourself with
 * {@link hinanoScriptTag} from `@hinano/bundler-plugin`.
 *
 * @param options - When and how hinano is added. See {@link HinanoBundlerOptions}.
 * @returns A Rollup plugin, also accepted by Rolldown.
 *
 * @example
 * ```js
 * // rollup.config.mjs
 * import html from '@rollup/plugin-html'
 * import hinano from '@hinano/bundler-plugin/rollup'
 *
 * export default {
 *   input: 'src/main.js',
 *   output: { dir: 'dist' },
 *   plugins: [html(), hinano({ enabled: process.env.NODE_ENV !== 'production' })],
 * }
 * ```
 */
export default function hinano(options?: HinanoBundlerOptions): RollupPluginLike {
  const resolved = resolveOptions(options)

  return {
    name: 'hinano',
    generateBundle(_output, bundle) {
      const command = this.meta.watchMode ? 'serve' : 'build'
      const mode = process.env.NODE_ENV ?? (command === 'serve' ? 'development' : 'production')
      if (!isEnabled(resolved, { bundler: 'rollup', command, mode })) return

      if (servesLocalFiles(resolved)) {
        for (const file of devtoolsFiles()) {
          this.emitFile({
            type: 'asset',
            fileName: `${resolved.path}${file.name}`,
            source: readFileSync(file.path),
          })
        }
      }

      for (const asset of Object.values(bundle)) {
        if (asset.type !== 'asset' || !asset.fileName.endsWith('.html')) continue
        const dir = posix.dirname(asset.fileName)
        const base = dir === '.' ? './' : `${posix.relative(dir, '.')}/`
        const tag = scriptTag(scriptAttributes(resolved, scriptUrl(resolved, base)))
        asset.source = injectIntoHtml(
          String(asset.source instanceof Uint8Array ? Buffer.from(asset.source) : asset.source),
          tag,
        )
      }
    },
  }
}

export { hinano }
