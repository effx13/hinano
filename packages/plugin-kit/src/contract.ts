import type { DomainFactory } from '@hinano/plugin-kit/agent'
import type { Session } from '@hinano/plugin-kit/protocol'

/**
 * Version of the plugin contract this package describes.
 *
 * {@link definePlugin} stamps it onto every plugin as `apiVersion`. When a plugin is added,
 * the host compares the plugin's `apiVersion` with its own and refuses (with a console
 * warning) any plugin built against a newer contract than it understands. Plugins built
 * against an older or equal version are accepted.
 *
 * @see {@link HinanoPlugin.apiVersion}
 */
export const API_VERSION = 1

/**
 * A resolved color theme, as applied to the devtools UI.
 *
 * @see {@link UiApi.theme}
 */
export type Theme = 'light' | 'dark'

/**
 * The theme the user picked in Settings. `system` follows the OS
 * `prefers-color-scheme` setting and is resolved to a {@link Theme} by the host.
 *
 * @see {@link UiApi.themeSetting}
 */
export type ThemeSetting = Theme | 'system'

/**
 * A function that undoes something: removes listeners, unmounts UI, restores patched
 * globals. Return one from {@link HinanoPlugin.setup} or {@link HinanoPlugin.render} and the
 * host calls it when the plugin is removed or the devtools are destroyed.
 */
export type Cleanup = () => void

/**
 * Stops a subscription started with `on`, `subscribe`, `provide`, `register` or
 * `contribute`. Calling it more than once is harmless.
 */
export type Unsubscribe = () => void

/**
 * Map of event names to payload types for the shared {@link EventBus}.
 *
 * The `core.*` events are emitted by the host. Plugins add their own events with
 * declaration merging, which makes `context.events.emit` and `context.events.on` type-check
 * the new names and payloads everywhere the augmenting module is imported. Prefix event
 * names with your plugin id to avoid collisions.
 *
 * @example
 * declare module '@hinano/plugin-kit' {
 *   interface HinanoEvents {
 *     'my-plugin.selected': { id: string }
 *   }
 * }
 *
 * context.events.emit('my-plugin.selected', { id: 'row-1' })
 *
 * @see {@link EventBus}
 */
export interface HinanoEvents {
  /** The devtools window was opened, by the user or through {@link UiApi.show}. */
  'core.open': Record<string, never>
  /** The devtools window was closed, by the user or through {@link UiApi.hide}. */
  'core.close': Record<string, never>
  /**
   * A different panel became the selected tab. Fires on tab switches only, not when the
   * window opens or closes, so combine it with `core.open`/`core.close` or use
   * {@link UiApi.onVisibilityChange} to track whether a panel is actually visible.
   */
  'core.pluginActivated': { id: string }
  /**
   * The resolved theme changed, either because the user changed the setting or because the
   * OS switched between light and dark while the setting is `system`.
   */
  'core.themeChanged': { theme: Theme }
}

/**
 * Map of command ids to handler signatures for the {@link CommandRegistry}.
 *
 * Commands are named actions a plugin exposes so others can trigger them without importing
 * it, such as `elements.revealObject` or `console.evaluate`. Plugins add commands with
 * declaration merging, the same way as {@link HinanoEvents}.
 *
 * @example
 * declare module '@hinano/plugin-kit' {
 *   interface HinanoCommands {
 *     'my-plugin.focusRow': (id: string) => void
 *   }
 * }
 *
 * @see {@link CommandRegistry}
 */
export interface HinanoCommands {
  /**
   * Opens the devtools window. When a plugin id with a panel is given, that panel becomes
   * the selected tab; unknown ids and headless plugins only open the window.
   */
  'core.show': (pluginId?: string) => void
  /** Closes the devtools window. Plugins keep running in the background. */
  'core.hide': () => void
}

/**
 * Map of service ids to service types for the {@link ServiceRegistry}.
 *
 * A service is a long-lived object one plugin publishes for others, such as the `network`
 * service from `@hinano/devtools/network`. Plugins add entries with declaration merging, the
 * same way as {@link HinanoEvents}. Consumers get the types by importing the providing
 * package, even with `import type {} from '...'`.
 *
 * @example
 * export interface ClockService {
 *   now(): number
 * }
 *
 * declare module '@hinano/plugin-kit' {
 *   interface HinanoServices {
 *     clock: ClockService
 *   }
 * }
 *
 * @see {@link ServiceRegistry}
 */
