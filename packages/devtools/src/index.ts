import { createAgent } from '@noah/agent'
import type { Agent } from '@noah/agent'
import { createNoah } from '@noah/core'
import type { NoahInstance, NoahOptions } from '@noah/core'
import { agentDomains, defaultPlugins } from './preset'

export { createNoah, installEarlyHooks } from '@noah/core'
export type { NoahInstance, NoahOptions } from '@noah/core'
export { definePlugin, registerPlugin } from '@noah/plugin-kit'
export type { NoahPlugin, PluginContext, PluginManifest } from '@noah/plugin-kit'
export * from './preset'

/** Version of the installed `@noah/devtools` package, such as `0.3.1`. */
export const version: string = __NOAH_VERSION__

let instance: NoahInstance | undefined
let ownedAgent: Agent | undefined

/** Options for {@link init}. Everything from {@link NoahOptions} plus `defaults`. */
export interface InitOptions extends NoahOptions {
  /**
   * Whether to include the default panels: Console, Elements, Network, Resources, Sources,
   * Info and Settings. Set to `false` to start with only the plugins you pass.
   *
   * @default true
   */
  defaults?: boolean
}

/**
 * Starts noah with the default panels and any plugins you pass, and mounts the floating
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
 * import { init } from '@noah/devtools'
 *
 * if (import.meta.env.DEV) init()
 *
 * @example
 * import { init } from '@noah/devtools'
 * import { tanstackQueryPlugin } from '@noah/plugin-tanstack-query'
 *
 * const noah = init({
 *   plugins: [tanstackQueryPlugin({ client: queryClient })],
 *   theme: 'dark',
 * })
 * noah.show('tanstack-query')
 *
 * @see {@link get} to reach the instance from elsewhere.
 */
export function init(options: InitOptions = {}): NoahInstance {
  if (instance) return instance

  const { defaults = true, plugins = [], ...rest } = options
  const all = (defaults ? defaultPlugins() : []).concat(plugins)
  const agent = rest.agent ?? createAgent({ domains: agentDomains(all) })
  ownedAgent = rest.agent ? undefined : agent

  instance = createNoah(version, { ...rest, agent, plugins: all })
  return instance
}

/**
 * Tears down the instance created by {@link init}: removes the UI, runs every plugin's
 * cleanups and disconnects the session. The next {@link init} creates a fresh instance.
 * Does nothing when noah is not running.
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
 * Returns the instance created by {@link init}, or `undefined` when noah is not running.
 * Use it from code that should not start noah itself.
 *
 * @example
 * import { get } from '@noah/devtools'
 *
 * get()?.show('network')
 */
export function get(): NoahInstance | undefined {
  return instance
}

let mounts = 0
let pendingDestroy: ReturnType<typeof setTimeout> | undefined

/**
 * Reference-counted {@link init} for UI components that start noah when they mount, such as
 * `<NoahDevtools />` from `@noah/react` and `@noah/vue`.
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
