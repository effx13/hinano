# Security & isolation

hinano runs inside other people's pages, so it is built to leave them exactly as they were and to load only what it expects.

## It stays out of your page

- **Shadow root.** The whole UI lives in the shadow root of a single `<hinano-devtools>` element. Page CSS, even rules that target every element, can't restyle it, and its styles never reach the page.
- **Outside `<body>`.** By default the host element is appended to `<html>`, so apps that swap the body on navigation (Turbo, htmx, pjax) or put a `transform` on it don't move or remove the devtools.
- **Events stay inside.** Pointer, touch, wheel and focus events from the devtools stop at the host element, so the page's listeners don't see your taps on the panel.
- **No stray globals.** The script-tag build exposes one public global, `Hinano`, and keeps its internal state under a few `__HINANO_*__` keys. It doesn't touch built-in prototypes.

A dedicated end-to-end suite (`examples/isolation`) loads hinano into a hostile page, with aggressive global CSS, a right-to-left document, prototype pollution and a body swap, and checks that both sides still behave.

## What it does change

To record activity, the page agent wraps `console`, `fetch`, `XMLHttpRequest`, and a few other APIs such as storage, and installs small hooks so framework panels can find React, Vue and others. `destroy()` from the npm package restores them. This is also why hinano belongs in development and staging builds, not in production for every user.

## Subresource Integrity

`hinano.js` is small on purpose; everything else loads later. Every file it loads, `hinano-ui.js`, each `*.panel.js` and each bundled plugin in `plugins/`, is checked against a SHA-384 hash baked into the file that loads it. If a CDN or proxy serves anything else, the browser refuses to run it.

## Content Security Policy

hinano works under a strict CSP:

- **Nonces.** Give the hinano script tag a `nonce` and hinano reuses it for every script and style it adds. With npm, pass `nonce` to `init`. The bundler plugin has a `nonce` option too.
- **No inline style attributes.** The host element is styled through the CSSOM, which `style-src` doesn't block.
- **Same-origin files.** With the bundler plugin's default `source: 'local'`, all files come from your own origin, so `script-src 'self'` is enough.
- **Evaluating code.** Running your own code from the Console prompt or Snippets uses `eval`. A policy without `'unsafe-eval'` blocks that; the rest of the devtools keep working.

The [bookmarklet](./bookmarklet) is the exception: it can only run on pages whose CSP allows loading the script from the CDN.

## Your data

hinano has no telemetry and sends nothing anywhere. Logs, requests and settings stay in the page, and settings are saved in that origin's `localStorage` under `hinano:` keys. The only network requests it makes are for its own files.
