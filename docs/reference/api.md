# API

A summary of the public API of `@hinano/devtools`. Every export has detailed JSDoc, so your editor shows the full description and examples.

## Functions

### `init(options?)`

Starts hinano with the default panels and any plugins you pass, and mounts the launcher button once `document.body` exists. Returns the running [instance](#hinanoinstance).

Call it as early as possible so console output, errors and requests from startup are captured. Only one instance exists at a time: calling `init` again returns the same instance and ignores the new options.

```ts
import { init } from '@hinano/devtools'

if (import.meta.env.DEV) init()
```

### `get()`

Returns the instance created by `init`, or `undefined` when hinano isn't running. Use it from code that shouldn't start hinano itself.

### `destroy()`

Removes the UI, runs every plugin's cleanups and disconnects the session. The page agent created by `init` is disposed too, which restores the patched `console`, `fetch`, XHR and storage APIs. An agent you passed in through `options.agent` is left running. Does nothing when hinano isn't running.

### `mount(options?)`

Reference-counted `init` for components. The first call creates the devtools; later calls reuse them. It returns a release function, and hinano is destroyed one task after every release function has been called, so a component that remounts right away (React Strict Mode, hot reload) keeps the same instance. The [framework components](../guide/frameworks) use it.

### `defaultPlugins()`

Creates fresh instances of the default panels: Console, Elements, Network, Resources, Sources, Performance, Issues, Info and Settings. Use it with `init({ defaults: false })` to filter or reorder them.

### `agentDomains(plugins)`

Collects the page-side protocol domains of the given plugins plus the `Runtime` domain. Pass the result to `createAgent` from `@hinano/plugin-kit/agent` to start capturing before the UI exists:

```ts
import { createAgent } from '@hinano/plugin-kit/agent'
import { agentDomains, defaultPlugins, init } from '@hinano/devtools'

const plugins = defaultPlugins()
const agent = createAgent({ domains: agentDomains(plugins) })
init({ defaults: false, plugins, agent })
```

### `installEarlyHooks()`

Installs the early framework hooks, skipping the ones turned off under **Settings › Early hooks**. Call it before your framework loads when you start hinano later. Hooks that are already installed are left alone.

### `createHinano(version, options?)`

Creates an instance with only the plugins you pass, without the default panels. For custom builds; most apps should use `init`.

### Also exported

- `definePlugin` and `registerPlugin`, see [Writing a plugin](./writing-plugins).
- The default panel factories: `consolePlugin`, `elementsPlugin`, `networkPlugin`, `resourcesPlugin`, `sourcesPlugin`, `performancePlugin`, `issuesPlugin`, `infoPlugin`, `settingsPlugin`.
- `version`, the installed package version.
- Types: `InitOptions`, `HinanoOptions`, `HinanoInstance`, `HinanoPlugin`, `PluginContext`, `PluginManifest`.

## Options

Options for `init`, `mount`, `Hinano.init` and the framework components.

| Option          | Default                    | Description                                                                                                                                                                                           |
| --------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `defaults`      | `true`                     | Include the default panels. Set to `false` to start with only `plugins`. Not available in `Hinano.init`, which always includes them.                                                                  |
| `plugins`       | `[]`                       | Plugins to add, in order, after the default panels. Plugins queued with `registerPlugin` before hinano started are added first.                                                                       |
| `defaultOpen`   | last state                 | Whether the window starts open. When omitted, it reopens if it was open when the page was last left.                                                                                                  |
| `theme`         | `'system'`                 | Default theme: `'light'`, `'dark'` or `'system'`. Used until the user picks a theme in Settings. Their choice is saved in `localStorage` per origin and always wins; this option never overwrites it. |
| `nonce`         | —                          | CSP nonce for the scripts and fallback styles hinano injects, also exposed to plugins as `context.ui.nonce`.                                                                                          |
| `container`     | `document.documentElement` | Element the devtools host is appended to. The default sits outside `<body>`, so the devtools survive apps that replace the body (Turbo, htmx) and body transforms.                                    |
| `hooks`         | `true`                     | Set to `false` to skip installing early framework hooks.                                                                                                                                              |
| `agent`         | new agent                  | Reuse an agent created earlier, so the panels show what it captured before the UI started. Not a prop of the framework components.                                                                    |
| `manifests`     | `[]`                       | Bundled plugins that can be loaded later by id and are listed in Settings. The script-tag build fills this in; npm users rarely need it.                                                              |
| `pluginBaseUrl` | —                          | Base URL bundled plugin files are served from, ending with `/`. A manifest with id `react` is fetched from `<pluginBaseUrl>react.js`.                                                                 |

## HinanoInstance

Returned by `init`, `get`, `createHinano` and `Hinano.init()`.

| Member                    | Description                                                                                                                                                                                                                                                                                 |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `version`                 | Version of the hinano build.                                                                                                                                                                                                                                                                |
| `session`                 | Protocol session connected to the page agent, the same one plugins get.                                                                                                                                                                                                                     |
| `agent`                   | The page-side agent that captures console output, errors and requests.                                                                                                                                                                                                                      |
| `plugins`                 | Lists, loads and removes plugins, and manages autoload and early hooks. Same as `context.plugins`; see [below](#plugins).                                                                                                                                                                   |
| `show(pluginId?)`         | Opens the window, optionally on a given tab.                                                                                                                                                                                                                                                |
| `hide()`                  | Closes the window. Capture continues.                                                                                                                                                                                                                                                       |
| `toggle()`                | Opens the window if closed, closes it if open.                                                                                                                                                                                                                                              |
| `add(plugin)`             | Adds a plugin at runtime. A plugin with a loaded id replaces it; plugins built for a newer API version are refused with a warning.                                                                                                                                                          |
| `remove(pluginId)`        | Removes a plugin, its tab and its page-side domains.                                                                                                                                                                                                                                        |
| `load(idOrUrl, options?)` | Loads a bundled plugin by id, or any script or module by URL. `{ type: 'module' }` imports a URL as an ES module and adds its `default` or `plugin` export. Bundled ids always load as integrity-checked classic scripts. Resolves right away for the id of a plugin that is already added. |
| `destroy()`               | Removes the UI, runs plugin cleanups and disconnects the session. The agent is not disposed.                                                                                                                                                                                                |

### `plugins`

`hinano.plugins`, also passed to plugins as `context.plugins`.

| Member                        | Description                                                                                                                                             |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `list()`                      | The plugins that are currently added, in order, as `{ id, name, hasPanel, builtin, preset }`.                                                           |
| `manifests()`                 | The integrations bundled with this build, loaded or not. Empty with the npm package.                                                                    |
| `isLoaded(id)`                | Whether a plugin with this id is currently added.                                                                                                       |
| `load(idOrUrl, options?)`     | Same as `hinano.load`.                                                                                                                                  |
| `remove(id)`                  | Same as `hinano.remove`.                                                                                                                                |
| `autoload()`                  | Ids of bundled plugins that load automatically on the next visit.                                                                                       |
| `setAutoload(id, enabled)`    | Adds or removes a bundled plugin from the autoload list. Ids that aren't bundled are ignored, so a URL can never be autoloaded.                         |
| `detectedHooks()`             | Ids of early hooks that have seen their framework on this page, such as `react`.                                                                        |
| `hooks()`                     | Every early hook as `{ id, enabled }`, in install order.                                                                                                |
| `setHookEnabled(id, enabled)` | Turns an early hook on or off for the next page load, like the checkboxes under **Settings › Early hooks**. Nothing is installed or removed right away. |
| `subscribe(listener)`         | Calls `listener` when plugins are added or removed, or the autoload list or enabled hooks change. Returns a function that stops it.                     |

## Script-tag global

The script-tag build exposes `Hinano.init`, `Hinano.get`, `Hinano.destroy`, `Hinano.definePlugin`, `Hinano.registerPlugin` and `Hinano.version`. See [Script tag](../guide/script-tag#the-hinano-global). Unlike the npm `destroy`, `Hinano.destroy()` keeps capture running.

## Other packages

- `@hinano/bundler-plugin`: see [Bundler plugin](../guide/bundlers#options) for its options.
- `@hinano/react`, `@hinano/vue`, `@hinano/svelte`, `@hinano/solid`, `@hinano/preact`: see [Framework components](../guide/frameworks).
- `@hinano/plugin-kit`: see [Writing a plugin](./writing-plugins). `@hinano/plugin-kit/agent` and `@hinano/plugin-kit/protocol` are the page agent and the protocol behind it.
- `@hinano/devtools/hooks`: `installHooks`, to install chosen early hooks. Importing `@hinano/devtools/hooks/auto` installs all of them.
