# Browser support

hinano is built for the browsers people actually debug on: current phones, plus the older ones that still turn up in QA. Every file it loads is compiled to ES2019 for Chrome 80, Safari 13 and Firefox 78, and no polyfills are added, because a polyfill would change the page being debugged.

## Minimum versions

| Browser                                                       | Minimum     | Full layout from |
| ------------------------------------------------------------- | ----------- | ---------------- |
| Chrome, Edge, Android WebView, Chromium-based in-app browsers | 80          | 84               |
| Safari, iOS Safari, `WKWebView`, every browser on iOS         | 13 (iOS 13) | 14.1 (iOS 14.5)  |
| Firefox, Firefox for Android                                  | 78          | 78               |
| Samsung Internet                                              | 13.0        | 14.0             |

On iOS every browser and in-app browser uses the system WebKit, so the iOS version is what counts, not the app's version. Samsung Internet and other Chromium browsers behave like the Chromium version they are built on. Internet Explorer and the old EdgeHTML Edge are not supported.

What sets these numbers:

- **Syntax.** The files use ES2019 syntax and `import()`. That alone needs Chrome 66, Safari 11.1 and Firefox 67.
- **Safari 13** is the first Safari with Pointer Events, which the launcher and every drag handle use, and with `String.prototype.matchAll`.
- **Chrome 80 and Firefox 78** are the versions the build targets. Nothing older is tested.
- **Full layout.** Between the minimum and the second column, flexbox `gap` is missing, so toolbars and lists look more cramped. Everything still works.

A few details improve again on newer browsers, without changing what you can do:

| Detail                                                           | Chrome | Safari | Firefox |
| ---------------------------------------------------------------- | ------ | ------ | ------- |
| Styles added without a `<style>` element (see below)             | 80     | 16.4   | 101     |
| Tinted selection in Elements and Network (`color-mix()`)         | 111    | 16.2   | 113     |
| Info panel adapting to its own width (container queries)         | 105    | 16     | 110     |
| Scrolling a panel never scrolls the page (`overscroll-behavior`) | 80     | 16     | 78      |

Where constructable stylesheets are missing, hinano adds a `<style>` element inside its shadow root instead. On a page whose Content Security Policy restricts `style-src`, that element needs a [nonce](./security#content-security-policy).

Some optional panels need a little more:

| Panel                                  | Chrome | Safari | Firefox |
| -------------------------------------- | ------ | ------ | ------- |
| React, TanStack Query, TanStack Router | 86     | 14     | 78      |
| Animations                             | 84     | 14     | 78      |

The React and TanStack panels run the official devtools UIs of those projects, which follow their own browser support. Animations says so in the panel when the browser has no `document.getAnimations()`.

## Below the minimum

hinano does not break the page on a browser it cannot run in. What happens depends on how old the browser is:

- **Cannot parse ES2019** (Chrome before 66, Safari before 11.1, Firefox before 58): `hinano.js` fails with one syntax error in the console and none of it runs.
- **No `globalThis`** (Chrome before 71, Safari before 12.1, Firefox before 65): `hinano.js` stops with a `ReferenceError` on its first statement, before it has wrapped `console`, `fetch` or anything else.
- **Newer than that, but under the minimum:** `hinano.js` runs and records, but the UI is not supported. Depending on the browser it does not load, which logs a `[hinano]` error, or the launcher appears and does not react to taps (iOS 12).

In every case the page itself keeps working. In the first two, nothing of hinano is left behind: no global, no style, no wrapped API.

There is no legacy build. Compiling to older syntax would cost little, but the browsers it would reach also lack Pointer Events and other APIs the UI depends on, and patching those in would mean changing the page's globals. That is exactly what hinano promises not to do. For a device below the minimum, use remote debugging.

## Features by platform

Everything not listed here works the same in every supported browser: Console, Elements, Sources, Settings, and Network capture of `fetch`, `XMLHttpRequest`, `sendBeacon`, WebSocket, EventSource and resources the browser loads itself.

Numbers are the first version with the feature. "Chromium" means Chrome, Edge, Android WebView and Samsung Internet; "Safari" includes iOS Safari and `WKWebView`.

| Feature                                         | Chromium | Safari      | Firefox |
| ----------------------------------------------- | -------- | ----------- | ------- |
| **Resources**                                   |          |             |         |
| Local and session storage, cookies              | Yes      | Yes         | Yes     |
| IndexedDB database list                         | Yes      | 14          | 126     |
| Cache Storage, service workers                  | HTTPS    | HTTPS       | HTTPS   |
| Storage usage and quota                         | Yes      | 17          | Yes     |
| **Performance**                                 |          |             |         |
| TTFB                                            | Yes      | 15          | Yes     |
| FCP                                             | Yes      | 14.1        | 84      |
| LCP                                             | Yes      | 26.2        | 122     |
| INP                                             | 96       | 26.2        | 144     |
| CLS                                             | Yes      | No          | No      |
| Long tasks                                      | Yes      | No          | No      |
| JS heap size                                    | Yes      | No          | No      |
| **Issues**                                      |          |             |         |
| CSP violations, failed loads, mixed content     | Yes      | Yes         | Yes     |
| Deprecations and interventions                  | Yes      | No          | No      |
| **Info**                                        |          |             |         |
| Memory, device memory, connection type          | Yes      | No          | No      |
| **Sensors**                                     |          |             |         |
| Location and orientation overrides              | Yes      | Yes         | Yes     |
| Real orientation readings                       | Yes      | After a tap | Yes     |
| **Rendering**                                   |          |             |         |
| Show touches, outlines, emulated media features | Yes      | Yes         | Yes     |
| Layout shift regions                            | Yes      | No          | No      |

Notes:

- Cookies are read through `document.cookie`, so `HttpOnly` cookies are not listed in any browser.
- Cache Storage and service workers exist only on HTTPS pages and `localhost`. Some WebViews turn service workers off.
- iOS only delivers real orientation and motion events after the page asks for permission, which needs a tap and HTTPS. The Sensors panel has a button for it. Overrides work without it.
- Metrics a browser does not report are hidden or marked as not supported, rather than shown as zero.

## Module formats

| Package                                                                       | Ships                                                                |
| ----------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `@hinano/devtools`                                                            | ES module for bundlers, plus the script-tag files (`dist/hinano.js`) |
| `@hinano/plugin-*`                                                            | ES module. Optional panels also ship a script-tag file               |
| `@hinano/react`, `vue`, `svelte`, `solid`, `preact`                           | ES module                                                            |
| `@hinano/plugin-kit`, `core`, `agent`, `protocol`, `hooks`, `ui`, `inspector` | ES module                                                            |
| `@hinano/bundler-plugin`                                                      | ES module and CommonJS, for Node 18 and later                        |

The browser packages are ES modules only. Load them with `import` through a bundler. CommonJS tools can `require()` them on Node 20.19+ and 22.12+, which load ES modules synchronously. They run in the browser, so in a server-rendered app import `@hinano/devtools` from code that only runs on the client, or use a [framework component](./frameworks) or the [bundler plugin](./bundlers).

`@hinano/bundler-plugin` runs in Node and works from both kinds of config file: `import` in `vite.config.ts` or `next.config.mjs`, `require()` in `webpack.config.js` or `next.config.js`.

The script-tag files are classic scripts, not modules. They need no `type="module"` and define a single global, `Hinano`.
