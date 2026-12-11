# Optional plugins

hinano ships integrations for popular frameworks and libraries, plus a few extra tools. They're not loaded until you ask for them, so they cost nothing otherwise.

## Turning them on

With the script tag, the bookmarklet or the bundler plugin, every integration below is already bundled:

- **From Settings:** open **Settings › Integrations** and tap **Load**. Tick **Load automatically** and it loads on every page of the same origin.
- **From the script tag:** `data-plugins="react,tanstack-query"`.
- **From the bundler plugin:** `hinano({ plugins: ['react'] })`.
- **From code:** `Hinano.init().then((hinano) => hinano.load('react'))`.

Each one is a separate file, `dist/plugins/<id>.js`, verified with Subresource Integrity when it loads.

With the [npm package](./npm), import the plugin from its subpath and pass it to `init`:

```ts
import { init } from '@hinano/devtools'
import { reactPlugin } from '@hinano/devtools/react'

init({ plugins: [reactPlugin] })
```

## Framework and library panels

| Id                | Import                             | What it shows                                                                                                                                             |
| ----------------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `react`           | `@hinano/devtools/react`           | Component tree, props, hooks and profiler.                                                                                                                |
| `vue`             | `@hinano/devtools/vue`             | Component tree and state, Pinia stores and the router.                                                                                                    |
| `preact`          | `@hinano/devtools/preact`          | Component tree and state.                                                                                                                                 |
| `solid`           | `@hinano/devtools/solid`           | Owner tree, signals and stores.                                                                                                                           |
| `svelte`          | `@hinano/devtools/svelte`          | Component tree and state.                                                                                                                                 |
| `angular`         | `@hinano/devtools/angular`         | Component tree and change detection.                                                                                                                      |
| `redux`           | `@hinano/devtools/redux`           | Actions, state, diffs and time travel. Also Zustand and other Redux DevTools users.                                                                       |
| `tanstack-query`  | `@hinano/devtools/tanstack-query`  | The official TanStack Query devtools for your `QueryClient`.                                                                                              |
| `tanstack-router` | `@hinano/devtools/tanstack-router` | Routes, matches and router state.                                                                                                                         |
| `graphql`         | `@hinano/devtools/graphql`         | GraphQL operations from any client, plus the Apollo cache.                                                                                                |
| `three`           | `@hinano/devtools/three`           | three.js scenes, objects, materials and renderer info.                                                                                                    |
| `react-hook-form` | `@hinano/devtools/react-hook-form` | Every mounted React Hook Form form with its state, and each field’s value, error and dirty or touched flags. Validate, reset or show a field in the page. |
| `swr`             | `@hinano/devtools/swr`             | SWR cache keys with their state, data, errors and request history, and buttons to revalidate or delete a key.                                             |
| `tanstack-form`   | `@hinano/devtools/tanstack-form`   | Every TanStack Form on the page: values, status, fields with their errors, and submissions; reset or force-submit a form. Development builds only.        |

React, Vue, Preact, Solid, Svelte, Redux and three.js rely on a small hook that hinano installs before the framework loads. If a panel says it can't find your app, make sure hinano runs first: put the script tag at the top of `<head>`, or use the bundler plugin. A hook that gets in your app's way can be turned off under **Settings › Early hooks**; the change applies on the next reload.

TanStack Query and Router find clients and routers registered on the globals their own devtools use (`window.__TANSTACK_QUERY_CLIENT__` and `window.__TSR_ROUTER__`). With npm you can pass them directly: `tanstackQueryPlugin({ client })` and `tanstackRouterPlugin({ router })`.

The React, TanStack Query and TanStack Router panels run the official devtools UI in an iframe and start it with an inline script. On a page whose CSP doesn't allow inline scripts, they need a [nonce](./security#content-security-policy).

React Hook Form computes parts of `formState` only when the app reads them, and the panel does not turn them on. `isValid` shows as "not tracked" until the app reads it, and dirty flags the app does not read are worked out from the default values.
The SWR panel needs SWR 2, and hinano has to run before SWR is imported. Revalidating goes through a mounted component, so a key that no component fetches keeps its data. Request history starts when the panel loads.
TanStack Form v1 reports its forms only in development builds, and only if hinano loads before the first form mounts or at most a few seconds after. Forms show up about 3 seconds after the first one mounts, which leaves TanStack Devtools time to connect first. A forced submit still runs the validators.

## Tools

These panels mirror tools from Chrome DevTools' **More tools** menu.