export interface HinanoServices {}

/**
 * A single value the Settings panel renders as a form control for a
 * {@link SettingsSection}. The value is read from and written to the contributing plugin's
 * {@link PluginStorage} under {@link SettingsField.key}.
 */
export interface SettingsField {
  /**
   * Storage key the value is saved under, inside the namespace of the section's `id`. Read it
   * from your plugin with `context.storage.get(key, fallback)`.
   */
  key: string
  /** Short label shown next to the control. */
  label: string
  /** Optional help text shown under the label. */
  description?: string
  /**
   * Which control to render: a checkbox for `boolean`, a dropdown for `select` (requires
   * {@link SettingsField.options}), or a text or number input.
   */
  type: 'boolean' | 'select' | 'text' | 'number'
  /** Choices for a `select` field. `value` is what gets stored, `label` is what is shown. */
  options?: Array<{ value: string; label: string }>
}

/**
 * A block a plugin adds to the Settings panel through the `settings.section` extension
 * point. Use `fields` for simple values kept in the plugin's storage, or `render` for a
 * fully custom UI.
 *
 * @example
 * context.extensions.contribute('settings.section', {
 *   id: context.id,
 *   title: 'My plugin',
 *   fields: [{ key: 'verbose', label: 'Verbose logging', type: 'boolean' }],
 * })
 *
 * @see {@link HinanoExtensionPoints}
 */
export interface SettingsSection {
  /**
   * The contributing plugin's id. `fields` are saved in that plugin's `storage`, so use
   * `context.id` here or the values end up in another namespace.
   */
  id: string
  /** Heading shown above the section. */
  title: string
  /**
   * Position among the other sections. Lower numbers come first; sections with the same
   * order keep their contribution order.
   *
   * @default 0
   */
  order?: number
  /** Simple settings rendered as form controls. Rendered before the `render` output. */
  fields?: SettingsField[]
  /**
   * Renders custom content into `container` when the Settings panel shows the section.
   * Return a cleanup to tear it down when the section is removed or the panel unmounts.
   *
   * @param container - An empty element owned by the Settings panel, inside the devtools
   * shadow root.
   */
  render?(container: HTMLElement): void | Cleanup
}

/**
 * Map of extension point ids to contribution types for the {@link ExtensionRegistry}.
 *
 * An extension point is a list one plugin renders and others add items to, like the
 * sections of the Settings panel. Plugins declare new points with declaration merging, the
 * same way as {@link HinanoEvents}.
 *
 * @example
 * declare module '@hinano/plugin-kit' {
 *   interface HinanoExtensionPoints {
 *     'my-plugin.action': { label: string; run(): void }
 *   }
 * }
 */
export interface HinanoExtensionPoints {
  /** Sections rendered by the Settings panel. */
  'settings.section': SettingsSection
}

type Key<T> = Extract<keyof T, string>

/**
 * Fire-and-forget messages between plugins, shared by every plugin in one devtools
 * instance. Available as `context.events`.
 *
 * Listeners run synchronously in subscription order. A listener that throws does not stop
 * the others; its error is rethrown asynchronously so it still shows up in the console.
 * There is no replay: listeners only see events emitted after they subscribed.
 *
 * @see {@link HinanoEvents} for the built-in events and how to add your own.
 */
export interface EventBus {
  /**
   * Sends an event to every current listener of `type`.
   *
   * @param type - Event name declared in {@link HinanoEvents}.
   * @param payload - Data passed to each listener.
   */
  emit<K extends Key<HinanoEvents>>(type: K, payload: HinanoEvents[K]): void

  /**
   * Listens for an event until the returned function is called.
   *
   * @param type - Event name declared in {@link HinanoEvents}.
   * @param listener - Called with the payload each time the event is emitted.
   * @returns A function that removes the listener.
   *
   * @example
   * setup(context) {
   *   return context.events.on('core.themeChanged', ({ theme }) => applyTheme(theme))
   * }
   */
  on<K extends Key<HinanoEvents>>(
    type: K,
    listener: (payload: HinanoEvents[K]) => void,
  ): Unsubscribe
}

/**
 * Named actions a plugin exposes so others can trigger them without importing its code.
 * Available as `context.commands`.
 *
 * Each id has at most one handler; registering again replaces the previous handler.
 *
 * @see {@link HinanoCommands} for the built-in commands and how to add your own.
 */
