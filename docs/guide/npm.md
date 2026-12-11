# npm package

Install `@hinano/devtools` when you want to start hinano from your own code.

::: code-group

```sh [npm]
npm install -D @hinano/devtools
```

```sh [pnpm]
pnpm add -D @hinano/devtools
```

```sh [yarn]
yarn add -D @hinano/devtools
```

```sh [bun]
bun add -d @hinano/devtools
```

:::

## Start it in development

Create a small module that starts hinano and import it **first** in your entry file. ES modules run in import order, so hinano is recording before the rest of your app loads:

```ts
// src/devtools.ts
import { init } from '@hinano/devtools'

if (import.meta.env.DEV) init()
```

```ts
// src/main.ts
import './devtools'
import { createApp } from './app'

createApp()
```

`@hinano/devtools` has no side effects of its own, so when `import.meta.env.DEV` is `false` your bundler drops the whole package from the production build. Use `process.env.NODE_ENV !== 'production'` or your own flag if you're not on Vite.

## Load it only when asked

If you want hinano in builds that real users run, for example to switch it on with `?debug`, load it with a dynamic import. It then lives in its own chunk and is downloaded only when the condition is true:

```ts
if (new URLSearchParams(location.search).has('debug')) {
  import('@hinano/devtools').then(({ init }) => init({ defaultOpen: true }))
}
```

The trade-off is timing: anything that happened before the chunk arrived is not recorded, and framework panels may need their hooks installed earlier (see below).

## Adding plugins

Framework and library integrations are subpaths of `@hinano/devtools`. Import the ones you need and pass them to `init`; the rest stay out of your bundle:

```ts
import { init } from '@hinano/devtools'
import { reactPlugin } from '@hinano/devtools/react'
import { tanstackQueryPlugin } from '@hinano/devtools/tanstack-query'
import { queryClient } from './query'

init({
  plugins: [reactPlugin, tanstackQueryPlugin({ client: queryClient })],
})
```

Unlike the script-tag build, the npm build doesn't list bundled integrations in Settings, because their code isn't part of your app unless you import it. See [Optional plugins](./plugins) for every import path.

## Early hooks

Framework panels such as React, Vue, Preact, Solid, Svelte, Redux and three.js need a tiny hook in place before the framework loads, so they can see roots created at startup. `init()` installs them for you. If you call `init()` later than your framework loads, call `installEarlyHooks()` first thing instead:

```ts
import { installEarlyHooks } from '@hinano/devtools'

installEarlyHooks()
```

It skips the hooks turned off under **Settings › Early hooks** and does nothing for hooks that are already installed.

## Choosing panels

`init` always includes the default panels (Console, Elements, Network, Resources, Sources, Performance, Issues, Info and Settings) unless you pass `defaults: false`. Use `defaultPlugins()` to filter or reorder them:

```ts
import { defaultPlugins, init } from '@hinano/devtools'

init({
  defaults: false,
  plugins: defaultPlugins().filter((plugin) => plugin.id !== 'sources'),
})
```

## Controlling the instance

`init` returns the running [instance](../reference/api#hinanoinstance). Call `get()` from anywhere else, and `destroy()` to remove hinano and restore the patched page APIs:

```ts
import { destroy, get } from '@hinano/devtools'

get()?.show('network')
destroy()
```

Calling `init` again while hinano runs returns the same instance and ignores the new options. Call `destroy()` first to start over. The full list of options and methods is in the [API reference](../reference/api).
