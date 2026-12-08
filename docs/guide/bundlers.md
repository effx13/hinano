# Bundler plugin

`@hinano/bundler-plugin` adds hinano to your app from the build config, without touching app code. It injects one classic `<script>` at the very start of `<head>`, so hinano runs before any of your code, and by default it only does so while a dev server or watcher runs.

::: code-group

```sh [npm]
npm install -D @hinano/bundler-plugin
```

```sh [pnpm]
pnpm add -D @hinano/bundler-plugin
```

```sh [yarn]
yarn add -D @hinano/bundler-plugin
```

```sh [bun]
bun add -d @hinano/bundler-plugin
```

:::

## Setup

::: code-group

```ts [Vite]
// vite.config.ts
import hinano from '@hinano/bundler-plugin/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [hinano({ plugins: ['react'] })],
})
```

```js [webpack]
// webpack.config.js
import { HinanoWebpackPlugin } from '@hinano/bundler-plugin/webpack'
import HtmlWebpackPlugin from 'html-webpack-plugin'

export default {
  plugins: [new HtmlWebpackPlugin(), new HinanoWebpackPlugin()],
}
```

```js [Rspack]
// rspack.config.js
import { HinanoRspackPlugin } from '@hinano/bundler-plugin/rspack'
import { rspack } from '@rspack/core'

export default {
  plugins: [new rspack.HtmlRspackPlugin(), new HinanoRspackPlugin()],
}
```

```ts [Rsbuild]
// rsbuild.config.ts
import { pluginHinano } from '@hinano/bundler-plugin/rsbuild'
import { defineConfig } from '@rsbuild/core'

export default defineConfig({
  plugins: [pluginHinano()],
})
```

```js [Rollup]
// rollup.config.mjs
import html from '@rollup/plugin-html'
import hinano from '@hinano/bundler-plugin/rollup'

export default {
  input: 'src/main.js',
  output: { dir: 'dist' },
  plugins: [html(), hinano({ enabled: process.env.NODE_ENV !== 'production' })],
}
```

:::

The Vite plugin also covers frameworks that render HTML on Vite's dev server, such as SvelteKit, React Router, Remix, Qwik and SolidStart. webpack and Rspack need `html-webpack-plugin` or `HtmlRspackPlugin` to produce the HTML.

### Next.js

Wrap your config with `withHinano` and render `<HinanoScript />` first in `<head>`. It works with the App Router and the Pages Router, on Turbopack and webpack.

```js
// next.config.js
import { withHinano } from '@hinano/bundler-plugin/next'

export default withHinano({ reactStrictMode: true }, { plugins: ['react'] })
```

```tsx
// app/layout.tsx
import { HinanoScript } from '@hinano/bundler-plugin/next/script'

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HinanoScript />
      </head>
      <body>{children}</body>
    </html>
  )
}
```

In the Pages Router, put `<HinanoScript />` inside `<Head>` in `pages/_document.tsx`. While hinano is enabled, the files are copied to `public/__hinano/` (with its own `.gitignore`); when it is disabled, `<HinanoScript />` renders nothing and the copy is removed.

### Nuxt

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  modules: ['@hinano/bundler-plugin/nuxt'],
  hinano: { plugins: ['vue'] },
})
```

### Astro

```js
// astro.config.mjs
import hinano from '@hinano/bundler-plugin/astro'
import { defineConfig } from 'astro/config'

export default defineConfig({
  integrations: [hinano()],
})
```

A middleware adds the script to every HTML response, so hinano loads before any island hydrates, whatever framework the islands use.

### Anything else

For custom SSR servers or hand-written templates, `hinanoScriptTag()` returns the tag as a string. Put it first in `<head>` and decide yourself when to render it:

```ts
// src/hooks.server.ts (SvelteKit)
import { dev } from '$app/environment'
import { hinanoScriptTag } from '@hinano/bundler-plugin'