export interface CommandRegistry {
  /**
   * Makes a handler available under `id` and resumes any {@link CommandRegistry.execute}
   * calls that were waiting for it.
   *
   * @param id - Command id declared in {@link HinanoCommands}. Prefix it with your plugin id.
   * @param handler - Function run on each `execute`. It may return a promise.
   * @returns A function that unregisters the handler, but only if it is still the current
   * handler for `id`, so it never removes a newer registration.
   *
   * @example
   * setup(context) {
   *   return context.commands.register('my-plugin.focusRow', (id) => {
   *     context.ui.show(context.id)
   *     focusRow(id)
   *   })
   * }
   */
  register<K extends Key<HinanoCommands>>(id: K, handler: HinanoCommands[K]): Unsubscribe

  /**
   * Whether a handler is registered for `id` right now. Use it to show or hide UI that
   * depends on an optional plugin, since {@link CommandRegistry.execute} would wait forever
   * for one that is never loaded.
   *
   * @param id - Command id declared in {@link HinanoCommands}.
   */
  has(id: Key<HinanoCommands>): boolean

  /**
   * Runs a command and resolves with its result. If no plugin has registered `id` yet, waits
   * until one does, so it is safe to call before the providing plugin is loaded.
   *
   * @param id - Command id declared in {@link HinanoCommands}.
   * @param args - Arguments passed to the handler.
   * @returns The handler's return value, awaited. Rejects if the handler throws or rejects.
   *
   * @remarks
   * The promise never settles if no plugin ever registers the command. Check
   * {@link CommandRegistry.has} first when the provider is optional.
   *
   * @example
   * if (context.commands.has('elements.revealObject')) {
   *   await context.commands.execute('elements.revealObject', objectId)
   * }
   */
  execute<K extends Key<HinanoCommands>>(
    id: K,
    ...args: Parameters<HinanoCommands[K]>
  ): Promise<Awaited<ReturnType<HinanoCommands[K]>>>
}

/**
 * Shared objects plugins publish for each other, such as the `network` service with the
 * captured requests. Available as `context.services`.
 *
 * Each id holds at most one service; providing again replaces the previous one.
 *
 * @see {@link HinanoServices} for how to declare a service type.
 */
export interface ServiceRegistry {
  /**
   * Publishes a service under `id` and resolves pending {@link ServiceRegistry.wait} calls.
   *
   * @param id - Service id declared in {@link HinanoServices}.
   * @param service - The object to share. Consumers receive this exact reference.
   * @returns A function that withdraws the service, but only if it is still the one stored
   * under `id`. Return it from `setup` so the service disappears with the plugin.
   *
   * @example
   * setup(context) {
   *   return context.services.provide('clock', { now: () => Date.now() })
   * }
   */
  provide<K extends Key<HinanoServices>>(id: K, service: HinanoServices[K]): Unsubscribe

  /**
   * Returns the service currently stored under `id`, or `undefined` when no plugin has
   * provided it (yet, or anymore).
   *
   * @param id - Service id declared in {@link HinanoServices}.
   */
  get<K extends Key<HinanoServices>>(id: K): HinanoServices[K] | undefined

  /**
   * Resolves with the service as soon as some plugin provides it, immediately if it is
   * already there. Use it when your plugin may be set up before the provider.
   *
   * @param id - Service id declared in {@link HinanoServices}.
   *
   * @remarks
   * The promise never settles if the service is never provided. Later replacements are not
   * reported; call {@link ServiceRegistry.get} again when you need the current instance.
   *
   * @example
   * setup(context) {
   *   let off: (() => void) | undefined
   *   context.services.wait('network').then((network) => {
   *     off = network.subscribe(() => update(network.list()))
   *   })
   *   return () => off?.()
   * }
   */
  wait<K extends Key<HinanoServices>>(id: K): Promise<HinanoServices[K]>
}

/**
 * Collects contributions for the extension points declared in {@link HinanoExtensionPoints}.
 * Available as `context.extensions`.
 *
 * The plugin that owns a point renders whatever is contributed to it, and stays in sync by
 * subscribing. Contributions are kept in the order they were added.
 */
