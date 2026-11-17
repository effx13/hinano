import type { NoahPlugin } from './contract'

export interface PluginQueue {
  push(...plugins: NoahPlugin[]): number
}

/** Global key of the queue that script-tag plugins push themselves onto. */
export const PLUGIN_QUEUE_KEY = '__NOAH_PLUGINS__'

/** Global key of the registry that holds early framework hooks. */
export const HOOKS_KEY = '__NOAH_HOOKS__'

type QueueHost = Record<typeof PLUGIN_QUEUE_KEY, PluginQueue | NoahPlugin[] | undefined>

/** Returns the global plugin queue, creating it when noah has not loaded yet. */
export function pluginQueue(): PluginQueue {
  const host = globalThis as unknown as QueueHost

  return host[PLUGIN_QUEUE_KEY] || (host[PLUGIN_QUEUE_KEY] = [])
}

/**
 * Hands a plugin to noah from a script-tag bundle. Works whether noah loads
 * before or after the plugin.
 */
export function registerPlugin(plugin: NoahPlugin): void {
  pluginQueue().push(plugin)
}

/** Returns an early framework hook installed by noah, such as `react` or `vue`. */
export function getHook<T = unknown>(id: string): T | undefined {
  const host = globalThis as unknown as Record<string, Record<string, unknown> | undefined>

  return host[HOOKS_KEY]?.[id] as T | undefined
}
