import { createAgent } from '@hinano/agent'
import type { Agent } from '@hinano/agent'
import { createHinano } from '@hinano/core'
import type { HinanoInstance, HinanoOptions } from '@hinano/core'
import { agentDomains, defaultPlugins } from './preset'

export { createHinano, installEarlyHooks } from '@hinano/core'
export type { HinanoInstance, HinanoOptions } from '@hinano/core'
export { definePlugin, registerPlugin } from '@hinano/plugin-kit'
export type { HinanoPlugin, PluginContext, PluginManifest } from '@hinano/plugin-kit'
export * from './preset'

/** Version of the installed `@hinano/devtools` package, such as `0.3.1`. */
export const version: string = __HINANO_VERSION__

let instance: HinanoInstance | undefined
let ownedAgent: Agent | undefined

/** Options for {@link init}. Everything from {@link HinanoOptions} plus `defaults`. */
export interface InitOptions extends HinanoOptions {
  /**
   * Whether to include the default panels: Console, Elements, Network, Resources, Sources,
   * Performance, Issues, Info and Settings. Set to `false` to start with only the plugins you
   * pass.
   *
   * @default true
   */
  defaults?: boolean
}

/**
 * Starts hinano with the default panels and any plugins you pass, and mounts the floating
 * launcher button once `document.body` exists.
 *
 * Call it as early as possible, ideally before your app code runs, so console output, errors
 * and requests from page startup are captured and early framework hooks are installed before
 * React or other frameworks load.
 *
 * Only one instance exists at a time: calling `init` again returns the same instance and
 * ignores the new options. Call {@link destroy} first to start over with different options.
 *
 * @param options - Plugins, theme, CSP nonce and other options.
 * @returns The running instance.
 *
 * @remarks
 * Ship it only in development or behind a flag: it patches `console`, `fetch`,
 * `XMLHttpRequest` and other page APIs to capture activity.
 *
 * @example
 * import { init } from '@hinano/devtools'
 *
 * if (import.meta.env.DEV) init()
 *
 * @example
 * import { init } from '@hinano/devtools'
 * import { tanstackQueryPlugin } from '@hinano/devtools/tanstack-query'
 *
 * const hinano = init({
 *   plugins: [tanstackQueryPlugin({ client: queryClient })],
 *   theme: 'dark',
 * })
 * hinano.show('tanstack-query')
 *
 * @see {@link get} to reach the instance from elsewhere.
 */
export function init(options: InitOptions = {}): HinanoInstance {
  if (instance) return instance

  const { defaults = true, plugins = [], ...rest } = options
  const all = (defaults ? defaultPlugins() : []).concat(plugins)
  const agent = rest.agent ?? createAgent({ domains: agentDomains(all) })
  ownedAgent = rest.agent ? undefined : agent

  instance = createHinano(version, { ...rest, agent, plugins: all })
  return instance
}

/**
 * Tears down the instance created by {@link init}: removes the UI, runs every plugin's
 * cleanups and disconnects the session. The next {@link init} creates a fresh instance.
 * Does nothing when hinano is not running.
 *
 * @remarks
 * The page agent `init` created is disposed too, which restores the patched console, fetch,
 * XHR and storage APIs. An agent passed in through `options.agent` is left running.
 */
export function destroy(): void {
  instance?.destroy()
  instance = undefined
  ownedAgent?.dispose()
  ownedAgent = undefined
}

/**
 * Returns the instance created by {@link init}, or `undefined` when hinano is not running.
 * Use it from code that should not start hinano itself.
 *
 * @example
 * import { get } from '@hinano/devtools'
 *
 * get()?.show('network')
 */
export function get(): HinanoInstance | undefined {
  return instance
}

let mounts = 0
let pendingDestroy: ReturnType<typeof setTimeout> | undefined

/**
 * Reference-counted {@link init} for UI components that start hinano when they mount, such as
 * `<HinanoDevtools />` from `@hinano/react` and `@hinano/vue`.
 *
 * The first call creates the devtools with `options`; later calls reuse the running instance
 * and ignore their options. The devtools are destroyed once every returned release function
 * has been called, one task later, so a component that is unmounted and mounted again right
 * away (React Strict Mode, hot module replacement) keeps the same instance and its logs.
 *
 * @param options - Options for the first {@link init}.
 * @returns A release function. Calling it more than once does nothing.
 *
 * @example
 * ```ts
 * const release = mount({ defaultOpen: true })
 * // later, when the component unmounts
 * release()
 * ```
 */
export function mount(options: InitOptions = {}): () => void {
  clearTimeout(pendingDestroy)
  mounts += 1
  init(options)

  let released = false
  return () => {
    if (released) return
    released = true
    mounts -= 1
    if (mounts > 0) return
    pendingDestroy = setTimeout(() => {
      if (mounts === 0) destroy()
    }, 0)
  }
}
