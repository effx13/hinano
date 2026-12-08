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
   * `serve` for a dev server and `build` for a one-off build. Rollup has no dev server of its
   * own, so it reports `serve` in watch mode (`rollup -w`) and `build` otherwise.
   *
   * webpack and Rspack report `serve` when the compiler runs in watch mode (`webpack serve`,
   * `rspack serve`, Rsbuild's dev server, dev middleware, `--watch`) or `WEBPACK_SERVE=true`
   * is set, and otherwise `build`, also for a one-off `mode: 'development'` build. Only a
   * compiler that does not say whether it is watching falls back to `serve` for
   * `mode: 'development'`.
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
   * - `'dev'` adds it while a dev server or watcher runs (`vite`, `webpack serve`,
   *   `rspack serve`, `rsbuild dev`, `rollup -w`, `next dev`, `nuxt dev`, `astro dev`), which is when
   *   {@link EnabledContext.command} is `serve`, and leaves every one-off build untouched,
   *   including a webpack or Rspack build with `mode: 'development'`.
   * - `true` or `false` force it on or off for every command.
   * - A function decides per build; it receives the bundler, command and mode.
   *
   * The `HINANO` environment variable overrides this option: `HINANO=true` (or `1`) turns
   * hinano on and `HINANO=false` (or `0`) turns it off, which lets one developer opt in or out
   * without changing the shared config, for example `HINANO=true pnpm build` for a staging
   * build.
   *
   * @remarks
   * `HINANO` is read from `process.env` of the build process only. Next.js and Nuxt load
   * `.env` files into `process.env` before the config runs, so `HINANO=true` in `.env.local`
   * works there. Vite, Astro, webpack, Rspack, Rsbuild and Rollup do not: Vite and Astro
   * expose `.env` files to the app as `import.meta.env` without touching `process.env`, and
   * the others read no `.env` file at all. With those, set the variable in the shell or the
   * npm script, or load the file yourself (`node --env-file=.env.local`, `dotenv`).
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
   * Default theme, used until the user picks one in Settings. The user's choice is stored in
   * `localStorage` per origin and always wins over this option; this option never overwrites
   * it.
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
