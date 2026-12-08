import { readFileSync } from 'node:fs'
import { posix } from 'node:path'
import { devtoolsFiles, scriptUrl, servesLocalFiles } from './files'
import { injectIntoHtml, scriptAttributes, scriptTag } from './html'
import { isEnabled, resolveOptions } from './options'
import type { HinanoBundlerOptions, ResolvedOptions } from './options'

interface Source {
  source(): string | Buffer
}

interface Compilation {
  outputOptions: { publicPath?: unknown }
  hooks: {
    processAssets: {
      tap(
        options: { name: string; stage: number },
        callback: (assets: Record<string, Source>) => void,
      ): void
    }
  }
  emitAsset(file: string, source: Source, info?: Record<string, unknown>): void
  updateAsset(file: string, source: Source): void
  getAsset(file: string): unknown
}

export interface CompilerLike {
  name?: string
  watchMode?: boolean
  options: { mode?: string; target?: unknown }
  webpack: {
    Compilation: { PROCESS_ASSETS_STAGE_ADDITIONAL: number; PROCESS_ASSETS_STAGE_SUMMARIZE: number }
    sources: { RawSource: new (source: string | Buffer) => Source }
  }
  rspack?: unknown
  hooks: {
    thisCompilation: { tap(name: string, callback: (compilation: Compilation) => void): void }
  }
}

const NAME = 'HinanoPlugin'
const SERVER_COMPILERS = new Set(['server', 'edge-server'])

const PREBUILT = { minimized: true, development: true }

function targetsBrowser(compiler: CompilerLike): boolean {
  if (compiler.name && SERVER_COMPILERS.has(compiler.name)) return false
  const { target } = compiler.options
  const targets = Array.isArray(target) ? target : [target]
  return !targets.some(
    (value) => typeof value === 'string' && /node|electron-main|electron-preload/.test(value),
  )
}

function baseFor(compilation: Compilation, htmlFile: string): string {
  const { publicPath } = compilation.outputOptions
  if (typeof publicPath === 'string' && publicPath !== 'auto' && publicPath !== '') {
    return publicPath.endsWith('/') ? publicPath : `${publicPath}/`
  }
  const depth = posix.dirname(htmlFile.replace(/\\/g, '/'))
  return depth === '.' ? './' : `${posix.relative(depth, '.')}/`
}

/**
 * The plugin class behind the webpack and Rspack integrations. Both bundlers share the
 * compiler API it relies on.
 *
 * @remarks
 * A compilation counts as a dev server (`command: 'serve'`, which is what `enabled: 'dev'`
 * checks) when the compiler is in watch mode, which covers webpack-dev-server,
 * `rspack serve`, Rsbuild's dev server, dev middleware and `--watch`, or when webpack-cli's
 * `serve` command set `WEBPACK_SERVE=true`. A one-off build is `command: 'build'` whatever
 * its `mode`. Only a compiler without a boolean `watchMode` falls back to treating
 * `mode: 'development'` as a dev server.
 */
export class HinanoWebpackLikePlugin {
  readonly #options: ResolvedOptions
  readonly #bundler: 'webpack' | 'rspack'

  constructor(options: HinanoBundlerOptions | undefined, bundler: 'webpack' | 'rspack') {
    this.#options = resolveOptions(options)
    this.#bundler = bundler
  }

  apply(compiler: CompilerLike): void {
    if (!targetsBrowser(compiler)) return

    const options = this.#options
    const { RawSource } = compiler.webpack.sources
    const { PROCESS_ASSETS_STAGE_ADDITIONAL, PROCESS_ASSETS_STAGE_SUMMARIZE } =
      compiler.webpack.Compilation
    const bundler = compiler.rspack ? 'rspack' : this.#bundler

    compiler.hooks.thisCompilation.tap(NAME, (compilation) => {
      const mode = compiler.options.mode ?? process.env.NODE_ENV ?? 'production'
      const serving =
        process.env.WEBPACK_SERVE === 'true' ||
        (typeof compiler.watchMode === 'boolean' ? compiler.watchMode : mode === 'development')
      if (!isEnabled(options, { bundler, command: serving ? 'serve' : 'build', mode })) return

      if (servesLocalFiles(options)) {
        compilation.hooks.processAssets.tap(
          { name: NAME, stage: PROCESS_ASSETS_STAGE_ADDITIONAL },
          () => {
            for (const file of devtoolsFiles()) {
              const name = `${options.path}${file.name}`
              if (!compilation.getAsset(name)) {
                compilation.emitAsset(name, new RawSource(readFileSync(file.path)), PREBUILT)
              }
            }
          },
        )
      }

      compilation.hooks.processAssets.tap(
        { name: NAME, stage: PROCESS_ASSETS_STAGE_SUMMARIZE },
        (assets) => {
          for (const [name, asset] of Object.entries(assets)) {
            if (!name.endsWith('.html')) continue
            const html = asset.source().toString()
            const src = scriptUrl(options, baseFor(compilation, name))
            const next = injectIntoHtml(html, scriptTag(scriptAttributes(options, src)))
            if (next !== html) compilation.updateAsset(name, new RawSource(next))
          }
        },
      )
    })
  }
}
