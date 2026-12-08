/**
 * The build tool a hinano integration is running in. Passed to an {@link HinanoBundlerOptions.enabled}
 * function so one shared options object can make different decisions per tool.
 */
export type Bundler = 'vite' | 'webpack' | 'rspack' | 'rollup' | 'next' | 'nuxt' | 'astro'

/**
 * What the build tool is doing when it asks whether hinano should be added.
 */
export interface EnabledContext {
  /** The build tool that is asking. */
  bundler: Bundler
  /**
   * `serve` for a dev server and `build` for a production or preview build. Tools without a
   * dev server of their own (Rollup) always report `build`.
   */
  command: 'serve' | 'build'
  /**
   * The mode the tool runs in, such as `development` or `production`. Vite reports its
   * `--mode`, webpack and Rspack their `mode` option, the others `process.env.NODE_ENV`.
   */
  mode: string
}

/**
 * Options shared by every hinano bundler integration.
 *
 * Every integration injects a single classic `<script>` at the very start of `<head>`, so
 * hinano boots before any of the app's code. That ordering matters: console capture, network
 * capture and the framework hooks (React, TanStack and so on) only see what happens after
 * hinano runs.
 *
 * @example
 * ```ts
 * // vite.config.ts
 * import hinano from '@hinano/bundler-plugin/vite'
 *
 * export default defineConfig({
 *   plugins: [
 *     hinano({
 *       plugins: ['react', 'tanstack-query'],
 *       enabled: ({ mode }) => mode !== 'production',
 *     }),
 *   ],
 * })
 * ```
 */
export interface HinanoBundlerOptions {
  /**
   * Whether hinano is added to the app.
   *
   * - `'dev'` adds it while a dev server runs (`vite`, `webpack serve`, `next dev`, ...) and
   *   leaves production builds untouched.
   * - `true` or `false` force it on or off for every command.
   * - A function decides per build; it receives the bundler, command and mode.
   *
   * The `HINANO` environment variable overrides this option: `HINANO=true` turns hinano on and
   * `HINANO=false` turns it off, which lets one developer opt in or out without changing the
   * shared config, for example from `.env.local` or `HINANO=true pnpm build` for a staging build.
   *
   * @default 'dev'
   */
  enabled?: boolean | 'dev' | ((context: EnabledContext) => boolean)

  /**
   * Where the browser loads hinano from.
   *
   * - `'local'` serves the files of the installed `@hinano/devtools` package from the app's own
   *   origin under {@link HinanoBundlerOptions.path}. This works offline, matches the installed
   *   version exactly and passes a `script-src 'self'` CSP. Production builds emit the files
   *   next to the app's other assets.
   * - `'cdn'` loads the same version from jsDelivr, so nothing is emitted.
   * - Any other string is used as the script URL as is. Plugins load from the same directory,
   *   under `plugins/`.
   *
   * @default 'local'
   */
  source?: 'local' | 'cdn' | (string & {})

  /**
   * Public path the local files are served from, relative to the app's base URL.
   * Change it only if it collides with a route of the app.
   *
   * @default '__hinano/'
   */
  path?: string

  /**
   * Bundled plugins to load as soon as hinano starts, by id. Without this, framework plugins
   * load when picked in Settings › Integrations.
   *
   * @example ['react', 'tanstack-query', 'tanstack-router']
   */
  plugins?: string[]

  /**
   * Opens the panel as soon as the page loads instead of showing only the launcher button.
   *
   * @default false
   */
  open?: boolean

  /**
   * Initial theme. A theme picked in Settings is remembered per origin and takes precedence.
   *
   * @default 'system'
   */
  theme?: 'light' | 'dark' | 'system'

  /**
   * Installs the early framework hooks (React DevTools hook and friends) before the app
   * boots. Turn it off only if the app ships its own devtools hook and hinano's interferes.
   *
   * @default true
   */
  hooks?: boolean

  /**
   * CSP nonce added to the injected script tag. hinano reuses it for every script and style it
   * adds afterwards. Not needed with `source: 'local'` and a `script-src 'self'` policy.
   */
  nonce?: string
}

export interface ResolvedOptions {
  source: string
  path: string
  plugins: string[]
  open: boolean
  theme?: 'light' | 'dark' | 'system'
  hooks: boolean
  nonce?: string
  enabled: NonNullable<HinanoBundlerOptions['enabled']>
}

export function resolveOptions(options: HinanoBundlerOptions = {}): ResolvedOptions {
  const path = (options.path ?? '__hinano/').replace(/^\/+/, '')
  return {
    source: options.source ?? 'local',
    path: path.endsWith('/') ? path : `${path}/`,
    plugins: options.plugins ?? [],
    open: options.open ?? false,
    theme: options.theme,
    hooks: options.hooks ?? true,
    nonce: options.nonce,
    enabled: options.enabled ?? 'dev',
  }
}

export function isEnabled(
  options: ResolvedOptions,
  context: EnabledContext,
  env: Record<string, string | undefined> = process.env,
): boolean {
  const flag = env.HINANO?.toLowerCase()
  if (flag === 'true' || flag === '1') return true
  if (flag === 'false' || flag === '0') return false

  const { enabled } = options
  if (typeof enabled === 'function') return enabled(context)
  if (enabled === 'dev') return context.command === 'serve'
  return enabled
}
