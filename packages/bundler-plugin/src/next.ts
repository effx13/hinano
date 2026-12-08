import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { devtoolsFiles, scriptUrl, servesLocalFiles } from './files'
import { scriptAttributes } from './html'
import { isEnabled, resolveOptions } from './options'
import type { HinanoBundlerOptions } from './options'

export type { HinanoBundlerOptions } from './options'

type NextConfigObject = Record<string, unknown> & {
  basePath?: string
  env?: Record<string, string>
}
type NextConfigFunction = (
  phase: string,
  context: unknown,
) => NextConfigObject | Promise<NextConfigObject>

/** Options for {@link withHinano}. */
export interface HinanoNextOptions extends HinanoBundlerOptions {
  /**
   * The app's `public` directory. With `source: 'local'`, the hinano files are copied into
   * `<publicDir>/<path>` while hinano is enabled and removed again when it is not, so a
   * production build never ships them by accident.
   *
   * @default 'public' in the current working directory
   */
  publicDir?: string
}

const MARKER_FILE = '.hinano'

/**
 * Phases that decide what the app serves. `next start`, `next export` and the test phase
 * reuse the output of `next build`, so they must leave the copied files alone.
 */
const SYNC_PHASES = new Set(['phase-development-server', 'phase-production-build'])

function syncPublicFiles(dir: string, enabled: boolean) {
  const owned = existsSync(join(dir, MARKER_FILE))
  if (!enabled) {
    if (owned) rmSync(dir, { recursive: true, force: true })
    return
  }
  if (existsSync(dir) && !owned) {
    throw new Error(
      `[hinano] ${dir} exists and was not created by hinano. Set the \`path\` option.`,
    )
  }
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  for (const file of devtoolsFiles()) cpSync(file.path, join(dir, file.name))
  writeFileSync(join(dir, MARKER_FILE), '')
  writeFileSync(join(dir, '.gitignore'), '*\n')
}

/**
 * Wraps a Next.js config so `<HinanoScript />` from `@hinano/bundler-plugin/next/script`
 * renders hinano's script tag. Works with the App Router and the Pages Router, and with both
 * Turbopack and webpack, because it does not touch the bundler at all.
 *
 * While hinano is enabled (by default only during `next dev`), the wrapper copies the hinano
 * files into `public/__hinano/` and passes the script attributes to `<HinanoScript />` through
 * `env.HINANO_SCRIPT`. When it is disabled, `<HinanoScript />` renders nothing and the copied
 * files are removed. The copied folder has its own `.gitignore`.
 *
 * @param config - Your Next.js config: an object, or a function of `phase`, sync or async.
 * @param options - When and how hinano is added. See {@link HinanoNextOptions}.
 * @returns A config function to export from `next.config.*`.
 *
 * @example
 * ```ts
 * // next.config.ts
 * import { withHinano } from '@hinano/bundler-plugin/next'
 *
 * export default withHinano({ reactStrictMode: true }, { plugins: ['react'] })
 * ```
 *
 * ```tsx
 * // app/layout.tsx
 * import { HinanoScript } from '@hinano/bundler-plugin/next/script'
 *
 * export default function RootLayout({ children }: { children: React.ReactNode }) {
 *   return (
 *     <html lang="en">
 *       <head>
 *         <HinanoScript />
 *       </head>
 *       <body>{children}</body>
 *     </html>
 *   )
 * }
 * ```
 */
export function withHinano(
  config: NextConfigObject | NextConfigFunction = {},
  options: HinanoNextOptions = {},
): NextConfigFunction {
  const resolved = resolveOptions(options)

  return async (phase, context) => {
    const base = typeof config === 'function' ? await config(phase, context) : config
    const command = phase === 'phase-development-server' ? 'serve' : 'build'
    const mode = command === 'serve' ? 'development' : 'production'
    const enabled = isEnabled(resolved, { bundler: 'next', command, mode })

    if (servesLocalFiles(resolved) && SYNC_PHASES.has(phase)) {
      const publicDir = options.publicDir ?? join(process.cwd(), 'public')
      syncPublicFiles(join(publicDir, resolved.path), enabled)
    }

    const basePath = base.basePath ? `${base.basePath.replace(/\/$/, '')}/` : '/'
    const attributes = enabled
      ? scriptAttributes(resolved, scriptUrl(resolved, basePath))
      : undefined
    return {
      ...base,
      env: { ...base.env, HINANO_SCRIPT: attributes ? JSON.stringify(attributes) : '' },
    }
  }
}