export interface ExtensionRegistry {
  /**
   * Adds an item to an extension point and notifies its subscribers.
   *
   * @param point - Extension point id declared in {@link HinanoExtensionPoints}.
   * @param contribution - The item to add. Removal is by identity.
   * @returns A function that removes this contribution again. Return it from `setup` so the
   * item disappears with the plugin.
   */
  contribute<K extends Key<HinanoExtensionPoints>>(
    point: K,
    contribution: HinanoExtensionPoints[K],
  ): Unsubscribe

  /**
   * Returns a snapshot of the current contributions to `point`, in insertion order. The array
   * is a copy, so mutating it has no effect.
   *
   * @param point - Extension point id declared in {@link HinanoExtensionPoints}.
   */
  list<K extends Key<HinanoExtensionPoints>>(point: K): Array<HinanoExtensionPoints[K]>

  /**
   * Calls `listener` with the full list of contributions each time one is added or removed.
   * It is not called with the current list on subscribe, so pair it with
   * {@link ExtensionRegistry.list} for the initial render.
   *
   * @param point - Extension point id declared in {@link HinanoExtensionPoints}.
   * @param listener - Receives a fresh copy of the contributions.
   * @returns A function that stops the notifications.
   *
   * @example
   * const draw = (items) => renderActions(container, items)
   * draw(context.extensions.list('my-plugin.action'))
   * return context.extensions.subscribe('my-plugin.action', draw)
   */
  subscribe<K extends Key<HinanoExtensionPoints>>(
    point: K,
    listener: (contributions: Array<HinanoExtensionPoints[K]>) => void,
  ): Unsubscribe
}

/**
 * JSON values kept in `localStorage` under the plugin's own namespace
 * (`hinano:plugin:<id>:<key>`). Available as `context.storage`.
 *
 * Every method swallows storage errors, so it is safe in private browsing, in sandboxed
 * iframes and when storage is full or blocked; reads then return the fallback and writes
 * are dropped.
 *
 * @see {@link createStorage} to create one outside a plugin.
 */
export interface PluginStorage {
  /**
   * Reads and JSON-parses a value.
   *
   * @param key - Key inside the plugin's namespace.
   * @param fallback - Returned when the key is missing, unreadable or not valid JSON.
   * @returns The stored value, or `fallback`. The value is not validated against `T`.
   */
  get<T>(key: string, fallback: T): T

  /**
   * JSON-serializes and stores a value. Values that `JSON.stringify` cannot represent, such
   * as functions or `undefined`, are not stored faithfully.
   *
   * @param key - Key inside the plugin's namespace.
   * @param value - Any JSON-serializable value.
   */
  set<T>(key: string, value: T): void

  /**
   * Deletes a value, so the next {@link PluginStorage.get} returns its fallback.
   *
   * @param key - Key inside the plugin's namespace.
   */
  remove(key: string): void
}

/**
 * Describes a plugin that ships with the devtools bundle but is only downloaded when it is
 * loaded, such as the React or TanStack Query integrations. Listed by
 * {@link PluginsApi.manifests} and shown in the Settings panel.
 */
export interface PluginManifest {
  /** Plugin id, also the file name the bundle is fetched from (`<pluginBaseUrl><id>.js`). */
  id: string
  /** Human-readable name shown in the Settings panel. */
  name: string
  /** Short explanation shown under the name in the Settings panel. */
  description?: string
  /**
   * Starts a group with this heading in the Settings panel, such as `Frameworks`. The manifests
   * that follow belong to it until one starts another group.
   */
  group?: string
  /**
   * Id of the early framework hook whose detection suggests this plugin, such as `react`.
   * The Settings panel highlights the integration when {@link PluginsApi.detectedHooks}
   * contains it.
   */
  hook?: string
  /**
   * Subresource integrity hash of the plugin bundle, such as `sha384-...`. When set, the
   * browser refuses to run a bundle whose contents do not match.
   */
  integrity?: string
}

/** A plugin currently added to the devtools, as reported by {@link PluginsApi.list}. */
export interface PluginInfo {
  /** The plugin's {@link HinanoPlugin.id}. */
  id: string
  /** The plugin's {@link HinanoPlugin.name}. */
  name: string
  /** Whether the plugin has a `render` function and therefore a tab. */
  hasPanel: boolean
  /** Ships with the bundle as a lazy integration listed in {@link PluginsApi.manifests}. */
  builtin: boolean
  /** Added when hinano started, such as the default panels. */
  preset: boolean
}

/**
 * Lists, loads and removes plugins at runtime. Available as `context.plugins` and as
 * `instance.plugins` on the devtools instance.
 */
