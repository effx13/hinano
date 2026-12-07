import { scriptUrl } from './files'
import { scriptAttributes, scriptTag } from './html'
import { isEnabled, resolveOptions } from './options'
import type { NoahBundlerOptions } from './options'
import { createVitePlugin } from './vite'

export type { NoahBundlerOptions } from './options'

interface AstroSetup {
  command: 'dev' | 'build' | 'preview' | 'sync'
  config: { base?: string }
  injectScript(stage: 'head-inline', content: string): void
  updateConfig(config: { vite: { plugins: unknown[] } }): void
}

/** The shape of an Astro integration, kept structural so `astro` stays optional. */
export interface AstroIntegrationLike {
  name: string
  hooks: { 'astro:config:setup': (setup: AstroSetup) => void }
}

/**
 * Astro integration that adds noah to every page, including static and server-rendered
 * pages and islands from any framework.
 *
 * A tiny inline script at the start of `<head>` writes noah's script tag, so noah loads
 * before any island hydrates. With `source: 'local'` the files are served by Astro's dev
 * server and emitted into the build when enabled.
 *
 * @param options - When and how noah is added. See {@link NoahBundlerOptions}.
 * @returns An Astro integration.
 *
 * @example
 * ```ts
 * // astro.config.mjs
 * import { defineConfig } from 'astro/config'
 * import react from '@astrojs/react'
 * import noah from '@noah/bundler-plugin/astro'
 *
 * export default defineConfig({
 *   integrations: [react(), noah({ plugins: ['react'] })],
 * })
 * ```
 */
export default function noah(options?: NoahBundlerOptions): AstroIntegrationLike {
  const resolved = resolveOptions(options)

  return {
    name: '@noah/bundler-plugin',
    hooks: {
      'astro:config:setup': ({ command, config, injectScript, updateConfig }) => {
        const serving = command === 'dev'
        const mode = serving ? 'development' : 'production'
        if (
          !isEnabled(resolved, { bundler: 'astro', command: serving ? 'serve' : 'build', mode })
        ) {
          return
        }

        const base = config.base ? `${config.base.replace(/\/$/, '')}/` : '/'
        updateConfig({
          vite: { plugins: [createVitePlugin({ ...resolved, enabled: true }, 'astro')] },
        })

        const tag = scriptTag(scriptAttributes(resolved, scriptUrl(resolved, base)))
        injectScript(
          'head-inline',
          `document.write(${JSON.stringify(tag).replace(/<\//g, '<\\/')})`,
        )
      },
    },
  }
}

export { noah }
