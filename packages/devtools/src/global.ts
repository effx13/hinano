import { createAgent } from '@noah/agent'
import type { Agent } from '@noah/agent'
import { createNoah, installEarlyHooks, scriptBase } from '@noah/core'
import type { NoahInstance, NoahOptions } from '@noah/core'
import { agentDomains, defaultPlugins } from './preset'

export { definePlugin, registerPlugin } from '@noah/plugin-kit'

/** Version of the loaded noah bundle, available as `Noah.version`. */
export const version: string = __NOAH_VERSION__

interface GlobalState {
  instance?: NoahInstance
  agent: Agent
  plugins: ReturnType<typeof defaultPlugins>
}

const KEY = '__NOAH__'
const host = globalThis as unknown as Record<typeof KEY, GlobalState | undefined>

const script = document.currentScript
const base = scriptBase(script)
const nonce = (script as HTMLScriptElement | null)?.nonce || undefined
const dataset = script instanceof HTMLScriptElement ? script.dataset : {}

// Capture console output, errors and requests from the moment the script runs.
function boot(): GlobalState {
  if (dataset.hooks !== 'false') installEarlyHooks()
  const plugins = defaultPlugins()
  return { agent: createAgent({ domains: agentDomains(plugins) }), plugins }
}

const state = host[KEY] ?? (host[KEY] = boot())

/**
 * Creates the devtools on first use and returns the instance, available as `Noah.init()`.
 * Calling it again returns the same instance and ignores the new options.
 *
 * The script-tag bundle calls it automatically when it loads unless the script tag has
 * `data-auto="false"`. Other attributes it reads: `data-open="true"` opens the window right
 * away, `data-plugins="react,tanstack-query"` loads bundled integrations, and
 * `data-hooks="false"` skips the early framework hooks, and `data-theme` (`light`, `dark` or
 * `system`) sets the initial theme. The nonce of the script tag is used
 * for everything noah injects.
 *
 * Console output, errors and requests are captured from the moment the bundle runs, even
 * before `init` is called.
 *
 * @param options - The same options as `init` from `@noah/devtools`. The default panels are
 * always included and `plugins` are added after them.
 * @returns The running instance.
 *
 * @example
 * <script src="https://cdn.jsdelivr.net/npm/@noah/devtools/dist/noah.js" data-auto="false"></script>
 * <script>
 *   if (location.search.includes('debug')) Noah.init({ defaultOpen: true })
 * </script>
 *
 * @example
 * Noah.init().load('react')
 */
export function init(options: NoahOptions = {}): NoahInstance {
  if (state.instance) return state.instance

  state.instance = createNoah(version, {
    manifests: __NOAH_BUILTIN_PLUGINS__,
    pluginBaseUrl: base && `${base}plugins/`,
    nonce,
    hooks: false,
    ...options,
    agent: state.agent,
    plugins: state.plugins.concat(options.plugins ?? []),
  })

  return state.instance
}

/**
 * Removes the devtools UI and runs every plugin's cleanups, available as `Noah.destroy()`.
 * Console and network capture keep running, so a later `Noah.init()` shows everything that
 * happened in between.
 */
export function destroy(): void {
  state.instance?.destroy()
  state.instance = undefined
  state.plugins = defaultPlugins()
}

/**
 * Returns the current instance, available as `Noah.get()`, or `undefined` when the
 * devtools have not been created or were destroyed.
 */
export function get(): NoahInstance | undefined {
  return state.instance
}

if (state.instance) {
  state.instance.show()
} else if (dataset.auto !== 'false') {
  const theme = dataset.theme
  const instance = init({
    defaultOpen: dataset.open === 'true' ? true : undefined,
    theme: theme === 'light' || theme === 'dark' || theme === 'system' ? theme : undefined,
  })
  dataset.plugins?.split(',').forEach((id) => {
    instance.load(id.trim()).catch(() => undefined)
  })
}
