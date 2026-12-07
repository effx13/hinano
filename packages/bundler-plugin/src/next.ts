import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { devtoolsFiles, scriptUrl, servesLocalFiles } from './files'
import { scriptAttributes } from './html'
import { isEnabled, resolveOptions } from './options'
import type { NoahBundlerOptions } from './options'

export type { NoahBundlerOptions } from './options'

type NextConfigObject = Record<string, unknown> & {
  basePath?: string
  env?: Record<string, string>
}
type NextConfigFunction = (
  phase: string,
  context: unknown,
) => NextConfigObject | Promise<NextConfigObject>

/** Options for {@link withNoah}. */
export interface NoahNextOptions extends NoahBundlerOptions {
  /**
   * The app's `public` directory. With `source: 'local'`, the noah files are copied into
   * `<publicDir>/<path>` while noah is enabled and removed again when it is not, so a
   * production build never ships them by accident.
   *
   * @default 'public' in the current working directory
   */
  publicDir?: string
}

const MARKER_FILE = '.noah'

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
    throw new Error(`[noah] ${dir} exists and was not created by noah. Set the \`path\` option.`)
  }
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  for (const file of devtoolsFiles()) cpSync(file.path, join(dir, file.name))
  writeFileSync(join(dir, MARKER_FILE), '')
  writeFileSync(join(dir, '.gitignore'), '*\n')
}

/**
 * Wraps a Next.js config so `<NoahScript />` from `@noah/bundler-plugin/next/script`
 * renders noah's script tag. Works with the App Router and the Pages Router, and with both
 * Turbopack and webpack, because it does not touch the bundler at all.
 *
 * While noah is enabled (by default only during `next dev`), the wrapper copies the noah
 * files into `public/__noah/` and passes the script attributes to `<NoahScript />` through
 * `env.NOAH_SCRIPT`. When it is disabled, `<NoahScript />` renders nothing and the copied
 * files are removed. The copied folder has its own `.gitignore`.
 *
 * @param config - Your Next.js config: an object, or a function of `phase`, sync or async.
 * @param options - When and how noah is added. See {@link NoahNextOptions}.
 * @returns A config function to export from `next.config.*`.
 *
 * @example
 * ```ts
 * // next.config.ts
 * import { withNoah } from '@noah/bundler-plugin/next'
 *
 * export default withNoah({ reactStrictMode: true }, { plugins: ['react'] })
 * ```
 *
 * ```tsx
 * // app/layout.tsx
 * import { NoahScript } from '@noah/bundler-plugin/next/script'
 *
 * export default function RootLayout({ children }: { children: React.ReactNode }) {
 *   return (
 *     <html lang="en">
 *       <head>
 *         <NoahScript />
 *       </head>
 *       <body>{children}</body>
 *     </html>
 *   )
 * }
 * ```
 */
export function withNoah(
  config: NextConfigObject | NextConfigFunction = {},
  options: NoahNextOptions = {},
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
      env: { ...base.env, NOAH_SCRIPT: attributes ? JSON.stringify(attributes) : '' },
    }
  }
}
