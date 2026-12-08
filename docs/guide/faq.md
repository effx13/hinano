# FAQ

## Nothing appears after I add the script

- Open the script's `src` in a tab to check that it loads. hinano fetches its other files from the directory `hinano.js` is in, so a self-hosted copy needs the whole `dist` directory of one release; files from different versions fail their integrity check.
- Check the page's Content Security Policy. If it blocks the CDN, self-host the files or use the [bundler plugin](./bundlers) with `source: 'local'`, and add a [nonce](./security#content-security-policy) if the policy uses one.
- Without `data-open="true"`, hinano waits until the page has finished loading and the browser is idle. On a busy page that can take a moment.
- With `data-auto="false"`, nothing appears until you call `Hinano.init()`.

## The React (or Vue, Svelte…) panel says it can't find my app

Framework panels need hinano's hook in place before the framework loads. Put the script tag first in `<head>`, or use the bundler plugin, which does that for you. With `@hinano/react`, import `@hinano/react/hook` on the first line of your entry. A bookmarklet runs too late to see roots created at startup; reload with hinano already on the page.

## A panel or the Console prompt says the page blocked it

That is the page's Content Security Policy. The React, TanStack Query and TanStack Router panels need a nonce on the hinano script tag, and the Console prompt and Snippets need `'unsafe-eval'`. See [what each feature needs](./security#content-security-policy).

## My theme option is ignored

`data-theme`, the `theme` option and the bundler plugin's `theme` only set the default. Once someone picks a theme in **Settings › Appearance**, that choice is saved for the origin and wins. Pick **System**, **Light** or **Dark** there to change it.

## Can I use it in production?

You can, but think about who gets it. hinano records console output and network traffic and lets anyone holding the phone run code in the page. A common pattern is to ship it only on staging, or to load it on demand with a [dynamic import](./npm#load-it-only-when-asked) behind a flag such as `?debug`.

## Does it slow down my page?

Very little. Only the capture script, under 16 kB gzipped, runs up front. The UI loads when hinano starts, each panel loads the first time you open it, and integrations load only when enabled. Performance measures nothing until you first open its tab, and panels that poll, such as Performance and Animations, only do so while they're visible.

## Does it work in in-app browsers and WebViews?

Yes. hinano is an ordinary script, so it works anywhere the page can run JavaScript: in-app browsers, Android WebViews, iOS `WKWebView`, and desktop browsers too.

## The launcher button covers part of my page

Drag it out of the way. Its position is remembered per origin, and **Settings › Appearance** has a button to reset it.

## How do I remove hinano from a page?

With npm, call `destroy()`. It removes the UI and restores the page APIs hinano wrapped. With the script tag, `Hinano.destroy()` removes the UI but keeps recording, so a later `Hinano.init()` shows what happened in between; reload the page to remove it completely.

## Does hinano send my data anywhere?

No. There is no telemetry, and logs and requests stay in the page. See [Security & isolation](./security#your-data).

## How is it different from eruda?

See [Why hinano?](./intro#why-hinano).
