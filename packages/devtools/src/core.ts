import { createAgent } from '@noah/agent'
import type { Agent } from '@noah/agent'
import { detectedHooks, installHooks } from '@noah/hooks'
import { getHook, PLUGIN_QUEUE_KEY, pluginQueue } from '@noah/plugin-kit'
import type { NoahPlugin, PluginContext, PluginQueue, Theme } from '@noah/plugin-kit'
import { createMemoryTransportPair, createSession } from '@noah/protocol'
import type { Session } from '@noah/protocol'
import { createEffect, createRoot, createSignal, on, onCleanup } from 'solid-js'
import { createStore } from 'solid-js/store'
import type { DevtoolsContextValue, LoadOptions } from './context'
import { mount } from './mount'
import { applicationPlugin } from './tabs/application'
import { consolePlugin } from './tabs/console'
import { elementsPlugin } from './tabs/elements'
import { infoPlugin } from './tabs/info'
import { networkPlugin } from './tabs/network'
import { settingsPlugin } from './tabs/settings'
import { sourcesPlugin } from './tabs/sources'
import { importModule, isUrl, loadScript } from './utils/loader'
import { loadSettings, saveSettings } from './utils/storage'
import type { Settings, ThemeSetting } from './utils/storage'
import { createViewport } from './utils/viewport'

export interface NoahOptions {
  container?: HTMLElement
  plugins?: NoahPlugin[]
  pluginBaseUrl?: string
  defaultOpen?: boolean
  theme?: ThemeSetting
  agent?: Agent
  hooks?: boolean
}

export interface NoahInstance {
  readonly version: string
  readonly session: Session
  readonly agent: Agent
  show(pluginId?: string): void
  hide(): void
  toggle(): void
  add(plugin: NoahPlugin): void
  remove(pluginId: string): void
  load(nameOrUrl: string, options?: LoadOptions): Promise<void>
  loadScript(url: string): Promise<void>
  destroy(): void
}

export const version: string = __NOAH_VERSION__

const CORE_TABS = ['console', 'elements', 'network', 'application', 'sources', 'info']

let sharedAgent: Agent | undefined

export function getAgent(): Agent {
  return sharedAgent || (sharedAgent = createAgent())
}

export function installEarlyHooks(): void {
  installHooks({ exclude: loadSettings().disabledHooks })
}

function whenReady(callback: () => void): void {
  if (document.body) callback()
  else document.addEventListener('DOMContentLoaded', callback, { once: true })
}

function createSystemDark() {
  const query = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null
  const [dark, setDark] = createSignal(!!query?.matches)
  if (query) {
    const update = () => setDark(query.matches)
    if (query.addEventListener) query.addEventListener('change', update)
    else query.addListener(update)
    onCleanup(() => {
      if (query.removeEventListener) query.removeEventListener('change', update)
      else query.removeListener(update)
    })
  }
  return dark
}

function insertPlugin(list: NoahPlugin[], plugin: NoahPlugin): NoahPlugin[] {
  const next = list.filter((item) => item.id !== plugin.id)
  const settingsIndex = next.findIndex((item) => item.id === 'settings')
  if (settingsIndex < 0) next.push(plugin)
  else next.splice(settingsIndex, 0, plugin)
  return next
}

