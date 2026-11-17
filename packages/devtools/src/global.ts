import { createAgent } from '@noah/agent'
import type { Agent } from '@noah/agent'
import { createNoah, installEarlyHooks, scriptBase } from '@noah/core'
import type { NoahInstance, NoahOptions } from '@noah/core'
import { agentDomains, defaultPlugins } from './preset'

export { definePlugin, registerPlugin } from '@noah/plugin-kit'

/** Version of the noah devtools bundle. */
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

/** Opens the devtools, creating them on first use. Calling it again returns the same instance. */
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

/** Removes the devtools UI. Console and network capture keep running. */
export function destroy(): void {
  state.instance?.destroy()
  state.instance = undefined
  state.plugins = defaultPlugins()
}

/** Returns the current instance, if the devtools have been created. */
export function get(): NoahInstance | undefined {
  return state.instance
}

if (state.instance) {
  state.instance.show()
} else if (dataset.auto !== 'false') {
  const instance = init({ defaultOpen: dataset.open === 'true' ? true : undefined })
  dataset.plugins?.split(',').forEach((id) => {
    instance.load(id.trim()).catch(() => undefined)
  })
}
