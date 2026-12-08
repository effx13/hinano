import { copyFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'
import { devtoolsFiles, scriptUrl, serveDevtoolsFiles, servesLocalFiles } from './files'
import { scriptAttributes, scriptTag } from './html'
import { isEnabled, resolveOptions } from './options'
import type { HinanoBundlerOptions } from './options'

export type { HinanoBundlerOptions } from './options'

interface AstroSetup {
  command: 'dev' | 'build' | 'preview' | 'sync'
  config: { base?: string }
  updateConfig(config: { vite: { plugins: unknown[] } }): void
  addMiddleware(middleware: { entrypoint: string; order: 'pre' | 'post' }): void
}

/** The shape of an Astro integration, kept structural so `astro` stays optional. */
export interface AstroIntegrationLike {
  name: string
  hooks: {
    'astro:config:setup': (setup: AstroSetup) => void
    'astro:build:done': (done: { dir: URL }) => void
  }
}

const MIDDLEWARE = 'virtual:hinano/astro-middleware'
const RESOLVED_MIDDLEWARE = `\0${MIDDLEWARE}`

function astroVitePlugin(tag: string, prefix: string | undefined): Plugin {
  return {
    name: 'hinano:astro',
    resolveId(id) {
      return id === MIDDLEWARE ? RESOLVED_MIDDLEWARE : undefined
    },
    load(id) {
      if (id !== RESOLVED_MIDDLEWARE) return undefined
      return [
        `import { createHinanoMiddleware } from '@hinano/bundler-plugin/astro-middleware'`,
        `export const onRequest = createHinanoMiddleware(${JSON.stringify(tag)})`,
      ].join('\n')
    },
    configureServer(server) {
      if (prefix) serveDevtoolsFiles(server.middlewares, prefix)
    },
  }
}

/**
 * Astro integration that adds hinano to every page: static and prerendered pages, pages
 * rendered on demand, and islands from any framework.
 *
 * A middleware puts hinano's `<script>` first in `<head>` of every HTML response, so hinano
 * loads before any island hydrates. With `source: 'local'` the files are served by Astro's
 * dev server, and `astro build` copies them into the client output when hinano is enabled.
 * With the default `enabled: 'dev'` nothing is added to `astro build`.
 *
 * @param options - When and how hinano is added. See {@link HinanoBundlerOptions}.
 * @returns An Astro integration.
 *
 * @example
 * ```ts
 * // astro.config.mjs
 * import { defineConfig } from 'astro/config'
 * import react from '@astrojs/react'
 * import hinano from '@hinano/bundler-plugin/astro'
 *
 * export default defineConfig({
 *   integrations: [react(), hinano({ plugins: ['react'] })],
 * })
 * ```
 */
export default function hinano(options?: HinanoBundlerOptions): AstroIntegrationLike {
  const resolved = resolveOptions(options)
  let copyFiles = false

  return {
    name: '@hinano/bundler-plugin',
    hooks: {
      'astro:config:setup': ({ command, config, updateConfig, addMiddleware }) => {
        const serving = command === 'dev'
        const mode = serving ? 'development' : 'production'
        if (
          !isEnabled(resolved, { bundler: 'astro', command: serving ? 'serve' : 'build', mode })
        ) {
          return
        }

        const base = config.base ? `${config.base.replace(/\/$/, '')}/` : '/'
        const tag = scriptTag(scriptAttributes(resolved, scriptUrl(resolved, base)))
        const local = servesLocalFiles(resolved)
        copyFiles = local && command === 'build'
        updateConfig({
          vite: {
            plugins: [
              astroVitePlugin(tag, local && serving ? `${base}${resolved.path}` : undefined),
            ],
          },
        })
        addMiddleware({ entrypoint: MIDDLEWARE, order: 'pre' })
      },

      'astro:build:done': ({ dir }) => {
        if (!copyFiles) return
        const root = join(fileURLToPath(dir), resolved.path)
        for (const file of devtoolsFiles()) {
          const target = join(root, file.name)
          mkdirSync(dirname(target), { recursive: true })
          copyFileSync(file.path, target)
        }
      },
    },
  }
}

export { hinano }
