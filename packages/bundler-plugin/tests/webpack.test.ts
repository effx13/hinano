import { describe, expect, it, vi } from 'vitest'
import { HinanoWebpackPlugin } from '../src/webpack'
import type { CompilerLike } from '../src/webpack-like'

class RawSource {
  constructor(readonly value: string | Buffer) {}
  source() {
    return this.value
  }
}

function fakeCompiler(
  options: Partial<CompilerLike['options']> & {
    name?: string
    publicPath?: string
    watchMode?: boolean
  } = {},
) {
  const assets: Record<string, RawSource> = {
    'index.html': new RawSource('<html><head></head><body></body></html>'),
    'main.js': new RawSource('app'),
  }
  const infos: Record<string, Record<string, unknown> | undefined> = {}
  const stages: Array<[number, (assets: Record<string, RawSource>) => void]> = []
  const compilation = {
    outputOptions: { publicPath: options.publicPath ?? 'auto' },
    hooks: {
      processAssets: {
        tap: (opts: { stage: number }, fn: (a: Record<string, RawSource>) => void) =>
          stages.push([opts.stage, fn]),
      },
    },
    emitAsset: (name: string, source: RawSource, info?: Record<string, unknown>) => {
      assets[name] = source
      infos[name] = info
    },
    updateAsset: (name: string, source: RawSource) => (assets[name] = source),
    getAsset: (name: string) => assets[name],
  }
  let onCompilation: ((c: typeof compilation) => void) | undefined
  const compiler = {
    name: options.name,
    watchMode: options.watchMode,
    options: { mode: options.mode, target: options.target },
    webpack: {
      Compilation: { PROCESS_ASSETS_STAGE_ADDITIONAL: -2000, PROCESS_ASSETS_STAGE_SUMMARIZE: 1000 },
      sources: { RawSource },
    },
    hooks: {
      thisCompilation: {
        tap: (_: string, fn: (c: typeof compilation) => void) => (onCompilation = fn),
      },
    },
  }
  const run = () => {
    onCompilation?.(compilation)
    for (const [, fn] of stages.sort((a, b) => a[0] - b[0])) fn(assets)
    return assets
  }
  return { compiler: compiler as unknown as CompilerLike, run, infos }
}

describe('webpack plugin', () => {
  it('injects into html and emits files in development', () => {
    const { compiler, run, infos } = fakeCompiler({ mode: 'development', publicPath: '/app/' })
    new HinanoWebpackPlugin({ open: true }).apply(compiler)
    const assets = run()
    expect(String(assets['index.html']!.source())).toContain(
      '<head><script src="/app/__hinano/hinano.js" data-hinano-injected data-open="true">',
    )
    expect(Object.keys(assets)).toContain('__hinano/hinano.js')
    expect(infos['__hinano/hinano-ui.js']).toMatchObject({ minimized: true })
  })

  it('does nothing in production by default', () => {
    const { compiler, run } = fakeCompiler({ mode: 'production' })
    new HinanoWebpackPlugin().apply(compiler)
    const assets = run()
    expect(String(assets['index.html']!.source())).not.toContain('hinano')
    expect(Object.keys(assets)).toEqual(['index.html', 'main.js'])
  })

  it('treats a one-off development build as a build', () => {
    const { compiler, run } = fakeCompiler({ mode: 'development', watchMode: false })
    new HinanoWebpackPlugin().apply(compiler)
    const assets = run()
    expect(String(assets['index.html']!.source())).not.toContain('hinano')
    expect(Object.keys(assets)).toEqual(['index.html', 'main.js'])
  })

  it('is on while watching, whatever the mode', () => {
    for (const mode of ['development', 'production', undefined]) {
      const { compiler, run } = fakeCompiler({ mode, watchMode: true })
      new HinanoWebpackPlugin().apply(compiler)
      expect(String(run()['index.html']!.source())).toContain('__hinano/hinano.js')
    }
  })

  it('is on under webpack serve before the compiler reports watching', () => {
    vi.stubEnv('WEBPACK_SERVE', 'true')
    const { compiler, run } = fakeCompiler({ mode: 'development', watchMode: false })
    new HinanoWebpackPlugin().apply(compiler)
    expect(String(run()['index.html']!.source())).toContain('__hinano/hinano.js')
    vi.unstubAllEnvs()
  })

  it('reports the command to an enabled function', () => {
    const seen: string[] = []
    for (const watchMode of [true, false, undefined]) {
      const { compiler, run } = fakeCompiler({ mode: 'development', watchMode })
      new HinanoWebpackPlugin({
        enabled: ({ command }) => {
          seen.push(command)
          return false
        },
      }).apply(compiler)
      run()
    }
    expect(seen).toEqual(['serve', 'build', 'serve'])
  })

  it('skips server compilations', () => {
    for (const options of [{ target: 'node' }, { name: 'server' }]) {
      const { compiler, run } = fakeCompiler({ mode: 'development', ...options })
      new HinanoWebpackPlugin().apply(compiler)
      expect(String(run()['index.html']!.source())).not.toContain('hinano')
    }
  })
})
