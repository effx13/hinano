# Framework components

If you'd rather add hinano from your component tree, each supported framework has a drop-in `<HinanoDevtools />` component. It renders nothing in your tree; the devtools attach their own element.

All of them share two properties:

- **Gone in production.** Outside development (`process.env.NODE_ENV !== 'development'`, or the `DEV` flag of `esm-env` for Svelte) the component is empty and your bundler drops every hinano module. To ship hinano on purpose, for example in a staging build, import from `<package>/production` instead.
- **Lazy.** The devtools code is loaded with a dynamic `import()`, so your first render never waits for it.

## Props

Every component takes the same props: all the [`init` options](../reference/api#options) except `agent`. They are read once, when the first instance mounts, and later changes are ignored.

| Prop                         | Description                                                                                      |
| ---------------------------- | ------------------------------------------------------------------------------------------------ |
| `defaultOpen`                | Opens the window right away instead of showing only the launcher button.                         |
| `theme`                      | Default theme: `'light'`, `'dark'` or `'system'`. A theme picked in Settings wins.               |
| `plugins`                    | Extra plugins, such as `@hinano/devtools/<id>` integrations or your own.                         |
| `nonce`                      | CSP nonce for the scripts and styles hinano adds.                                                |
| `container`                  | Element the devtools host is appended to. Defaults to `<html>`.                                  |
| `hooks`                      | Set to `false` to skip installing the early framework hooks.                                     |
| `defaults`                   | Set to `false` to start without the default panels, with only `plugins`.                         |
| `manifests`, `pluginBaseUrl` | Bundled plugins that can be loaded later by id, and where their files are served. Rarely needed. |

`@hinano/react` adds one prop of its own, `react`, described below. In Vue templates, write the props in kebab-case and bind anything that isn't a string, for example `:default-open="true"`.

## React

```sh
npm install -D @hinano/react
```

```tsx
// main.tsx
import '@hinano/react/hook'
import { createRoot } from 'react-dom/client'
import { HinanoDevtools } from '@hinano/react'

createRoot(document.getElementById('root')!).render(
  <>
    <App />
    <HinanoDevtools />
  </>,
)
```

The React tab (component tree, props, hooks and profiler) is included by default; pass `react={false}` to leave it out. It needs the React DevTools hook to exist before `react-dom` loads, which is what the `@hinano/react/hook` import on the first line does. With the [bundler plugin](./bundlers) you can skip it. The package is marked `'use client'`, so it works in Next.js layouts too.

## Vue

```sh
npm install -D @hinano/vue
```

```vue
<!-- App.vue -->
<script setup lang="ts">
import { HinanoDevtools } from '@hinano/vue'
</script>

<template>
  <RouterView />
  <HinanoDevtools theme="dark" />
</template>
```

Or install it as an app plugin:

```ts
import { createApp } from 'vue'
import { HinanoPlugin } from '@hinano/vue'

createApp(App).use(HinanoPlugin, { defaultOpen: true }).mount('#app')
```

## Svelte

Works with Svelte 4 and 5, including SvelteKit.

```sh
npm install -D @hinano/svelte
```

```svelte
<!-- src/routes/+layout.svelte -->
<script>
  import { HinanoDevtools } from '@hinano/svelte'
</script>

<slot />
<HinanoDevtools theme="dark" />
```

## Solid

```sh
npm install -D @hinano/solid
```

```tsx
import { render } from 'solid-js/web'
import { HinanoDevtools } from '@hinano/solid'

render(
  () => (
    <>
      <App />
      <HinanoDevtools defaultOpen />
    </>
  ),
  document.getElementById('root')!,
)
```

If you load hinano with the script tag or the bundler plugin instead, call `attachSolid()` from `@hinano/solid` before `render` to connect Solid's development build to the Solid panel.

## Preact

```sh
npm install -D @hinano/preact
```

```tsx
import { render } from 'preact'
import { HinanoDevtools } from '@hinano/preact'

render(
  <>
    <App />
    <HinanoDevtools defaultOpen />
  </>,
  document.getElementById('root')!,
)
```

## Framework panels

Apart from React, the components don't add a framework panel on their own. Pass it through `plugins`, for example `plugins={[vuePlugin]}` with `vuePlugin` from `@hinano/devtools/vue`. Framework panels see the most when hinano's hooks are installed before the framework loads, so if a tree looks empty, add the [bundler plugin](./bundlers) or the [script tag](./script-tag), which run first. See [Optional plugins](./plugins).

## Strict Mode and hot reload

The components are reference-counted. hinano starts when the first one mounts and stops one task after the last one unmounts, so React Strict Mode's double mount and hot module replacement keep the same instance and its logs.
