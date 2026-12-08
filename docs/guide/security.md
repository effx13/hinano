# Security & isolation

hinano runs inside other people's pages, so it is built to disturb them as little as it can and to load only the files it expects. This page says what it keeps away from, what it does change, and what it needs from your Content Security Policy.

## It stays out of your page

- **Shadow root.** The whole UI lives in the shadow root of a single `<hinano-devtools>` element. Page CSS, even rules that target every element, can't restyle it, and its styles never reach the page.
- **Outside `<body>`.** By default the host element is appended to `<html>`, so apps that swap the body on navigation (Turbo, htmx, pjax) or put a `transform` on it don't move or remove the devtools.
- **Events don't bubble out.** Pointer, mouse, touch, wheel, keyboard, clipboard and focus events from the devtools are stopped at the host element, so listeners the page registered the usual way never see your taps on the panel. This works in the bubble phase only: a capture-phase listener on `window` or `document` runs before the event reaches hinano and still sees it, with the host element as its target.
- **One public global.** The script-tag build exposes `Hinano` and keeps its internal state under a few `__HINANO_*__` keys. The early framework hooks also define the globals that frameworks look for, such as `__REACT_DEVTOOLS_GLOBAL_HOOK__`, unless a browser extension already did.

A dedicated end-to-end suite (`examples/isolation`) loads hinano into a hostile page, with aggressive global CSS, a right-to-left document, prototype pollution and a body swap, and checks that both sides still behave.

## What it does change

Recording what a page does means wrapping the APIs it calls. Every wrapper calls the original, reports the same `name`, `length` and `toString()` as the function it wraps, and is put back when it is no longer needed.

| What                                                                              | When                                                                 |
| --------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `console` methods, `fetch`, `navigator.sendBeacon` and `history.pushState`        | From the moment hinano runs                                          |
| `XMLHttpRequest.prototype.open`, `send` and `setRequestHeader`                    | From the moment hinano runs                                          |
| The `WebSocket` and `EventSource` constructors, and `WebSocket.prototype.send`    | From the moment hinano runs                                          |
| `Storage.prototype.setItem`, `removeItem` and `clear`                             | While the Resources panel is watching storage                        |
| `Element.prototype.animate`                                                       | While the Animations panel slows down or pauses all animations       |
| `getCurrentPosition`, `watchPosition` and `clearWatch` on `navigator.geolocation` | From the first Sensors location override until the plugin is removed |
| `matchMedia` and `@media` rules in same-origin stylesheets                        | While the Rendering panel emulates a media feature                   |

So hinano does patch a few built-in prototypes. It leaves `Object.prototype`, `Array.prototype` and `Function.prototype` alone.

With the npm package, `destroy()` restores the page APIs. With the script tag, `Hinano.destroy()` removes the UI, but console and network capture keep running until the page reloads.

This is also why hinano belongs in development and staging builds, not in production for every user.

## Subresource Integrity

`hinano.js` is small on purpose; everything else loads later. Every file it loads, `hinano-ui.js`, each `*.panel.js` and each bundled plugin in `plugins/`, is checked against a SHA-384 hash baked into the file that loads it. If a CDN or proxy serves anything else, the browser refuses to run it.

The hashes are also why all files must come from one release. `hinano.js` asks for the others at its own exact version, even when its URL names a range such as `@1`. See [Script tag](./script-tag).

A script you load yourself by URL, from **Settings › Load script** or `hinano.load(url)`, has no hash to check against. Only load code you trust.

## Content Security Policy

hinano works under a strict CSP. What it needs depends on what you use:

| Directive                             | Needed for                                                                                                                                                                                   |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `script-src` allowing hinano's origin | Everything. With the bundler plugin's default `source: 'local'` the files come from your own origin, so `'self'` covers it. Otherwise allow the CDN, or use a nonce with `'strict-dynamic'`. |
| A nonce in `script-src`               | The React, TanStack Query and TanStack Router panels. They run the official devtools UI in an iframe and start it with an inline script, so `'self'` alone is not enough.                    |
| `'unsafe-eval'` in `script-src`       | Running your own code: the Console prompt and its autocomplete, and Snippets. Without it only these are blocked; the rest of the devtools keep working.                                      |
| `trusted-types hinano`                | Pages that enforce Trusted Types and restrict policy names. See below.                                                                                                                       |

- **Nonces.** Give the hinano script tag a `nonce` and hinano reuses it for every script and style it adds. With npm, pass `nonce` to `init`. The bundler plugin has a `nonce` option too.
- **Styles.** hinano's styles are constructable stylesheets and the host element is styled through the CSSOM, neither of which `style-src` restricts. Browsers without constructable stylesheets, including iOS Safari before 16.4, fall back to a `<style>` element that carries the nonce.
- **Logged content stays inert.** `%c` styles in console messages are reduced to declarations that only change how text looks, so a log can't fetch a URL. HTML responses previewed in the Network panel are shown in a sandboxed iframe with its own policy: no scripts run and nothing is fetched.

The [bookmarklet](./bookmarklet) is the exception: it can only run on pages whose CSP allows loading the script from the CDN.

### Trusted Types

The script-tag build works on pages that send `require-trusted-types-for 'script'`. It creates one policy, named `hinano`, and passes every script URL, inline script and piece of markup it writes through it. If your CSP lists the allowed policy names, add it:

```http
Content-Security-Policy: require-trusted-types-for 'script'; trusted-types hinano
```

A few things are not covered:

- **The npm package.** Your bundler brings its own copy of `solid-js`, which builds its templates with a plain `innerHTML` assignment that Trusted Types block. Use the script tag or the [bundler plugin](./bundlers) on such pages.
- **The Console prompt, Snippets and "Edit as HTML".** They hand a string you typed to `eval` or `outerHTML`, which Trusted Types block as well.
- **Embedded devtools.** The React, TanStack Query and TanStack Router panels run third-party UI code that hinano doesn't control, and it may not be written for Trusted Types.

The policy doesn't sanitize anything. It exists so hinano's own, integrity-checked code can run; it does not make other code on the page safer.

## Your data

hinano has no telemetry and sends nothing anywhere. Logs, requests and settings stay in the page. Settings, console history, snippets and panel preferences are saved in that origin's `localStorage` under `hinano:` keys, where the page's own scripts can read them too. The only network requests hinano makes are for its own files, plus the ones you trigger yourself, such as replaying a request.