const tag = hinanoScriptTag({ source: 'cdn' })

export const handle = ({ event, resolve }) =>
  resolve(event, {
    transformPageChunk: ({ html }) => (dev ? html.replace('<head>', `<head>${tag}`) : html),
  })
```

With `source: 'local'`, also serve the files of `@hinano/devtools/dist` under the path you chose.

## Options

Every integration takes the same options.

| Option    | Default       | Description                                                                                                                                                                                                                                                |
| --------- | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `enabled` | `'dev'`       | `'dev'` adds hinano only while a dev server or watcher runs, and leaves one-off builds alone. `true` or `false` force it on or off. A function receives `{ bundler, command, mode }` and decides per build. See [What counts as dev](#what-counts-as-dev). |
| `source`  | `'local'`     | `'local'` serves the installed `@hinano/devtools` files from your own origin (works offline and under `script-src 'self'`). `'cdn'` loads the same version from jsDelivr. Any other string is used as the script URL.                                      |
| `path`    | `'__hinano/'` | Public path for the local files, relative to the app's base URL. Change it only if it clashes with a route.                                                                                                                                                |
| `plugins` | `[]`          | Bundled integrations to load as soon as hinano starts, by id, such as `['react', 'tanstack-query']`.                                                                                                                                                       |
| `open`    | `false`       | Opens the panel on page load instead of only showing the launcher.                                                                                                                                                                                         |
| `theme`   | `'system'`    | Default theme: `'light'`, `'dark'` or `'system'`. Used until someone picks a theme in Settings; that choice is saved per origin and always wins.                                                                                                           |
| `hooks`   | `true`        | Installs the early framework hooks before the app boots. Turn off only if your app ships its own devtools hook and they conflict. Single hooks can be turned off under **Settings › Early hooks**.                                                         |
| `nonce`   | —             | CSP nonce for the injected script tag. hinano reuses it for everything it adds later.                                                                                                                                                                      |

The Next.js wrapper also takes `publicDir` (default `public`), the directory the local files are copied into.

### What counts as dev

`enabled: 'dev'` turns hinano on when the tool reports `command: 'serve'`, which an `enabled` function also receives:

| Tool                     | `serve`                                                                                  | `build`           |
| ------------------------ | ---------------------------------------------------------------------------------------- | ----------------- |
| Vite                     | `vite` (dev server)                                                                      | `vite build`      |
| webpack, Rspack, Rsbuild | Watch mode: `webpack serve`, `rspack serve`, `rsbuild dev`, dev middleware and `--watch` | Any one-off build |
| Rollup                   | Watch mode (`rollup -w`)                                                                 | `rollup -c`       |
| Next.js                  | `next dev`                                                                               | `next build`      |
| Nuxt                     | `nuxt dev`                                                                               | `nuxt build`      |
| Astro                    | `astro dev`                                                                              | `astro build`     |

A one-off webpack or Rspack build stays untouched even with `mode: 'development'`. To include hinano in such a build, use `enabled: true`, a function such as `({ mode }) => mode !== 'production'`, or `HINANO=true`.

## The `HINANO` environment variable

`HINANO=true` (or `1`) and `HINANO=false` (or `0`) override `enabled` for any integration. It lets one developer opt in or out without editing the shared config, or turns hinano on for a single staging build:

```sh
HINANO=true pnpm build
```

The variable is read from `process.env` of the build process, so whether a `.env` file works depends on the tool:

- **Next.js and Nuxt** load `.env` files into `process.env` before the config runs, so a line such as `HINANO=true` in `.env.local` (Next.js) or `.env` (Nuxt) is enough.
- **Vite, Astro, webpack, Rspack, Rsbuild and Rollup** don't. Vite and Astro only expose `.env` files to app code as `import.meta.env`, and the others read no `.env` file at all. Set the variable in the shell or the npm script, or load the file yourself, for example with `node --env-file=.env.local`.
