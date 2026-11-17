import type { DomainFactory } from '@noah/agent'
import type { Session } from '@noah/protocol'

/**
 * Version of the plugin contract this package describes. The host refuses
 * plugins built against a newer contract than it understands.
 */
export const API_VERSION = 1

export type Theme = 'light' | 'dark'

export type ThemeSetting = Theme | 'system'

export type Cleanup = () => void

export type Unsubscribe = () => void

/**
 * Events on the shared bus. Plugins add their own entries with declaration merging:
 *
 * @example
 * declare module '@noah/plugin-kit' {
 *   interface NoahEvents {
 *     'my-plugin.selected': { id: string }
 *   }
 * }
 */
export interface NoahEvents {
  'core.open': Record<string, never>
  'core.close': Record<string, never>
  'core.pluginActivated': { id: string }
  'core.themeChanged': { theme: Theme }
}

/**
 * Commands other plugins can run by id, such as `elements.reveal`.
 * Extend it with declaration merging, the same way as {@link NoahEvents}.
 */
export interface NoahCommands {
  'core.show': (pluginId?: string) => void
  'core.hide': () => void
}

/**
 * Long-lived APIs a plugin provides for others, keyed by id.
 * Extend it with declaration merging, the same way as {@link NoahEvents}.
 */
export interface NoahServices {}

/** A single setting rendered by the Settings panel. */
export interface SettingsField {
  key: string
  label: string
  description?: string
  type: 'boolean' | 'select' | 'text' | 'number'
  options?: Array<{ value: string; label: string }>
}

/**
 * A block a plugin adds to the Settings panel. Use `fields` for simple values
 * stored in the plugin's storage, or `render` for a custom UI.
 */
export interface SettingsSection {
  /** The contributing plugin's id. `fields` are saved in that plugin's `storage`. */
  id: string
  title: string
  order?: number
  fields?: SettingsField[]
  render?(container: HTMLElement): void | Cleanup
}

/**
 * Places where plugins can contribute items that another plugin renders.
 * Extend it with declaration merging, the same way as {@link NoahEvents}.
 */
export interface NoahExtensionPoints {
  'settings.section': SettingsSection
}

type Key<T> = Extract<keyof T, string>

/** Fire-and-forget messages between plugins. */
export interface EventBus {
  emit<K extends Key<NoahEvents>>(type: K, payload: NoahEvents[K]): void

  on<K extends Key<NoahEvents>>(type: K, listener: (payload: NoahEvents[K]) => void): Unsubscribe
}

/** Named actions a plugin exposes so others can trigger them. */
export interface CommandRegistry {
  register<K extends Key<NoahCommands>>(id: K, handler: NoahCommands[K]): Unsubscribe

  has(id: Key<NoahCommands>): boolean

  /** Runs a command, waiting for a plugin to register it if it is not there yet. */
  execute<K extends Key<NoahCommands>>(
    id: K,
    ...args: Parameters<NoahCommands[K]>
  ): Promise<Awaited<ReturnType<NoahCommands[K]>>>
}

/** Shared objects plugins publish for each other. */
export interface ServiceRegistry {
  provide<K extends Key<NoahServices>>(id: K, service: NoahServices[K]): Unsubscribe

  get<K extends Key<NoahServices>>(id: K): NoahServices[K] | undefined

  /** Resolves once some plugin provides the service. */
  wait<K extends Key<NoahServices>>(id: K): Promise<NoahServices[K]>
}

/** Collects contributions for the extension points declared in {@link NoahExtensionPoints}. */
export interface ExtensionRegistry {
  contribute<K extends Key<NoahExtensionPoints>>(
    point: K,
    contribution: NoahExtensionPoints[K],
  ): Unsubscribe

  list<K extends Key<NoahExtensionPoints>>(point: K): Array<NoahExtensionPoints[K]>

  subscribe<K extends Key<NoahExtensionPoints>>(
    point: K,
    listener: (contributions: Array<NoahExtensionPoints[K]>) => void,
  ): Unsubscribe
}

/** JSON values kept in localStorage under the plugin's own namespace. */
export interface PluginStorage {
  get<T>(key: string, fallback: T): T