export interface PluginsApi {
  /** Returns the plugins that are currently added, in the order they were added. */
  list(): PluginInfo[]

  /**
   * Returns the lazy integrations bundled with this build, whether or not they are loaded.
   * Empty when hinano is used from npm, since there are no separately served plugin files.
   */
  manifests(): readonly PluginManifest[]

  /**
   * Whether a plugin with this id is currently added.
   *
   * @param id - The plugin's {@link HinanoPlugin.id}.
   */
  isLoaded(id: string): boolean

  /**
   * Loads a bundled plugin by id, or any script or ES module by URL, and adds the plugin it
   * contains.
   *
   * Classic scripts are expected to hand their plugin over with {@link registerPlugin}.
   * Modules (`type: 'module'` or a `.mjs` URL) are imported and their `default` or `plugin`
   * export is added. Concurrent calls for the same URL share one request; a failed load can
   * be retried.
   *
   * @param idOrUrl - A {@link PluginManifest.id}, or an absolute or relative URL.
   * @param options - `type` picks between a classic `<script>` and a dynamic `import()`.
   * It only applies to URLs: bundled ids always load as classic scripts checked against their
   * integrity hash.
   * @returns Resolves once the file has run, or right away when a plugin with that id was
   * already added some other way, such as a default panel. Rejects when the id is unknown,
   * the request fails, or the integrity check does not match.
   *
   * @remarks
   * Pages with a strict Content Security Policy must allow the plugin's origin in
   * `script-src`. Classic scripts get the nonce of the hinano script tag automatically.
   *
   * @example
   * await context.plugins.load('react')
   * await context.plugins.load('https://cdn.example.com/my-plugin.js')
   */
  load(idOrUrl: string, options?: { type?: 'script' | 'module' }): Promise<void>

  /**
   * Removes a plugin: runs its cleanups, removes its tab and uninstalls its page-side
   * domains. Does nothing for unknown ids.
   *
   * @param id - The plugin's {@link HinanoPlugin.id}.
   */
  remove(id: string): void

  /** Ids of bundled plugins that load automatically on the next visit. */
  autoload(): readonly string[]

  /**
   * Adds or removes a bundled plugin from the autoload list stored in `localStorage`. Only
   * ids from {@link PluginsApi.manifests} are accepted; other ids are ignored so a URL can
   * never be autoloaded. Does not load or remove the plugin right now.
   *
   * @param id - A {@link PluginManifest.id}.
   * @param enabled - Whether the plugin should load on the next visit.
   */
  setAutoload(id: string, enabled: boolean): void

  /**
   * Ids of early framework hooks that have seen their framework on this page, such as
   * `react` once a React renderer registered itself.
   */
  detectedHooks(): string[]

  /**
   * Every early framework hook hinano knows, and whether the user left it enabled.
   *
   * @returns One entry per hook, in install order.
   *
   * @example
   * context.plugins.hooks().filter((hook) => !hook.enabled)
   */
  hooks(): Array<{ id: string; enabled: boolean }>

  /**
   * Turns an early framework hook on or off in the settings stored in `localStorage`. Hooks
   * are installed before the page's frameworks load, so the change applies on the next page
   * load; nothing is installed or removed right now.
   *
   * @param id - A hook id, such as `react`.
   * @param enabled - Whether the hook is installed on the next page load.
   *
   * @remarks
   * Honoured wherever hinano installs the hooks itself: the script-tag bundle, the bundler
   * integrations and `installEarlyHooks`. Importing `@hinano/devtools/hooks/auto` or calling
   * `installHooks` directly ignores it.
   */
  setHookEnabled(id: string, enabled: boolean): void

  /**
   * Calls `listener` after a plugin is added or removed, or the autoload list or the enabled
   * hooks change.
   *
   * @returns A function that stops the notifications.
   */
  subscribe(listener: () => void): Unsubscribe
}

/** The devtools window as seen by one plugin. Available as `context.ui`. */
export interface UiApi {
  /**
   * Shadow root that holds the devtools UI. Inject plugin styles here with
   * {@link injectStyle}, since page styles do not reach inside it and plugin styles do not
   * leak out.
   *
   * @remarks
   * Throws while the devtools are not mounted yet. The UI mounts once `document.body`
   * exists, so it is always available in `render`, but `setup` can run before that when
   * hinano starts from a script in `<head>`.
   */
  readonly root: ShadowRoot

