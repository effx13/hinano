# Optional plugins

hinano ships integrations for popular frameworks and libraries, plus a few extra tools. They're not loaded until you ask for them, so they cost nothing otherwise.

## Turning them on

With the script tag, the bookmarklet or the bundler plugin, every integration below is already bundled:

- **From Settings:** open **Settings › Integrations** and tap **Load**. Tick **Load automatically** and it loads on every page of the same origin.
- **From the script tag:** `data-plugins="react,tanstack-query"`.
- **From the bundler plugin:** `hinano({ plugins: ['react'] })`.
- **From code:** `Hinano.init().then((hinano) => hinano.load('react'))`.

Each one is a separate file, `dist/plugins/<id>.js`, verified with Subresource Integrity when it loads.

With the [npm package](./npm), install the plugin package and pass it to `init`:

```ts
import { init } from '@hinano/devtools'
import { reactPlugin } from '@hinano/plugin-react'

init({ plugins: [reactPlugin] })
```

## Framework and library panels

| Id                | Package                          | What it shows                                                                                                                                             |
| ----------------- | -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `react`           | `@hinano/plugin-react`           | Component tree, props, hooks and profiler.                                                                                                                |
| `vue`             | `@hinano/plugin-vue`             | Component tree and state, Pinia stores and the router.                                                                                                    |
| `preact`          | `@hinano/plugin-preact`          | Component tree and state.                                                                                                                                 |
| `solid`           | `@hinano/plugin-solid`           | Owner tree, signals and stores.                                                                                                                           |
| `svelte`          | `@hinano/plugin-svelte`          | Component tree and state.                                                                                                                                 |
| `angular`         | `@hinano/plugin-angular`         | Component tree and change detection.                                                                                                                      |
| `redux`           | `@hinano/plugin-redux`           | Actions, state, diffs and time travel. Also Zustand and other Redux DevTools users.                                                                       |
| `tanstack-query`  | `@hinano/plugin-tanstack-query`  | The official TanStack Query devtools for your `QueryClient`.                                                                                              |
| `tanstack-router` | `@hinano/plugin-tanstack-router` | Routes, matches and router state.                                                                                                                         |
| `graphql`         | `@hinano/plugin-graphql`         | GraphQL operations from any client, plus the Apollo cache.                                                                                                |
| `three`           | `@hinano/plugin-three`           | three.js scenes, objects, materials and renderer info.                                                                                                    |
| `react-hook-form` | `@hinano/plugin-react-hook-form` | Every mounted React Hook Form form with its state, and each field’s value, error and dirty or touched flags. Validate, reset or show a field in the page. |

React, Vue, Preact, Solid, Svelte, Redux and three.js rely on a small hook that hinano installs before the framework loads. If a panel says it can't find your app, make sure hinano runs first: put the script tag at the top of `<head>`, or use the bundler plugin. A hook that gets in your app's way can be turned off under **Settings › Early hooks**; the change applies on the next reload.

TanStack Query and Router find clients and routers registered on the globals their own devtools use (`window.__TANSTACK_QUERY_CLIENT__` and `window.__TSR_ROUTER__`). With npm you can pass them directly: `tanstackQueryPlugin({ client })` and `tanstackRouterPlugin({ router })`.

The React, TanStack Query and TanStack Router panels run the official devtools UI in an iframe and start it with an inline script. On a page whose CSP doesn't allow inline scripts, they need a [nonce](./security#content-security-policy).

React Hook Form computes parts of `formState` only when the app reads them, and the panel does not turn them on. `isValid` shows as "not tracked" until the app reads it, and dirty flags the app does not read are worked out from the default values.

## Tools

These panels mirror tools from Chrome DevTools' **More tools** menu.

| Id           | Package                     | What it does                                                                                                                              |
| ------------ | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `sensors`    | `@hinano/plugin-sensors`    | Override geolocation (preset cities, custom coordinates, or errors) and device orientation; shows the time zone and locale the page sees. |
| `rendering`  | `@hinano/plugin-rendering`  | Show touches, highlight layout shift regions, outline elements, and emulate `prefers-color-scheme` and `prefers-reduced-motion`.          |
| `animations` | `@hinano/plugin-animations` | List CSS animations, transitions and Web Animations; pause, slow to 25% or 10%, scrub and replay them.                                    |

A few notes:

- **Sensors** overrides are saved and reapplied on the next load until you turn them off. Switching the location override on or off keeps the page's `watchPosition` ids valid, so running watches simply continue with the new source. The time zone and locale are shown for reference only and can't be overridden. On iOS, real orientation events need a permission prompt over HTTPS; the panel has a button for it.
- **Animations** reveals an animation's target in the Elements panel when you tap it. While a slower speed or pause-all is set, it wraps `Element.prototype.animate` so new animations are slowed too, and restores it at normal speed.
- **Rendering** settings are saved and reapplied on the next load. Media emulation rewrites `@media` rules in same-origin stylesheets and patches `matchMedia`, so cross-origin stylesheets and styles inside shadow roots keep their real values. Layout shift regions are Chromium-only.
