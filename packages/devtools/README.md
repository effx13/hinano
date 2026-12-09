# hinano &middot; [![npm](https://img.shields.io/npm/v/@hinano/devtools?logo=npm)](https://www.npmjs.com/package/@hinano/devtools) [![CI](https://github.com/eFFx/hinano/actions/workflows/ci.yml/badge.svg)](https://github.com/eFFx/hinano/actions/workflows/ci.yml) [![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/eFFx/hinano/blob/main/LICENSE) [![bundle size](https://img.shields.io/bundlejs/size/@hinano/devtools)](https://bundlejs.com/?q=@hinano/devtools) [![jsDelivr](https://data.jsdelivr.com/v1/package/npm/@hinano/devtools/badge)](https://www.jsdelivr.com/package/npm/@hinano/devtools)

English | [한국어](https://github.com/eFFx/hinano/blob/main/README-ko_KR.md)

hinano is a devtools for mobile browsers, inspired by [eruda](https://github.com/liriliri/eruda). It runs inside the page, so you get Chrome DevTools-style tools at runtime in places where DevTools are hard to reach, like WebViews and iOS Safari.

- Console, Elements, Network, Resources, Sources, Performance and Issues panels
- Talks to the page in the Chrome DevTools Protocol (CDP) format, and plugins can add panels
- Under 16 kB gzipped runs up front; the rest loads when needed
- Plugins for React, Vue, Svelte, Solid, Preact, Angular, Redux, TanStack and more

## Quick start

**Script tag.** Put this first in `<head>`:

```html
<script src="https://cdn.jsdelivr.net/npm/@hinano/devtools@1/dist/hinano.js"></script>
```

**Bookmarklet.** Save this as a bookmark and tap it on any page, even ones you don't own:

```text
javascript:(function(){if(window.Hinano){Hinano.init().then(function(h){h.show()});return}var s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/@hinano/devtools@1/dist/hinano.js';s.setAttribute('data-open','true');document.documentElement.appendChild(s)})()
```

**npm.** Start it from your entry file, in development only:

```sh
npm install -D @hinano/devtools
```

```ts
import { init } from '@hinano/devtools'

if (import.meta.env.DEV) init()
```

**Bundler plugin.** Vite, webpack, Rspack, Rsbuild, Rollup, Next.js, Nuxt and Astro, added only while a dev server or watcher runs:

```sh
npm install -D @hinano/bundler-plugin
```

```ts
// vite.config.ts
import hinano from '@hinano/bundler-plugin/vite'

export default defineConfig({
  plugins: [hinano()],
})
```

**Framework component.** `<HinanoDevtools />` for React, Vue, Svelte, Solid and Preact, removed from production builds:

```tsx
import { HinanoDevtools } from '@hinano/react'

export const Root = () => (
  <>
    <App />
    <HinanoDevtools />
  </>
)
```

## Documentation

Everything else, from iOS bookmark setup to writing your own panel, is at **[effx.github.io/hinano](https://effx.github.io/hinano/)**.

## Contributing

Bug reports, panel ideas and pull requests are welcome. See [CONTRIBUTING.md](https://github.com/eFFx/hinano/blob/main/CONTRIBUTING.md) to get started.

## License

[MIT](https://github.com/eFFx/hinano/blob/main/LICENSE) © hinano contributors
