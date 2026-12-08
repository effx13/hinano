# hinano &middot; [![npm](https://img.shields.io/npm/v/@hinano/devtools?logo=npm)](https://www.npmjs.com/package/@hinano/devtools) [![CI](https://github.com/eFFx/hinano/actions/workflows/ci.yml/badge.svg)](https://github.com/eFFx/hinano/actions/workflows/ci.yml) [![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/eFFx/hinano/blob/main/LICENSE) [![bundle size](https://img.shields.io/bundlejs/size/@hinano/devtools)](https://bundlejs.com/?q=@hinano/devtools) [![jsDelivr](https://data.jsdelivr.com/v1/package/npm/@hinano/devtools/badge)](https://www.jsdelivr.com/package/npm/@hinano/devtools)

English | [한국어](https://github.com/eFFx/hinano/blob/main/README-ko_KR.md)

hinano is an in-page devtools for mobile browsers that looks and feels like Chrome DevTools. Add one script, tap the floating button, and debug any page right on the phone.

- **Chrome DevTools, on your phone.** Console, Elements, Network, Resources, Sources (with Snippets), Performance, Issues, Info and Settings, laid out the way you already know.
- **Small and lazy.** Under 16 kB gzipped runs before your app. The UI loads when hinano starts, and each panel the first time you open it.
- **Captures from the first line.** Console output, errors and requests are recorded from the moment the script runs.
- **Framework aware.** Optional panels for React, Vue, Preact, Solid, Svelte, Angular, Redux, TanStack Query and Router, GraphQL and three.js, plus Sensors, Rendering and Animations tools.
- **Stays out of your page.** Shadow-root UI, no leaked styles or globals, Subresource Integrity for every file it loads, and support for strict CSP and Trusted Types.
- **Built for touch.** 24px+ tap targets, no iOS input zoom, and zero axe violations at phone size.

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
