import type { Agent } from '@hinano/agent'
import { detectedHooks, hookDefinitions } from '@hinano/hooks'
import {
  API_VERSION,
  createStorage,
  getHook,
  PLUGIN_QUEUE_KEY,
  pluginQueue,
} from '@hinano/plugin-kit'
import type {
  Cleanup,
  HinanoPlugin,
  PluginContext,
  PluginInfo,
  PluginManifest,
  PluginQueue,
  PluginsApi,
  Theme,
  ThemeSetting,
  UiApi,
} from '@hinano/plugin-kit'
import type { Session } from '@hinano/protocol'
import { batch, createEffect, createMemo, createSignal, on, onCleanup } from 'solid-js'
import type { Accessor } from 'solid-js'
import { createStore } from 'solid-js/store'
import type { SetStoreFunction } from 'solid-js/store'
import { isUrl, loadModule, loadScript } from '../utils/loader'
import { clampScale, isThemeSetting, loadSettings, saveSettings } from '../utils/storage'
import type { Settings } from '../utils/storage'
import { createViewport } from '../utils/viewport'
import type { Viewport } from '../utils/viewport'
import {
  createCommandRegistry,
  createEventBus,
  createExtensionRegistry,
  createServiceRegistry,
} from './registries'

export interface KernelOptions {
  agent: Agent
  session: Session
  version: string
  manifests: readonly PluginManifest[]
  pluginBaseUrl?: string
  nonce?: string
  defaultOpen?: boolean
  theme?: ThemeSetting
}

export interface PluginEntry {
  readonly plugin: HinanoPlugin
  readonly preset: boolean
  readonly context: PluginContext
  readonly badge: Accessor<string | undefined>
}

export interface Kernel {
  readonly version: string
  readonly settings: Settings
  readonly setSettings: SetStoreFunction<Settings>
  readonly entries: Accessor<PluginEntry[]>
  readonly panels: Accessor<PluginEntry[]>
  readonly activeId: Accessor<string>
  readonly theme: Accessor<Theme>
  readonly viewport: Accessor<Viewport>
  readonly plugins: PluginsApi
  attach(root: ShadowRoot): void
  add(plugin: HinanoPlugin, preset?: boolean): void
  remove(id: string): void
  show(pluginId?: string): void
  hide(): void
  dispose(): void
}

const DEFAULT_ORDER = 100

