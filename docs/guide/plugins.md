# Optional plugins

hinano ships integrations for popular frameworks and libraries, plus a few extra tools. They're not loaded until you ask for them, so they cost nothing otherwise.

## Turning them on

With the script tag, the bookmarklet or the bundler plugin, every integration below is already bundled:

- **From Settings:** open **Settings › Integrations** and tap **Load**. Mark it to load automatically and it will start on every page of the same origin.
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

| Id                | Package                          | What it shows                                                                       |
| ----------------- | -------------------------------- | ----------------------------------------------------------------------------------- |
| `react`           | `@hinano/plugin-react`           | Component tree, props, hooks and profiler.                                          |
| `vue`             | `@hinano/plugin-vue`             | Component tree and state, Pinia stores and the router.                              |
| `preact`          | `@hinano/plugin-preact`          | Component tree and state.                                                           |
| `solid`           | `@hinano/plugin-solid`           | Owner tree, signals and stores.                                                     |
| `svelte`          | `@hinano/plugin-svelte`          | Component tree and state.                                                           |
| `angular`         | `@hinano/plugin-angular`         | Component tree and change detection.                                                |
| `redux`           | `@hinano/plugin-redux`           | Actions, state, diffs and time travel. Also Zustand and other Redux DevTools users. |
| `tanstack-query`  | `@hinano/plugin-tanstack-query`  | The official TanStack Query devtools for your `QueryClient`.                        |
| `tanstack-router` | `@hinano/plugin-tanstack-router` | Routes, matches and router state.                                                   |
| `graphql`         | `@hinano/plugin-graphql`         | GraphQL operations from any client, plus the Apollo cache.                          |
| `three`           | `@hinano/plugin-three`           | three.js scenes, objects, materials and renderer info.                              |

React, Vue, Preact, Solid, Svelte, Redux and three.js rely on a small hook that hinano installs before the framework loads. If a panel says it can't find your app, make sure hinano runs first: put the script tag at the top of `<head>`, or use the bundler plugin. Hooks you don't need can be turned off in Settings.

TanStack Query and Router find clients and routers registered on the globals their own devtools use (`window.__TANSTACK_QUERY_CLIENT__` and `window.__TSR_ROUTER__`). With npm you can pass them directly: `tanstackQueryPlugin({ client })` and `tanstackRouterPlugin({ router })`.

## Tools

These panels mirror tools from Chrome DevTools' **More tools** menu.

| Id            | Package                      | What it does                                                                                                                     |
| ------------- | ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `performance` | `@hinano/plugin-performance` | Live charts of FPS, JS heap, DOM nodes and long-task blocking time, plus Web Vitals (LCP, INP, CLS, FCP, TTFB) with ratings.     |
| `sensors`     | `@hinano/plugin-sensors`     | Override geolocation (preset cities, custom coordinates, or errors) and device orientation; shows time zone and locale.          |
| `rendering`   | `@hinano/plugin-rendering`   | Show touches, highlight layout shift regions, outline elements, and emulate `prefers-color-scheme` and `prefers-reduced-motion`. |
| `animations`  | `@hinano/plugin-animations`  | List CSS animations, transitions and Web Animations; pause, slow to 25% or 10%, scrub and replay them.                           |
| `issues`      | `@hinano/plugin-issues`      | Collects page problems: CSP violations, deprecations, browser interventions, mixed content and failed loads.                     |

A few notes:

- **Performance** observes Web Vitals and long tasks from page load even if you open it later. What you see depends on the browser: the JS heap, CLS and long tasks are Chromium-only.
- **Sensors** overrides are saved and reapplied on the next load until you turn them off. On iOS, real orientation events need a permission prompt over HTTPS; the panel has a button for it.
- **Animations** reveals an animation's target in the Elements panel when you tap it.
- **Rendering** settings are saved and reapplied on the next load. Media emulation rewrites `@media` rules in same-origin stylesheets and patches `matchMedia`, so cross-origin stylesheets and styles inside shadow roots keep their real values. Layout shift regions are Chromium-only.
- **Issues** starts collecting as soon as the plugin is enabled and shows the count as a tab badge. Deprecation and intervention reports come from Chromium only; CSP violations, failed loads and mixed content work everywhere.
