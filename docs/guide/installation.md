# Installation

hinano can be loaded in several ways. Pick the one that matches who needs it and where.

| Method                              | Best for                                                     | Needs a code change |
| ----------------------------------- | ------------------------------------------------------------ | ------------------- |
| [Script tag](./script-tag)          | Plain HTML, staging pages, quick experiments                 | Yes, one line       |
| [Bookmarklet](./bookmarklet)        | Any site on any phone, including ones you don't own          | No                  |
| [npm package](./npm)                | Apps that want full control from code                        | Yes                 |
| [Bundler plugin](./bundlers)        | Vite, webpack, Rspack, Rsbuild, Rollup, Next.js, Nuxt, Astro | Config only         |
| [Framework component](./frameworks) | React, Vue, Svelte, Solid and Preact apps                    | One component       |

## The fastest way

Paste this as the first thing in `<head>`:

```html
<script src="https://cdn.jsdelivr.net/npm/@hinano/devtools@1/dist/hinano.js"></script>
```

Reload the page on your phone. A round button appears in the corner; tap it to open the devtools.

hinano runs on Chrome 80, Safari and iOS 13, Firefox 78 and Samsung Internet 13 or later; see [Browser support](./browser-support) for what differs per platform.

## Keep it out of production

hinano patches `console`, `fetch`, `XMLHttpRequest` and other page APIs to record what happens, and it lets anyone holding the phone run code in the page. Ship it only in development, on staging, or behind a flag you control.

- The [bundler plugin](./bundlers) only adds hinano while a dev server or watcher runs, unless you turn it on for a build.
- The [framework components](./frameworks) compile to nothing outside development.
- With the [npm package](./npm), import it dynamically behind a condition so it never lands in your main bundle.

## Where to start it

hinano records console output, errors and requests only from the moment it runs. Load it as early as you can, ideally before your app code, so nothing from startup is missed. The same goes for framework panels: React, Vue and others are easiest to inspect when hinano's hooks are installed before the framework loads. The script tag, bookmarklet and bundler plugin take care of this; the npm and component sections explain what to do there.
