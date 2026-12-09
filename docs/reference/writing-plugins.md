# Writing a plugin

Every hinano panel, including Console and Network, is a plugin. Yours use the same API, from `@hinano/plugin-kit`.

```sh
npm install -D @hinano/plugin-kit
```

## A first plugin

A plugin is an object with an `id`, a `name` and, if it has a tab, a `render` function. Wrap it in `definePlugin`, which stamps the contract version on it:

```ts
import { definePlugin, evaluateValue } from '@hinano/plugin-kit'

export const buildInfoPlugin = definePlugin({
  id: 'build-info',
  name: 'Build',
  render(container, context) {
    const output = document.createElement('pre')
    container.append(output)
    evaluateValue<string>(context.session, 'window.APP_VERSION').then((version) => {
      output.textContent = `App ${version}\nhinano ${context.version}`
    })
    return () => output.remove()
  },
})
```

Then add it:

```ts
import { init } from '@hinano/devtools'
import { buildInfoPlugin } from './build-info'

init({ plugins: [buildInfoPlugin] })
```

`plugins/hello` in the repository is a complete example: it renders page details and calls the page agent with `Runtime.evaluate`, and builds both an npm module and a standalone script.

## Lifecycle

1. When the plugin is added, its `agent` domains are installed into the page agent, then `setup(context)` runs once, even if the tab is never opened. Register listeners, commands and settings here.
2. The first time its tab is shown, `render(container, context)` runs once. The panel stays mounted while hidden, so it keeps its state across tab switches. Plugins without `render` get no tab.
3. When the plugin is removed, replaced by another with the same id, or the devtools are destroyed, the render cleanup runs, then the setup cleanup, then the agent domains are uninstalled.

`setup` and `render` can each return a cleanup function. Errors thrown in `setup` are logged and the plugin is still added; errors in `render` replace the panel with an error message.

### Plugin fields

| Field        | Description                                                                                                     |
| ------------ | --------------------------------------------------------------------------------------------------------------- |
| `id`         | Unique id, used for storage namespacing and tab selection. Adding a plugin with a loaded id replaces it.        |
| `name`       | Label on the tab and in Settings.                                                                               |
| `order`      | Tab position. Lower comes first. Default panels use 10 (Console) to 60 (Info), Settings uses 1000. Default 100. |
| `agent`      | Page-side protocol domains, for code that must run in the page, such as patching APIs.                          |
| `setup`      | Runs once when the plugin is added.                                                                             |
| `render`     | Renders the panel the first time its tab opens.                                                                 |
| `apiVersion` | Set by `definePlugin`. Hosts refuse plugins built against a newer contract.                                     |

## The plugin context

`setup` and `render` receive the same `context`:

