import { createAgent } from '@noah/agent'
import type { Agent } from '@noah/agent'
import { installHooks } from '@noah/hooks'
import type { NoahPlugin, PluginManifest, PluginsApi, ThemeSetting } from '@noah/plugin-kit'
import { createMemoryTransportPair, createSession } from '@noah/protocol'
import type { Session } from '@noah/protocol'
import { createRoot } from 'solid-js'
import { createKernel } from './kernel/kernel'
import { mount } from './shell/mount'
import { loadSettings } from './utils/storage'

export { scriptBase } from './utils/loader'

export interface NoahOptions {
  /** Plugins to add right away, in addition to any queued by script tags. */
  plugins?: NoahPlugin[]
  /** Bundled plugins that can be loaded later by id. */
  manifests?: readonly PluginManifest[]
  /** Base URL that bundled plugin files are served from, ending with a slash. */
  pluginBaseUrl?: string
  /** Element the devtools host is appended to. Defaults to `document.body`. */
  container?: HTMLElement
  defaultOpen?: boolean
  theme?: ThemeSetting
  /** CSP nonce applied to injected scripts and styles. */
  nonce?: string
  /** Reuse an agent that was created earlier, so it has captured early logs and requests. */
  agent?: Agent
  /** Set to `false` to skip installing early framework hooks. */
  hooks?: boolean
}

export interface NoahInstance {
  readonly version: string
  readonly session: Session
  readonly agent: Agent
  readonly plugins: PluginsApi
  show(pluginId?: string): void
  hide(): void
  toggle(): void
  add(plugin: NoahPlugin): void
  remove(pluginId: string): void
  /** Loads a bundled plugin by id, or any script or module by URL. */
  load(idOrUrl: string, options?: { type?: 'script' | 'module' }): Promise<void>
  destroy(): void
}

/** Installs early framework hooks, skipping the ones the user turned off. */
export function installEarlyHooks(): void {
  installHooks({ exclude: loadSettings().disabledHooks })
}

function whenReady(callback: () => void): void {
  if (document.body) callback()
  else document.addEventListener('DOMContentLoaded', callback, { once: true })
}

/**
 * Creates a devtools instance with only the plugins you pass. Use the
 * `@noah/devtools` package for the ready-made bundle with the default panels.
 */
export function createNoah(version: string, options: NoahOptions = {}): NoahInstance {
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
      unmount = mount(options.container ?? document.body, kernel, options.nonce)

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
