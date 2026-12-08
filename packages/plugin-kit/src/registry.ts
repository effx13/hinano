import type { HinanoPlugin } from './contract'

/**
 * The global queue plugins are handed to hinano through. Before hinano starts it is a plain
 * array; once hinano starts, it drains the array and replaces it with an object whose `push`
 * adds each plugin immediately.
 *
 * @see {@link registerPlugin}
 */
export interface PluginQueue {
  /**
   * Queues plugins, or adds them right away once hinano is running.
   *
   * @param plugins - Plugins to hand over.
   * @returns The new queue length before hinano starts, or the total number of loaded plugins
   * after.
   */
  push(...plugins: HinanoPlugin[]): number
}

/**
 * Global key (`window.__HINANO_PLUGINS__`) of the queue that script-tag plugins push themselves
 * onto. Prefer {@link registerPlugin} over touching it directly.
 */
export const PLUGIN_QUEUE_KEY = '__HINANO_PLUGINS__'

/**
 * Global key (`window.__HINANO_HOOKS__`) of the registry that holds early framework hooks,
 * keyed by hook id. Prefer {@link getHook} over touching it directly.
 */
export const HOOKS_KEY = '__HINANO_HOOKS__'

type QueueHost = Record<typeof PLUGIN_QUEUE_KEY, PluginQueue | HinanoPlugin[] | undefined>

/**
 * Returns the global plugin queue, creating an empty array in its place when hinano has not
 * loaded yet.
 *
 * @returns The live queue. Anything pushed onto it is added by hinano, now or when it starts.
 *
 * @see {@link registerPlugin}
 */
export function pluginQueue(): PluginQueue {
  const host = globalThis as unknown as QueueHost

  return host[PLUGIN_QUEUE_KEY] || (host[PLUGIN_QUEUE_KEY] = [])
}

/**
 * Hands a plugin to hinano from a script-tag bundle or any code that cannot import the hinano
 * instance. Works whether hinano loads before or after the plugin: plugins registered early
 * wait in a global queue and are added when hinano starts, in registration order.
 *
 * This is also how bundles loaded with `context.plugins.load(url)` or `Hinano.init().load(url)`
 * deliver their plugin when they are classic scripts.
 *
 * @param plugin - The plugin to add, usually created with {@link definePlugin}. A plugin with
 * the id of one that is already loaded replaces it.
 *
 * @remarks
 * The queue lives on `globalThis`, so the plugin bundle and hinano must run in the same window.
 * When hinano is destroyed, the queue is removed and later registrations wait for the next
 * instance.
 *
 * @example
 * import { definePlugin, registerPlugin } from '@hinano/plugin-kit'
 *
 * registerPlugin(
 *   definePlugin({
 *     id: 'build-info',
 *     name: 'Build',
 *     render(container) {
 *       container.textContent = `Commit ${__COMMIT__}`
 *     },
 *   }),
 * )
 */
export function registerPlugin(plugin: HinanoPlugin): void {
  pluginQueue().push(plugin)
}

/**
 * Returns an early framework hook installed by hinano, such as `react`.
 *
 * Early hooks are tiny stubs hinano installs before the app's framework loads, for example a
 * stand-in `__REACT_DEVTOOLS_GLOBAL_HOOK__`, so an integration loaded later can still find
 * the renderers and roots created at startup.
 *
 * @param id - Hook id, such as `react`.
 * @returns The hook handle, or `undefined` when hooks were disabled, the hook was turned off
 * in Settings, or hinano was not loaded before the framework.
 *
 * @see {@link PluginContext.hook}
 */
export function getHook<T = unknown>(id: string): T | undefined {
  const host = globalThis as unknown as Record<string, Record<string, unknown> | undefined>

  return host[HOOKS_KEY]?.[id] as T | undefined
}