| Member                        | What it's for                                                                                                               |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `session`                     | Protocol session to the page agent. Call `Runtime.evaluate` and other methods, or your own domains.                         |
| `events`                      | Event bus shared by all plugins (`emit`, `on`).                                                                             |
| `commands`                    | Named actions other plugins can call.                                                                                       |
| `services`                    | Long-lived objects shared between plugins.                                                                                  |
| `extensions`                  | Contribution lists, such as `settings.section` for adding a block to Settings.                                              |
| `storage`                     | `localStorage` namespaced to your plugin (`get`, `set`, `remove`), safe in private browsing.                                |
| `plugins`                     | List, load and remove plugins at runtime, and manage autoload and early hooks. See the [API reference](./api#plugins).      |
| `ui`                          | The devtools window: `root` (the shadow root), `nonce`, `theme()` and `onThemeChange`, `show`, `hide`, `setBadge` and more. |
| `hook(id)`                    | An early framework hook such as `react`, if hinano installed it before the framework loaded.                                |
| `id`, `version`, `apiVersion` | Your plugin's id, the hinano version, and the host's contract version.                                                      |

## Styles

The UI lives in a shadow root, so page styles don't reach your panel and your styles don't leak out. Inject CSS into `context.ui.root` with `injectStyle`, passing the nonce so it works under a strict CSP:

```ts
import { definePlugin, h, injectStyle } from '@hinano/plugin-kit'

export const clockPlugin = definePlugin({
  id: 'clock',
  name: 'Clock',
  render(container, context) {
    const removeStyle = injectStyle(context.ui.root, '.clock { padding: 8px }', context.ui.nonce)
    const label = h('div', { className: 'clock' })
    container.append(label)
    const timer = setInterval(() => (label.textContent = new Date().toLocaleTimeString()), 1000)
    return () => {
      clearInterval(timer)
      removeStyle()
    }
  },
})
```

Use the `--hinano-*` CSS variables (for example `--hinano-muted` and `--hinano-font-mono`) to match the current theme.

## Talking to the page

- `evaluateValue(session, expression)` evaluates an expression in the page and returns the result as JSON.
- `callInPage(session, fn, ...args)` runs a self-contained function in the page with JSON arguments.
- `context.session.send(method, params)` calls any protocol method directly.

`evaluateValue` and `callInPage` send source text that the page agent runs with `eval`, so a page whose CSP has no `'unsafe-eval'` blocks them. An `agent` domain has no such limit: it is ordinary code that runs in the page. Define one for anything that must work under a strict CSP, or that has to run from the start, such as patching an API to record calls. See `packages/agent` and the built-in plugins for examples.

When a panel holds a page object, such as an element, and needs a protocol `objectId` for it, use `createObjectAccess()` from `@hinano/agent` and list its `domain` in your plugin's `agent`. It reaches the agent's object store directly, without evaluating code.

## Settings

Add a section to the Settings panel with simple fields saved in your plugin's storage:

```ts
setup(context) {
  return context.extensions.contribute('settings.section', {
    id: context.id,
    title: 'My plugin',
    fields: [{ key: 'verbose', label: 'Verbose logging', type: 'boolean' }],
  })
}
```

Read the value with `context.storage.get('verbose', false)`. For anything custom, pass `render(container)` instead of or next to `fields`.

## Loading heavy panels lazily

Keep the plugin object small and load the panel's code the first time the tab opens with `lazy` and `mountLazy`. `mountLazy` shows "Loading…" and a retry button on failure:

```ts
import { definePlugin, lazy, mountLazy } from '@hinano/plugin-kit'

const loadPanel = lazy(() => import('./panel'))

export const myTool = definePlugin({
  id: 'my-tool',
  name: 'My tool',
  render: (container, context) =>
    mountLazy(container, loadPanel, (panel) => panel.mount(container, context)),
})
```

## Shipping a plugin as a script

Plugins don't have to be bundled with your app. A classic script can register one with `registerPlugin`. If hinano is already running, the plugin is added right away; otherwise it waits until hinano starts:

```html
<script src="https://cdn.jsdelivr.net/npm/@hinano/devtools@1/dist/hinano.js"></script>
<script>
  Hinano.registerPlugin(
    Hinano.definePlugin({
      id: 'build-info',
      name: 'Build',
      render(container) {
        container.textContent = 'Commit abc123'
      },
    }),
  )
</script>
```

You can also load a plugin by URL, from code or from **Settings › Load script**. A classic script should call `registerPlugin`; an ES module should export the plugin as `default` or `plugin`:

```ts
hinano.load('https://example.com/my-plugin.js')
hinano.load('https://example.com/my-plugin.mjs', { type: 'module' })
```

## Strict CSP and Trusted Types

hinano is often loaded into pages with a strict Content Security Policy. A plugin that follows a few rules works there too:

- **Pass the nonce.** Give `context.ui.nonce` to `injectStyle`, `createFrame` and any `<script>` you create yourself.
- **No `style` attributes.** `h('div', { style })` applies both string and object styles through the CSSOM, which a CSP doesn't block. Avoid `setAttribute('style', …)` and inline styles in HTML strings.
- **Copy inside the shadow root.** `copyText(text, context.ui.root)` keeps its fallback textarea out of the page. It resolves to `true` when the copy worked.
- **Wrap what Trusted Types guard.** On pages that send `require-trusted-types-for 'script'`, assigning a plain string to `script.src`, a script's text, `innerHTML` or `iframe.srcdoc` throws. `trustedScriptUrl`, `trustedScript` and `trustedHtml` pass the value through hinano's `hinano` policy and return it unchanged where Trusted Types don't exist. They don't sanitize anything, so only pass values you trust.

```ts
import { trustedHtml, trustedScriptUrl } from '@hinano/plugin-kit'

const script = document.createElement('script')
script.src = trustedScriptUrl('https://cdn.example.com/widget.js')
if (context.ui.nonce) script.nonce = context.ui.nonce

const preview = document.createElement('iframe')
preview.srcdoc = trustedHtml('<!doctype html><p>Preview</p>')
```

`createFrame` makes a same-origin `about:blank` iframe. It keeps a third-party UI's styles, portals and event delegation away from both the page and hinano, but it is not a sandbox: scripts in the frame can reach the page, and the page's CSP applies to them. Inline scripts passed as `{ text }` need the nonce.

See [Security & isolation](../guide/security#content-security-policy) for what hinano itself needs from a CSP.

## Helpers

`@hinano/plugin-kit` also exports small utilities the built-in panels use, all tree-shakeable:

- DOM: `h`, `injectStyle`, `observeSize`
- Timing: `debounce`, `throttle`, `frameThrottle`, `sleep`
- Globals: `waitForGlobal`, `onGlobalAssigned`, `patchMethod`
- Data: `formatBytes`, `formatDuration`, `safeStringify`, `toPlain`, `createRingBuffer`
- Browser: `copyText`, `downloadText`, `createStorage`, `isMobile`, `isSafeUrl`
- State: `createEmitter`, `createState`, `createDisposables`
- Frames: `createFrame` and `frameGlobals`, for running a third-party UI (such as an official devtools bundle) in an iframe of its own
- Trusted Types: `trustedScriptUrl`, `trustedHtml`, `trustedScript`

Each export has detailed JSDoc, so your editor shows usage and examples inline.

## Adding your plugin to hinano {#in-tree-plugins}

If your plugin would be useful to other people (a framework, a state library, a protocol), send a pull request that adds it under `plugins/` instead of publishing it separately. hinano treats plugins the way Linux treats drivers: a plugin in the tree is released with the other packages, tested in CI, and updated together with the plugin API when it changes. Plugins that can't be public, such as company-internal ones, can stay outside the repository as before, and everything on this page applies to them as well.

An in-tree plugin needs:

- A package in `plugins/<id>` named `@hinano/plugin-<id>`. Use `plugins/redux` as a reference.
- A `hinano.plugin` manifest in `package.json`. `bundle` is the path of the standalone script that calls `registerPlugin` (built from `src/register.ts`). `hook` is optional: when that early hook detects its framework, Settings lists the plugin first.

  ```json
  {
    "hinano": {
      "plugin": {
        "id": "redux",
        "name": "Redux",
        "description": "Redux actions, state, diffs and time travel",
        "bundle": "dist/redux.js",
        "hook": "redux"
      }
    }
  }
  ```

- An entry in the `devDependencies` of `@hinano/devtools`. The build copies the bundle to `dist/plugins/<id>.js`, computes its SRI hash and lists it under **Settings › Integrations**.
- A small bundle. Don't copy modules that `hinano.js` already contains (`@hinano/agent`, `@hinano/protocol`, `@hinano/hooks`) into it; read them from the shared runtime, which `shared: true` in the bundle build config does.
- Unit tests (`vitest`), a `README.md`, and a row in the tables in `docs/guide/plugins.md` and `docs/ko/guide/plugins.md`.
- A changeset.

Before you open the pull request, go through the checklist in [CONTRIBUTING](https://github.com/eFFx/hinano/blob/main/CONTRIBUTING.md).