export function createNoah(options: NoahOptions = {}): NoahInstance {
  if (options.hooks !== false) installEarlyHooks()
  const agent = options.agent ?? getAgent()
  const [clientTransport, agentTransport] = createMemoryTransportPair()
  const disconnect = agent.connect(agentTransport)
  const session = createSession(clientTransport)
  const pluginBaseUrl = options.pluginBaseUrl

  return createRoot((dispose) => {
    const stored = loadSettings()
    const [settings, setSettings] = createStore<Settings>({
      ...stored,
      open: options.defaultOpen ?? stored.open,
      theme: options.theme ?? stored.theme,
    })
    createEffect(() => saveSettings(JSON.parse(JSON.stringify(settings))))

    const [plugins, setPlugins] = createSignal<NoahPlugin[]>([])
    const viewport = createViewport()

    const systemDark = createSystemDark()
    const theme = (): Theme =>
      settings.theme === 'system' ? (systemDark() ? 'dark' : 'light') : settings.theme
    const themeListeners = new Set<(theme: Theme) => void>()
    createEffect(
      on(theme, (value) => themeListeners.forEach((listener) => listener(value)), { defer: true }),
    )

    const show = (pluginId?: string) => {
      setSettings('open', true)
      if (pluginId && plugins().some((plugin) => plugin.id === pluginId)) {
        setSettings('activeId', pluginId)
      }
    }
    const hide = () => setSettings('open', false)
    const add = (plugin: NoahPlugin) => setPlugins((list) => insertPlugin(list, plugin))
    const pending = new Map<string, Promise<void>>()
    const remove = (pluginId: string) => {
      setPlugins((list) => list.filter((plugin) => plugin.id !== pluginId))
      if (pluginBaseUrl) pending.delete(`${pluginBaseUrl}${encodeURIComponent(pluginId)}.js`)
    }

    const load = (nameOrUrl: string, loadOptions: LoadOptions = {}): Promise<void> => {
      const url = isUrl(nameOrUrl)
        ? nameOrUrl
        : pluginBaseUrl && `${pluginBaseUrl}${encodeURIComponent(nameOrUrl)}.js`
      if (!url) return Promise.reject(new Error(`noah: set pluginBaseUrl to load "${nameOrUrl}"`))
      const existing = pending.get(url)
      if (existing) return existing
      const task =
        loadOptions.type === 'module' || url.endsWith('.mjs')
          ? importModule(url).then((mod) => {
              const plugin = (mod.default ?? mod.plugin) as NoahPlugin | undefined
              if (plugin && typeof plugin.render === 'function') add(plugin)
            })
          : loadScript(url)
      pending.set(url, task)
      task.catch(() => pending.delete(url))
      return task
    }

    let shadowRoot: ShadowRoot | undefined
    const pluginContext: PluginContext = {
      session,
      version,
      get root() {
        if (!shadowRoot) throw new Error('noah: devtools are not mounted yet')
        return shadowRoot
      },
      theme,
      onThemeChange(listener) {
        themeListeners.add(listener)
        return () => themeListeners.delete(listener)
      },
      hook: getHook,
      show,
      hide,
      load,
    }

    const context: DevtoolsContextValue = {
      version,
      builtins: typeof __NOAH_BUILTIN_PLUGINS__ === 'undefined' ? [] : __NOAH_BUILTIN_PLUGINS__,
      settings,
      setSettings,
      plugins,
      theme,
      viewport,
      pluginContext,
      detectedHooks: () => detectedHooks(),
      attach(root) {
        shadowRoot = root
      },
      show,
      hide,
      load,
      remove,
    }

    add(consolePlugin())
    add(elementsPlugin())
    add(networkPlugin())
    add(applicationPlugin())
    add(sourcesPlugin())
    add(infoPlugin())
    add(settingsPlugin(context))
    options.plugins?.forEach(add)

    const host = globalThis as unknown as Record<string, PluginQueue | NoahPlugin[] | undefined>
    const queued = pluginQueue()
    if (Array.isArray(queued)) queued.forEach(add)
    host[PLUGIN_QUEUE_KEY] = {
      push(...items: NoahPlugin[]) {
        items.forEach(add)
        return plugins().length
      },
    }
    onCleanup(() => {
      host[PLUGIN_QUEUE_KEY] = undefined
    })

    let unmount: (() => void) | undefined
    let destroyed = false
    whenReady(() => {
      if (destroyed) return
      unmount = mount(options.container ?? document.body, context)
      if (pluginBaseUrl) {
        settings.autoload.forEach((id) => {
          load(id).catch(() => undefined)
        })
      }
    })

    return {
      version,
      session,
      agent,
      show,
      hide,
      toggle: () => (settings.open ? hide() : show()),
      add,
      remove,
      load,
      loadScript,
      destroy() {
        destroyed = true
        unmount?.()
        dispose()
        session.close()
        disconnect()
      },
    }
  })
}

export { CORE_TABS }