  /**
   * CSP nonce taken from the hinano script tag or passed as the `nonce` option, if the page
   * uses one. Pass it to {@link injectStyle} and to any `<script>` or `<style>` you create.
   */
  readonly nonce: string | undefined

  /** The resolved theme, after applying the system preference to a `system` setting. */
  theme(): Theme

  /**
   * Calls `listener` whenever the resolved theme changes. It is not called with the current
   * theme on subscribe; read {@link UiApi.theme} for that.
   *
   * @returns A function that stops the notifications.
   */
  onThemeChange(listener: (theme: Theme) => void): Unsubscribe

  /**
   * The theme setting in effect, which may be `system`: the user's choice from Settings, or
   * the configured `theme` option while the user has not picked one.
   */
  themeSetting(): ThemeSetting

  /**
   * Changes the theme setting for the whole devtools and persists it as the user's choice,
   * which from then on takes precedence over the configured `theme` option.
   *
   * @param value - `light`, `dark`, or `system` to follow the OS.
   */
  setThemeSetting(value: ThemeSetting): void

  /** The size of the devtools window's content, where `1` is the default size. */
  scale(): number

  /**
   * Changes the size of the devtools window's content, like **Settings › Appearance ›
   * Size**, and persists it.
   *
   * @param value - Scale factor, limited to the range `0.5` to `2`.
   */
  setScale(value: number): void

  /** Moves the floating launcher button back to its default corner. */
  resetLauncher(): void

  /** Whether the devtools window is open, regardless of which tab is selected. */
  isOpen(): boolean

  /**
   * Whether this plugin's panel is on screen: the window is open and its tab is selected.
   * Always `false` for plugins without `render`.
   */
  isActive(): boolean

  /**
   * Calls `listener` when {@link UiApi.isActive} flips, for example to pause polling while
   * the panel is hidden. It is not called with the current state on subscribe.
   *
   * @returns A function that stops the notifications.
   *
   * @example
   * render(container, context) {
   *   const poll = () => refresh(container)
   *   let timer = context.ui.isActive() ? setInterval(poll, 1000) : undefined
   *   const off = context.ui.onVisibilityChange((active) => {
   *     clearInterval(timer)
   *     timer = active ? setInterval(poll, 1000) : undefined
   *   })
   *   return () => {
   *     off()
   *     clearInterval(timer)
   *   }
   * }
   */
  onVisibilityChange(listener: (active: boolean) => void): Unsubscribe

  /**
   * Shows a small count or label on the plugin's tab, such as the number of errors. Pass
   * nothing, `undefined` or an empty string to clear it. `0` is shown as `0`, so pass
   * `count || undefined` to hide a zero count.
   */
  setBadge(value?: string | number): void

  /**
   * Opens the devtools window.
   *
   * @param pluginId - Selects this plugin's tab. Unknown ids and plugins without a panel
   * only open the window. Pass `context.id` to show your own panel.
   */
  show(pluginId?: string): void

  /** Closes the devtools window. Plugins keep running. */
  hide(): void
}

/**
 * Everything the host hands to a plugin. Passed to {@link HinanoPlugin.setup} and
 * {@link HinanoPlugin.render}; both receive the same object for the lifetime of the plugin.
 */
export interface PluginContext {
  /** The plugin's own {@link HinanoPlugin.id}. */
  readonly id: string
  /** Version of the running hinano build, such as `0.3.1`. */
  readonly version: string
  /** The host's {@link API_VERSION}, which may be newer than the one the plugin was built with. */
  readonly apiVersion: number
  /**
   * Protocol session connected to the page agent. Use it to call page-side domains, both the
   * built-in ones such as `Runtime` and the ones your plugin installs through
   * {@link HinanoPlugin.agent}.
   *
   * @see {@link callInPage} and {@link evaluateValue} for quick page access.
   */
  readonly session: Session
  /** Event bus shared by all plugins. */
  readonly events: EventBus
  /** Named actions shared by all plugins. */
  readonly commands: CommandRegistry
  /** Long-lived objects shared by all plugins. */
  readonly services: ServiceRegistry
  /** Contribution lists shared by all plugins, such as Settings sections. */
  readonly extensions: ExtensionRegistry
  /** `localStorage` namespaced to this plugin. */
  readonly storage: PluginStorage
  /** Runtime plugin management. */
  readonly plugins: PluginsApi
  /** The devtools window as seen by this plugin. */
  readonly ui: UiApi

