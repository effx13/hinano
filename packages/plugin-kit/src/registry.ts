import type { NoahPlugin } from './contract'

/**
 * The global queue plugins are handed to noah through. Before noah starts it is a plain
 * array; once noah starts, it drains the array and replaces it with an object whose `push`
 * adds each plugin immediately.
 *
 * @see {@link registerPlugin}
 */
export interface PluginQueue {
  /**
   * Queues plugins, or adds them right away once noah is running.
   *
   * @param plugins - Plugins to hand over.
   * @returns The new queue length before noah starts, or the total number of loaded plugins
   * after.
   */
  push(...plugins: NoahPlugin[]): number
}

/**
 * Global key (`window.__NOAH_PLUGINS__`) of the queue that script-tag plugins push themselves
 * onto. Prefer {@link registerPlugin} over touching it directly.
 */
export const PLUGIN_QUEUE_KEY = '__NOAH_PLUGINS__'

/**
 * Global key (`window.__NOAH_HOOKS__`) of the registry that holds early framework hooks,
 * keyed by hook id. Prefer {@link getHook} over touching it directly.
 */
export const HOOKS_KEY = '__NOAH_HOOKS__'

type QueueHost = Record<typeof PLUGIN_QUEUE_KEY, PluginQueue | NoahPlugin[] | undefined>

/**
 * Returns the global plugin queue, creating an empty array in its place when noah has not
 * loaded yet.
 *
 * @returns The live queue. Anything pushed onto it is added by noah, now or when it starts.
 *
 * @see {@link registerPlugin}
 */
export function pluginQueue(): PluginQueue {
  const host = globalThis as unknown as QueueHost

  return host[PLUGIN_QUEUE_KEY] || (host[PLUGIN_QUEUE_KEY] = [])
}

/**
 * Hands a plugin to noah from a script-tag bundle or any code that cannot import the noah
 * instance. Works whether noah loads before or after the plugin: plugins registered early
 * wait in a global queue and are added when noah starts, in registration order.
 *
 * This is also how bundles loaded with `context.plugins.load(url)` or `Noah.init().load(url)`
 * deliver their plugin when they are classic scripts.
 *
 * @param plugin - The plugin to add, usually created with {@link definePlugin}. A plugin with
 * the id of one that is already loaded replaces it.
 *
 * @remarks
 * The queue lives on `globalThis`, so the plugin bundle and noah must run in the same window.
 * When noah is destroyed, the queue is removed and later registrations wait for the next
 * instance.
 *
 * @example
 * import { definePlugin, registerPlugin } from '@noah/plugin-kit'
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
export function registerPlugin(plugin: NoahPlugin): void {
  pluginQueue().push(plugin)
}

/**
 * Returns an early framework hook installed by noah, such as `react`.
 *
 * Early hooks are tiny stubs noah installs before the app's framework loads, for example a
 * stand-in `__REACT_DEVTOOLS_GLOBAL_HOOK__`, so an integration loaded later can still find
 * the renderers and roots created at startup.
 *
 * @param id - Hook id, such as `react`.
 * @returns The hook handle, or `undefined` when hooks were disabled, the hook was turned off
 * in Settings, or noah was not loaded before the framework.
 *
 * @see {@link PluginContext.hook}
 */
export function getHook<T = unknown>(id: string): T | undefined {
  const host = globalThis as unknown as Record<string, Record<string, unknown> | undefined>

  return host[HOOKS_KEY]?.[id] as T | undefined
}
