import { createAgent } from '@hinano/agent'
import type { Agent } from '@hinano/agent'
import { installHooks } from '@hinano/hooks'
import type { HinanoPlugin, PluginManifest, PluginsApi, ThemeSetting } from '@hinano/plugin-kit'
import { createMemoryTransportPair, createSession } from '@hinano/protocol'
import type { Session } from '@hinano/protocol'
import { createRoot } from 'solid-js'
import { createKernel } from './kernel/kernel'
import { mount } from './shell/mount'
import { loadSettings } from './utils/storage'

export { loadScript, scriptBase } from './utils/loader'

/** Options for `createHinano` and for `init` from `@hinano/devtools`. */
export interface HinanoOptions {
  /**
   * Plugins to add right away, in this order. Plugins that script tags queued with
   * `registerPlugin` before hinano started are added first. With `init` from `@hinano/devtools`
   * these come after the default panels.
   */
  plugins?: HinanoPlugin[]
  /**
   * Bundled plugins that can be loaded later by id with `load`, and that are listed in the
   * Settings panel. The script-tag bundle fills this in; npm users rarely need it.
   *
   * @default []
   */
  manifests?: readonly PluginManifest[]
  /**
   * Base URL that bundled plugin files are served from, ending with a slash. A manifest with
   * id `react` is fetched from `<pluginBaseUrl>react.js`. Without it, manifests cannot be
   * loaded by id.
   */
  pluginBaseUrl?: string
  /**
   * Element the devtools host element is appended to. The UI itself is fixed-positioned and
   * isolated in a shadow root, so the container only matters for stacking and lifetime.
   *
   * The default sits outside `<body>`, so the devtools survive apps that replace the body on
   * navigation (Turbo, htmx, pjax), and a `transform` or `filter` on the body cannot move or
   * clip them.
   *
   * @default document.documentElement
   */
  container?: HTMLElement
  /**
   * Whether the devtools window starts open. When omitted, the window reopens if it was open
   * when the page was last left.
   */
  defaultOpen?: boolean
  /**
   * Default theme, used until the user picks one in Settings. The user's choice is stored in
   * `localStorage` per origin and always wins over this option; this option never overwrites
   * it.
   *
   * @default 'system'
   */
  theme?: ThemeSetting
  /**
   * CSP nonce applied to the scripts and fallback styles hinano injects, and exposed to plugins
   * as `context.ui.nonce`. Needed on pages whose Content Security Policy uses nonces.
   */
  nonce?: string
  /**
   * Reuse an agent that was created earlier, so the panels show the logs, errors and requests
   * it captured before the UI started. When omitted, a new agent is created with only the
   * `Runtime` domain plus the domains of `plugins`.
   */
  agent?: Agent
  /**
   * Set to `false` to skip installing early framework hooks, such as the React DevTools
   * global hook stub. Hooks must be installed before the framework loads to see it.
   *
   * @default true
   */
  hooks?: boolean
}

/**
 * A running devtools instance, returned by `createHinano`, and by `init` from
 * `@hinano/devtools` or the global `Hinano.init()`.
 */
export interface HinanoInstance {
  /** Version of the hinano build. */
  readonly version: string
  /** Protocol session connected to the page agent, the same one plugins get. */
  readonly session: Session
  /** The page-side agent that captures console output, errors and requests. */
  readonly agent: Agent
  /** Lists, loads and removes plugins. Same as `context.plugins`. */
  readonly plugins: PluginsApi
  /**
   * Opens the devtools window.
   *
   * @param pluginId - Selects this plugin's tab. Unknown ids only open the window.
   */
  show(pluginId?: string): void
  /** Closes the devtools window. Capturing continues in the background. */
  hide(): void
  /** Opens the window if it is closed, and closes it if it is open. */
  toggle(): void
  /**
   * Adds a plugin at runtime: installs its page-side domains and runs its `setup`. A plugin
   * with the id of a loaded one replaces it. Plugins built for a newer API version are
   * refused with a console warning.
   *
   * @param plugin - The plugin to add.
   */
  add(plugin: HinanoPlugin): void
  /**
   * Removes a plugin: runs its cleanups, removes its tab and uninstalls its page-side
   * domains. Does nothing for unknown ids.
   *
   * @param pluginId - The plugin's id.
   */
  remove(pluginId: string): void
  /**
   * Loads a bundled plugin by id, or any script or module by URL, and adds the plugin it
   * contains.
   *
   * @param idOrUrl - A manifest id such as `react`, or a URL.
   * @param options - `type: 'module'` imports the URL as an ES module and adds its `default`
   * or `plugin` export; otherwise it is loaded as a classic script that calls
   * `registerPlugin`. Bundled ids always load as integrity-checked classic scripts.
   * @returns Resolves once the file has run, or right away for the id of a plugin that is
   * already added, such as a default panel. Rejects for unknown ids and failed requests.
   *
   * @see {@link PluginsApi.load}
   */
  load(idOrUrl: string, options?: { type?: 'script' | 'module' }): Promise<void>
  /**
   * Removes the UI, runs every plugin's cleanups and disconnects the session. The agent is
   * not disposed, so a passed-in agent can be reused by a new instance.
   */
  destroy(): void
}