  /**
   * Returns the early framework hook with the given id, if hinano installed it before the
   * framework loaded. Same as {@link getHook}.
   *
   * @param id - Hook id, such as `react`.
   */
  hook<T = unknown>(id: string): T | undefined
}

/**
 * A hinano plugin. Every part is optional except `id` and `name`, so a plugin can be
 * page-side only, headless, or a full panel.
 *
 * Lifecycle:
 * 1. When the plugin is added, its {@link HinanoPlugin.agent} domains are installed into the
 *    page agent, then {@link HinanoPlugin.setup} runs once.
 * 2. The first time its tab is shown, {@link HinanoPlugin.render} runs once. The panel then
 *    stays mounted while hidden, so it keeps its state across tab switches.
 * 3. When the plugin is removed, replaced by another plugin with the same id, or the
 *    devtools are destroyed, the render cleanup runs, then the setup cleanup, then the agent
 *    domains are uninstalled.
 *
 * @see {@link definePlugin}
 */
export interface HinanoPlugin {
  /**
   * Unique id, used for storage namespacing, tab selection and command prefixes. Adding a
   * plugin with an id that is already loaded removes the old one first.
   */
  id: string
  /** Label shown on the tab and in the Settings panel. */
  name: string
  /**
   * Contract version the plugin was built against. Set automatically by
   * {@link definePlugin}; plugins with a version newer than the host's are refused.
   *
   * @default API_VERSION
   */
  apiVersion?: number
  /**
   * Tab position. Lower numbers come first. The default panels use 10 (Console) to 60
   * (Info), and Settings uses 1000 to stay last.
   *
   * @default 100
   */
  order?: number
  /**
   * Page-side protocol domains, installed into the agent when the plugin is added and
   * uninstalled when it is removed. Use them for code that must run in the page, such as
   * patching APIs or keeping references to page objects.
   *
   * @remarks
   * Domains of plugins passed to `init` are installed as soon as hinano starts, so they can
   * capture activity from page startup. Domains of plugins added later only see what
   * happens after that.
   */
  agent?: DomainFactory | DomainFactory[]
  /**
   * Runs once when the plugin is added, even if its panel is never opened. Register
   * services, commands, listeners and settings here.
   *
   * @param context - The plugin's context.
   * @returns An optional cleanup, run when the plugin is removed.
   *
   * @remarks
   * Errors thrown here are logged and the plugin is still added. The devtools UI may not be
   * mounted yet, so do not read `context.ui.root` synchronously.
   */
  setup?(context: PluginContext): void | Cleanup
  /**
   * Renders the panel the first time its tab is shown. Plugins without it get no tab.
   *
   * @param container - An empty element inside the devtools shadow root that fills the panel
   * area. It is hidden, not removed, while another tab is selected.
   * @param context - The same context passed to `setup`.
   * @returns An optional cleanup, run when the plugin is removed.
   *
   * @remarks
   * Errors thrown here replace the panel content with an error message.
   */
  render?(container: HTMLElement, context: PluginContext): void | Cleanup
}

/**
 * Declares a plugin and stamps it with the current contract version. It returns a shallow
 * copy and has no other side effects; hand the result to `init({ plugins })`, export it as
 * the default export of a module, or pass it to {@link registerPlugin} from a script tag.
 *
 * @param plugin - The plugin definition.
 * @returns The plugin with `apiVersion` set to {@link API_VERSION} unless it already had one.
 *
 * @example
 * import { definePlugin, h, injectStyle } from '@hinano/plugin-kit'
 *
 * export const clockPlugin = () =>
 *   definePlugin({
 *     id: 'clock',
 *     name: 'Clock',
 *     render(container, context) {
 *       const removeStyle = injectStyle(context.ui.root, '.clock { padding: 8px }', context.ui.nonce)
 *       const label = h('div', { className: 'clock' })
 *       container.append(label)
 *       const timer = setInterval(() => (label.textContent = new Date().toLocaleTimeString()), 1000)
 *       return () => {
 *         clearInterval(timer)
 *         removeStyle()
 *       }
 *     },
 *   })
 *
 * @see {@link HinanoPlugin} for the lifecycle.
 */
export function definePlugin(plugin: HinanoPlugin): HinanoPlugin {
  return { apiVersion: API_VERSION, ...plugin }
}