function systemDarkSignal(): Accessor<boolean> {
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

// Must run inside a Solid root; the caller owns disposal.
export function createKernel(options: KernelOptions): Kernel {
  const { agent, session, version, manifests } = options

  const stored = loadSettings()
  const [settings, setSettings] = createStore<Settings>({
    ...stored,
    open: options.defaultOpen ?? stored.open,
  })
  createEffect(() => saveSettings(JSON.parse(JSON.stringify(settings))))

  const events = createEventBus()
  const commands = createCommandRegistry()
  const services = createServiceRegistry()
  const extensions = createExtensionRegistry()

  const viewport = createViewport()
  const systemDark = systemDarkSignal()
  const themeSetting = (): ThemeSetting =>
    settings.themeChoice ?? (isThemeSetting(options.theme) ? options.theme : 'system')
  const theme = (): Theme => {
    const value = themeSetting()
    return value === 'system' ? (systemDark() ? 'dark' : 'light') : value
  }

  const [entries, setEntries] = createSignal<PluginEntry[]>([])
  const cleanups = new Map<string, Cleanup[]>()
  const listeners = new Set<() => void>()
  const notify = () => listeners.forEach((listener) => listener())

  const panels = createMemo(() =>
    entries()
      .filter((entry) => typeof entry.plugin.render === 'function')
      .sort((a, b) => (a.plugin.order ?? DEFAULT_ORDER) - (b.plugin.order ?? DEFAULT_ORDER)),
  )

  const activeId = createMemo(() => {
    const list = panels()
    return list.some((entry) => entry.plugin.id === settings.activeId)
      ? settings.activeId
      : (list[0]?.plugin.id ?? '')
  })

  let shadowRoot: ShadowRoot | undefined

  const show = (pluginId?: string) => {
    batch(() => {
      setSettings('open', true)
      if (pluginId && panels().some((entry) => entry.plugin.id === pluginId)) {
        setSettings('activeId', pluginId)
      }
    })
  }

  const hide = () => setSettings('open', false)

  createEffect(
    on(
      () => settings.open,
      (open) => events.emit(open ? 'core.open' : 'core.close', {}),
      { defer: true },
    ),
  )

  createEffect(
    on(activeId, (id) => id && events.emit('core.pluginActivated', { id }), { defer: true }),
  )

  commands.register('core.show', show)
  commands.register('core.hide', hide)

  const manifestFor = (id: string) => manifests.find((manifest) => manifest.id === id)

  const pending = new Map<string, Promise<void>>()
  const delivered = new Map<string, HinanoPlugin[]>()
  let arrived: HinanoPlugin[] = []

  // Scripts and modules register while they run, right before their load resolves.
  const deliver = (plugin: HinanoPlugin) => {
    add(plugin)
    arrived.push(plugin)
  }

  const resolveUrl = (idOrUrl: string): { url: string; integrity?: string } => {
    const manifest = manifestFor(idOrUrl)
    if (manifest) {
      if (!options.pluginBaseUrl) throw new Error(`hinano: no pluginBaseUrl to load "${idOrUrl}"`)
      return {
        url: `${options.pluginBaseUrl}${encodeURIComponent(manifest.id)}.js`,
        integrity: manifest.integrity,
      }
    }
    if (isUrl(idOrUrl)) return { url: idOrUrl, integrity: undefined }
    throw new Error(`hinano: unknown plugin "${idOrUrl}"`)
  }

  const isLoaded = (id: string) => entries().some((entry) => entry.plugin.id === id)

  const load: PluginsApi['load'] = (idOrUrl, loadOptions) => {
    if (!manifestFor(idOrUrl) && isLoaded(idOrUrl)) return Promise.resolve()
    let target: { url: string; integrity?: string }
    try {
      target = resolveUrl(idOrUrl)
    } catch (error) {
      return Promise.reject(error)
    }
    // Bundled ids always load as integrity-checked scripts, whatever the options (or a polluted prototype) say.
    const asModule =
      !manifestFor(idOrUrl) &&
      ((!!loadOptions &&
        Object.prototype.hasOwnProperty.call(loadOptions, 'type') &&
        loadOptions.type === 'module') ||
        target.url.endsWith('.mjs'))

    const existing = pending.get(target.url)
    if (existing) {
      delivered.get(target.url)?.forEach((plugin) => isLoaded(plugin?.id) || add(plugin))
      return existing
    }
    arrived = []

    const task = (
      asModule
        ? loadModule(target.url).then((mod) => {
            const plugin = (mod.default ?? mod.plugin) as HinanoPlugin | undefined
            if (plugin && typeof plugin.id === 'string') deliver(plugin)
          })
        : loadScript(target.url, { integrity: target.integrity, nonce: options.nonce })
    ).then(() => {
      delivered.set(target.url, arrived)
      arrived = []
    })

    pending.set(target.url, task)
    task.catch(() => pending.delete(target.url))

    return task
  }

  const plugins: PluginsApi = {
    list: () =>
      entries().map((entry): PluginInfo => ({
        id: entry.plugin.id,
        name: entry.plugin.name,
        hasPanel: typeof entry.plugin.render === 'function',
        builtin: !!manifestFor(entry.plugin.id),
        preset: entry.preset,
      })),
    manifests: () => manifests,
    isLoaded,
    load,
    remove: (id) => remove(id),
    autoload: () => settings.autoload,
    setAutoload(id, enabled) {
      if (!manifestFor(id)) return
      setSettings('autoload', (list) =>
        enabled ? Array.from(new Set(list.concat(id))) : list.filter((item) => item !== id),
      )
      notify()
    },
    detectedHooks: () => detectedHooks(),
    hooks: () =>
      hookDefinitions.map(({ id }) => ({ id, enabled: !settings.disabledHooks.includes(id) })),
    setHookEnabled(id, enabled) {
      setSettings('disabledHooks', (list) =>
        list.filter((item) => item !== id).concat(enabled ? [] : id),
      )
      notify()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }

  const createContext = (
    plugin: HinanoPlugin,
    setBadge: (value?: string) => void,
  ): PluginContext => {
    const isActive = () => settings.open && activeId() === plugin.id

    const ui: UiApi = {
      get root() {
        if (!shadowRoot) throw new Error('hinano: devtools are not mounted yet')
        return shadowRoot
      },
      nonce: options.nonce,
      theme,
      onThemeChange: (listener) =>
        events.on('core.themeChanged', ({ theme: value }) => listener(value)),
      themeSetting,
      setThemeSetting(value) {
        if (isThemeSetting(value)) setSettings('themeChoice', value)
      },
      scale: () => settings.scale,
      setScale(value) {
        if (Number.isFinite(value)) setSettings('scale', clampScale(value))
      },
      resetLauncher: () => setSettings('launcher', null),
      isOpen: () => settings.open,
      isActive,
      onVisibilityChange(listener) {
        let previous = isActive()
        const check = () => {
          const next = isActive()
          if (next !== previous) listener((previous = next))
        }
        const offs = [
          events.on('core.open', check),
          events.on('core.close', check),
          events.on('core.pluginActivated', check),
        ]
        return () => offs.forEach((off) => off())
      },
      setBadge: (value) =>
        setBadge(value === undefined || value === '' ? undefined : String(value)),
      show,
      hide,
    }

    return {
      id: plugin.id,
      version,
      apiVersion: API_VERSION,
      session,
      events,
      commands,
      services,
      extensions,
      storage: createStorage(`plugin:${plugin.id}`),
      plugins,
      ui,
      hook: getHook,
    }
  }

  createEffect(
    on(theme, (value) => events.emit('core.themeChanged', { theme: value }), { defer: true }),
  )

  function add(plugin: HinanoPlugin, preset = false): void {
    if (!plugin || typeof plugin.id !== 'string') return
    if ((plugin.apiVersion ?? API_VERSION) > API_VERSION) {
      console.warn(`hinano: plugin "${plugin.id}" needs a newer hinano (api ${plugin.apiVersion})`)
      return
    }
    if (isLoaded(plugin.id)) remove(plugin.id)

    const owned: Cleanup[] = []
    const factories = plugin.agent ? [plugin.agent].flat() : []
    factories.forEach((factory) => owned.push(agent.use(factory)))

    const [badge, setBadge] = createSignal<string | undefined>()
    const context = createContext(plugin, setBadge)

    try {
      const cleanup = plugin.setup?.(context)
      if (cleanup) owned.push(cleanup)
    } catch (error) {
      console.error(`hinano: plugin "${plugin.id}" failed to set up`, error)
    }

    cleanups.set(plugin.id, owned)
    setEntries((list) => list.concat({ plugin, preset, context, badge }))
    notify()
  }

  function remove(id: string): void {
    const entry = entries().find((item) => item.plugin.id === id)
    if (!entry) return

    setEntries((list) => list.filter((item) => item !== entry))
    cleanups
      .get(id)
      ?.reverse()
      .forEach((cleanup) => cleanup())
    cleanups.delete(id)

    if (options.pluginBaseUrl) {
      pending.delete(`${options.pluginBaseUrl}${encodeURIComponent(id)}.js`)
    }
    notify()
  }

  const host = globalThis as unknown as Record<string, PluginQueue | HinanoPlugin[] | undefined>
  const queued = pluginQueue()
  if (Array.isArray(queued)) queued.splice(0).forEach((plugin) => add(plugin))
  host[PLUGIN_QUEUE_KEY] = {
    push(...items: HinanoPlugin[]) {
      items.forEach(deliver)
      return entries().length
    },
  }

  return {
    version,
    settings,
    setSettings,
    entries,
    panels,
    activeId,
    theme,
    viewport,
    plugins,
    attach(root) {
      shadowRoot = root
    },
    add,
    remove,
    show,
    hide,
    dispose() {
      entries().forEach((entry) => remove(entry.plugin.id))
      events.clear()
      host[PLUGIN_QUEUE_KEY] = undefined
    },
  }
}
