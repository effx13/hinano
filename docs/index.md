---
layout: home

hero:
  name: hinano
  text: DevTools that live in the page
  tagline: Console, Elements, Network and more, inside any page on any phone. Feels like Chrome DevTools, built for a thumb.
  actions:
    - theme: brand
      text: Get started
      link: /guide/installation
    - theme: alt
      text: Why hinano?
      link: /guide/intro
    - theme: alt
      text: GitHub
      link: https://github.com/eFFx/hinano

features:
  - title: Chrome DevTools, on your phone
    details: Console with object trees and autocomplete, a live DOM tree with styles and box model, a Network panel with timing and replay, plus storage, sources, Web Vitals, page issues and device info.
  - title: Small and lazy
    details: Under 16 kB gzipped runs before your app to capture logs and requests. The UI loads when hinano starts, and each panel the first time you open it.
  - title: Captures from the first line
    details: Console output, errors and requests are recorded from the moment the script runs, so nothing from page startup is lost.
  - title: Framework aware
    details: Optional panels for React, Vue, Preact, Solid, Svelte, Angular, Redux, TanStack Query and Router, GraphQL and three.js, plus Sensors, Rendering and Animations tools, enabled from Settings.
  - title: Never touches your page
    details: The UI lives in a shadow root, its taps and scrolls don't bubble into your listeners, and your styles and globals are left alone. Works under a strict CSP with a nonce.
  - title: Load it any way you like
    details: A script tag, a bookmarklet on any site, an npm import, a bundler plugin for Vite, webpack, Next.js and friends, or a drop-in component.
---
