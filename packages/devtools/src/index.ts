import { createAgent } from '@noah/agent'
import { createNoah } from '@noah/core'
import type { NoahInstance, NoahOptions } from '@noah/core'
import { agentDomains, defaultPlugins } from './preset'

export { createNoah, installEarlyHooks } from '@noah/core'
export type { NoahInstance, NoahOptions } from '@noah/core'
export { definePlugin, registerPlugin } from '@noah/plugin-kit'
export type { NoahPlugin, PluginContext, PluginManifest } from '@noah/plugin-kit'
export * from './preset'

/** Version of the noah devtools bundle. */
export const version: string = __NOAH_VERSION__

let instance: NoahInstance | undefined

export interface InitOptions extends NoahOptions {
  /** Set to `false` to start without the default panels. */
  defaults?: boolean
}

/**
 * Starts noah with the default panels. Call it as early as possible so logs,
 * errors and requests from page startup are captured. Calling it again returns
 * the same instance.
 *
 * @example
 * import { init } from '@noah/devtools'
 *
 * if (import.meta.env.DEV) init()
 */
export function init(options: InitOptions = {}): NoahInstance {
  if (instance) return instance

  const { defaults = true, plugins = [], ...rest } = options
  const all = (defaults ? defaultPlugins() : []).concat(plugins)
  const agent = rest.agent ?? createAgent({ domains: agentDomains(all) })

  instance = createNoah(version, { ...rest, agent, plugins: all })
  return instance
}

/** Tears down the instance created by {@link init}. */
export function destroy(): void {
  instance?.destroy()
  instance = undefined
}

/** Returns the instance created by {@link init}, if any. */
export function get(): NoahInstance | undefined {
  return instance
}
