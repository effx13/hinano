# Script tag (CDN)

The script-tag build is a single file, `hinano.js`, that you can drop into any page. Put it first in `<head>` so it runs before your app:

::: code-group

```html [jsDelivr]
<script src="https://cdn.jsdelivr.net/npm/@hinano/devtools@1/dist/hinano.js"></script>
```

```html [unpkg]
<script src="https://unpkg.com/@hinano/devtools@1/dist/hinano.js"></script>
```

:::

That's all. Once the page has loaded and the browser is idle, hinano starts and shows its launcher button.

::: tip Use the full file path
`hinano.js` loads `hinano-ui.js`, panel files and plugins from the same directory it was served from, so always point at `.../dist/hinano.js` rather than the bare package URL. Pin an exact version (for example `@1.0.0`) if you want to be sure all files come from the same release.
:::

## Script attributes

Configure the script tag with `data-*` attributes:

| Attribute                    | Effect                                                                                                      |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `data-open="true"`           | Loads the UI right away and opens the window, instead of waiting for the page to go idle.                   |
| `data-auto="false"`          | Doesn't start the UI. Capture still runs; call `Hinano.init()` yourself when you want the devtools.         |
| `data-plugins="react,redux"` | Loads these bundled integrations as soon as the UI starts. See [Optional plugins](./plugins) for the ids.   |
| `data-theme="dark"`          | Initial theme: `light`, `dark` or `system`.                                                                 |
| `data-hooks="false"`         | Skips the early framework hooks (React DevTools hook and similar). Use only if they conflict with your app. |
| `nonce="..."`                | Reused for every script and style hinano injects, so it works under a nonce-based CSP.                      |

```html
<script
  src="https://cdn.jsdelivr.net/npm/@hinano/devtools@1/dist/hinano.js"
  data-plugins="react,tanstack-query"
  data-theme="dark"
></script>
```

## Start on demand

Capture starts as soon as the script runs, but you can delay the UI until you need it, for example only when the URL contains `?debug`:

```html
<script
  src="https://cdn.jsdelivr.net/npm/@hinano/devtools@1/dist/hinano.js"
  data-auto="false"
></script>
<script>
  if (location.search.includes('debug')) Hinano.init({ defaultOpen: true })
</script>
```

Logs and requests from before `Hinano.init()` still show up, because the agent was recording all along.

## The `Hinano` global

The script defines one public global, `Hinano` (internal state lives under a few `__HINANO_*__` keys):

| Member                          | Description                                                                                                                                                                                                                                          |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Hinano.init(options?)`         | Starts the UI and resolves with the [instance](../reference/api#hinanoinstance). Calling it again resolves with the same instance and ignores new options. Rejects if `hinano-ui.js` can't load (for example, blocked by CSP); a later call retries. |
| `Hinano.get()`                  | The running instance, or `undefined` before the UI starts.                                                                                                                                                                                           |
| `Hinano.destroy()`              | Removes the UI and runs plugin cleanups. Capture keeps running, so the next `init()` shows everything in between.                                                                                                                                    |
| `Hinano.definePlugin(plugin)`   | Declares a plugin. See [Writing a plugin](../reference/writing-plugins).                                                                                                                                                                             |
| `Hinano.registerPlugin(plugin)` | Adds a plugin to the running devtools, or queues it until they start.                                                                                                                                                                                |
| `Hinano.version`                | Version of the loaded bundle.                                                                                                                                                                                                                        |

`Hinano.init()` accepts the same [options](../reference/api#options) as `init` from the npm package. The default panels are always included, and `plugins` are added after them.

```js
Hinano.init().then((hinano) => {
  hinano.load('react')
  hinano.show('console')
})
```

## Self-hosting

To serve hinano from your own origin, copy the whole `dist` directory of `@hinano/devtools` (it contains `hinano.js`, `hinano-ui.js` and `plugins/`) and point the script tag at your copy. The files must stay together. The [bundler plugin](./bundlers) does this for you.