/**
 * Installs early framework hooks, skipping the ones the user turned off under Settings ›
 * Early hooks. Call it before your framework loads when you create the devtools later, so
 * integrations such as React can still find the app. Calling it again does not reinstall
 * existing hooks.
 *
 * @example
 * import { installEarlyHooks } from '@hinano/devtools'
 *
 * installEarlyHooks()
 * const { createRoot } = await import('react-dom/client')
 */
export function installEarlyHooks(): void {
  installHooks({ exclude: loadSettings().disabledHooks })
}

function whenReady(callback: () => void): void {
  if (document.body) callback()
  else document.addEventListener('DOMContentLoaded', callback, { once: true })
}

/**
 * Creates a devtools instance with only the plugins you pass, for custom builds that do not
 * want the default panels. Most apps should use `init` from `@hinano/devtools` instead.
 *
 * Installs early hooks, connects a session to the agent, adds the plugins (and any plugins
 * queued by script tags), then mounts the UI once `document.body` exists and loads the
 * bundled plugins the user marked for autoload.
 *
 * @param version - Version string reported to plugins as `context.version`.
 * @param options - Plugins, agent, theme and mounting options.
 * @returns The new instance. Each call creates an independent instance; avoid running two
 * at once, since they share the global plugin queue.
 *
 * @remarks
 * When you pass no `agent`, the new agent only gets the `Runtime` domain, and plugin domains
 * are installed as plugins are added. Pass an agent created with `createAgent` early in page
 * startup to capture activity from before the UI is created.
 *
 * @example
 * import { createHinano } from '@hinano/devtools'
 * import { consolePlugin } from '@hinano/devtools/console'
 *
 * const hinano = createHinano('custom', { plugins: [consolePlugin()], defaultOpen: true })
 */
export function createHinano(version: string, input: HinanoOptions = {}): HinanoInstance {
  // Own properties only, so a polluted Object.prototype cannot supply a plugin URL or manifests.
  const options: HinanoOptions = Object.assign(Object.create(null), input)
  if (options.hooks !== false) installEarlyHooks()

  const agent = options.agent ?? createAgent()
  const [clientTransport, agentTransport] = createMemoryTransportPair()
  const disconnect = agent.connect(agentTransport)
  const session = createSession(clientTransport)

  return createRoot((dispose) => {
    const kernel = createKernel({
      agent,
      session,
      version,
      manifests: options.manifests ?? [],
      pluginBaseUrl: options.pluginBaseUrl,
      nonce: options.nonce,
      defaultOpen: options.defaultOpen,
      theme: options.theme,
    })

    options.plugins?.forEach((plugin) => kernel.add(plugin, true))

    let unmount: (() => void) | undefined
    let destroyed = false

    whenReady(() => {
      if (destroyed) return
      unmount = mount(options.container ?? document.documentElement, kernel, options.nonce)

      // Only bundled ids may autoload, so a value planted in localStorage cannot pull in an arbitrary URL.
      const known = new Set((options.manifests ?? []).map((manifest) => manifest.id))
      kernel.settings.autoload
        .filter((id) => known.has(id))
        .forEach((id) => kernel.plugins.load(id).catch(() => undefined))
    })

    return {
      version,
      session,
      agent,
      plugins: kernel.plugins,
      show: kernel.show,
      hide: kernel.hide,
      toggle: () => (kernel.settings.open ? kernel.hide() : kernel.show()),
      add: (plugin) => kernel.add(plugin),
      remove: kernel.remove,
      load: kernel.plugins.load,
      destroy() {
        destroyed = true
        unmount?.()
        kernel.dispose()
        dispose()
        session.close()
        disconnect()
      },
    }
  })
}