  set<T>(key: string, value: T): void

  remove(key: string): void
}

/** Describes a plugin that ships with the bundle but loads on demand. */
export interface PluginManifest {
  id: string
  name: string
  description?: string
  /** Id of the early hook whose detection suggests this plugin. */
  hook?: string
  /** Subresource integrity hash of the plugin bundle. */
  integrity?: string
}

export interface PluginInfo {
  id: string
  name: string
  hasPanel: boolean
  /** Ships with the bundle as a lazy integration listed in {@link PluginsApi.manifests}. */
  builtin: boolean
  /** Added when noah started, such as the default panels. */
  preset: boolean
}

/** Lists, loads and removes plugins at runtime. */
export interface PluginsApi {
  list(): PluginInfo[]

  manifests(): readonly PluginManifest[]

  isLoaded(id: string): boolean

  /** Loads a bundled plugin by id, or any script or module by URL. */
  load(idOrUrl: string, options?: { type?: 'script' | 'module' }): Promise<void>

  remove(id: string): void

  /** Ids of bundled plugins that load automatically on the next visit. */
  autoload(): readonly string[]

  setAutoload(id: string, enabled: boolean): void

  /** Ids of early hooks that have seen their framework on this page. */
  detectedHooks(): string[]

  subscribe(listener: () => void): Unsubscribe
}

/** The devtools window as seen by one plugin. */
export interface UiApi {
  /** Shadow root that holds the devtools UI. Inject plugin styles here. */
  readonly root: ShadowRoot

  /** CSP nonce taken from the noah script tag, if the page uses one. */
  readonly nonce: string | undefined

  /** The resolved theme, after applying the system preference. */
  theme(): Theme

  onThemeChange(listener: (theme: Theme) => void): Unsubscribe

  /** The user's choice, which may be `system`. */
  themeSetting(): ThemeSetting

  setThemeSetting(value: ThemeSetting): void

  /** Moves the floating launcher button back to its default corner. */
  resetLauncher(): void

  isOpen(): boolean

  /** Whether this plugin's panel is the visible tab. */
  isActive(): boolean

  onVisibilityChange(listener: (active: boolean) => void): Unsubscribe

  /** Shows a small count or label on the plugin's tab. Pass nothing to clear it. */
  setBadge(value?: string | number): void

  show(pluginId?: string): void

  hide(): void
}

/** Everything the host hands to a plugin. */
export interface PluginContext {
  readonly id: string
  readonly version: string
  readonly apiVersion: number
  /** Protocol session connected to the page agent. */
  readonly session: Session
  readonly events: EventBus
  readonly commands: CommandRegistry
  readonly services: ServiceRegistry
  readonly extensions: ExtensionRegistry
  readonly storage: PluginStorage
  readonly plugins: PluginsApi
  readonly ui: UiApi

  /** Returns the early hook with the given id, if noah installed it. */
  hook<T = unknown>(id: string): T | undefined
}

/**
 * A noah plugin. Every part is optional except `id` and `name`, so a plugin can
 * be page-side only, headless, or a full panel.
 */
export interface NoahPlugin {
  id: string
  name: string
  apiVersion?: number
  /** Tab position. Lower numbers come first. */
  order?: number
  /** Page-side protocol domains, installed into the agent when the plugin is added. */
  agent?: DomainFactory | DomainFactory[]
  /** Runs once when the plugin is added, even if its panel is never opened. */
  setup?(context: PluginContext): void | Cleanup
  /** Renders the panel the first time its tab is shown. Plugins without it get no tab. */
  render?(container: HTMLElement, context: PluginContext): void | Cleanup
}

/**
 * Declares a plugin and stamps it with the current contract version.
 *
 * @example
 * export default definePlugin({
 *   id: 'hello',
 *   name: 'Hello',
 *   render(container) {
 *     container.textContent = 'Hello from a plugin'
 *   },
 * })
 */
export function definePlugin(plugin: NoahPlugin): NoahPlugin {
  return { apiVersion: API_VERSION, ...plugin }
}