| Id                    | Import                                 | What it does                                                                                                                                                                                      |
| --------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sensors`             | `@hinano/devtools/sensors`             | Override geolocation (preset cities, custom coordinates, or errors) and device orientation; shows the time zone and locale the page sees.                                                         |
| `rendering`           | `@hinano/devtools/rendering`           | Show touches, highlight layout shift regions, outline elements, and emulate print, media features such as `prefers-color-scheme`, and vision deficiencies.                                        |
| `media`               | `@hinano/devtools/media`               | List every audio and video element with its state, buffered ranges, dropped frames, events and errors; play, mute, seek and change the speed.                                                     |
| `animations`          | `@hinano/devtools/animations`          | List CSS animations, transitions and Web Animations; pause, slow to 25% or 10%, scrub and replay them, see keyframes and edit timing.                                                             |
| `accessibility`       | `@hinano/devtools/accessibility`       | Scan the page with axe-core for WCAG 2.2 A/AA and best-practice problems, highlight failing elements, see the heading outline, landmarks and tab order with accessible names, and copy a report   |
| `changes`             | `@hinano/devtools/changes`             | Review, copy as CSS and revert the styles, CSS rules, attributes, text, HTML and storage you edited in hinano                                                                                     |
| `css-overview`        | `@hinano/devtools/css-overview`        | Capture an overview of the page's colors, contrast issues, fonts, unused declarations and media queries; record CSS coverage and copy unused rules.                                               |
| `performance-monitor` | `@hinano/devtools/performance-monitor` | Live graphs of frame rate, main-thread load, JS heap, DOM elements, requests and layout shifts, with an optional mini graph that stays on the page while hinano is closed.                        |
| `prefetch`            | `@hinano/devtools/prefetch`            | List prefetches, preloads and speculation rules with their size and whether they were used, and outline the page's links by prefetch status.                                                      |
| `recorder`            | `@hinano/devtools/recorder`            | Record clicks, typing, keys, scrolling and navigations, replay them, and export them as Chrome Recorder JSON, a Playwright test or a Puppeteer script.                                            |
| `request-conditions`  | `@hinano/devtools/request-conditions`  | Throttle the network (Fast 4G to Offline, or custom), and block, throttle, delay, fail or mock `fetch` and `XMLHttpRequest` calls by URL.                                                         |
| `search`              | `@hinano/devtools/search`              | Search the text of the page's HTML, scripts, stylesheets, requests and recorded responses, with match case and regular expressions.                                                               |
| `webaudio`            | `@hinano/devtools/webaudio`            | Lists audio contexts with their state, clock and latency, resumes or suspends them, explains why one is silent, and shows the node graph with live parameter values and an optional output meter. |

A few notes:

- **Sensors** overrides are saved and reapplied on the next load until you turn them off. Switching the location override on or off keeps the page's `watchPosition` ids valid, so running watches simply continue with the new source. The time zone and locale are shown for reference only and can't be overridden. On iOS, real orientation events need a permission prompt over HTTPS; the panel has a button for it.
- **Animations** reveals an animation's target in the Elements panel when you tap it. While a slower speed or pause-all is set, it wraps `Element.prototype.animate` so new animations are slowed too, and restores it at normal speed.
- **Media** records events from the moment it loads. A player outside the page, such as `new Audio()`, shows up once the page calls `play()` on it; to see those calls it wraps `HTMLMediaElement.prototype.play`, and it wraps `URL.createObjectURL`, `addSourceBuffer` and `changeType` to follow MediaSource players. All are restored when the plugin is removed. Players inside iframes are not listed. Codecs are shown only for MediaSource players, and bitrates are estimates that need browser support.
- **Rendering** settings are saved and reapplied on the next load. Media emulation rewrites `@media` rules in same-origin stylesheets and patches `matchMedia`, so cross-origin stylesheets and styles inside shadow roots keep their real values. Vision deficiencies filter the whole page, hinano included. Layout shift regions are Chromium-only.
- **Request conditions** only applies to `fetch` and asynchronous `XMLHttpRequest` calls made by the page. Page navigations, images, scripts and stylesheets loaded by HTML or CSS, requests inside workers and service workers, WebSocket, EventSource and `sendBeacon` are not affected. Blocked and mocked requests appear in the Network panel without a response body.
- **Performance monitor**: Main-thread load counts tasks over 50 ms in Chromium; Safari and Firefox do not report them, so there it is estimated from late timers. JS heap and layout shifts are Chromium-only.
- **Accessibility**: The Accessibility panel checks the top document and open shadow roots; it does not look inside iframes or closed shadow roots. A scan runs on the main thread, so a large page pauses briefly. Automatic checks find only part of a page's accessibility problems.
- **Changes**: The Changes panel lists edits made after it loads, so turn it on at startup to catch them all. It does not list changes the page makes or cookie, IndexedDB and Cache Storage edits, and the list is empty again after a reload.
- **CSS overview** can't read cross-origin stylesheets served without CORS, and skips contrast checks where the background can't be determined, such as text over an image. Coverage treats `a:hover` as used when the page has an `a`, doesn't evaluate `@container`, and measures parsed rules, so sizes differ from the files. JavaScript coverage isn't possible from inside a page.
- **Prefetch** can only show what the browser exposes: cross-origin sizes need `Timing-Allow-Origin`, rules sent in a `Speculation-Rules` header are invisible, and Safari ignores `rel=prefetch`. To see that a page was used after a full navigation, the plugin has to load on that page too, so tick **Load automatically**.
- **Recorder** never records passwords, one-time codes or card fields, and asks for them on replay. To continue across page loads it has to load with the page, so tick **Load automatically**. A replay's events come from script, so it can't choose files, answer permission prompts, open pop-ups or trigger `:hover`, and frames, dragging and long presses are not recorded.
- **Search** cannot read files on other origins that don't allow it (CORS), and lists them as not searched. Response bodies are searched only for `fetch` and `XMLHttpRequest` calls the Network panel recorded. Shadow roots and source maps are not searched. Add `file:name` to a query to search only files with that name, or `-file:name` to leave them out.
- **WebAudio** sees contexts and nodes from the moment it loads, so load it automatically or name it in `data-plugins`. A context made earlier appears when it next creates or connects a node or is resumed, without what it did before. It wraps the Web Audio constructors and methods while loaded and needs iOS 14.5 or later.
