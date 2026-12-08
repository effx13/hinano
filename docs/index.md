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
    details: Console with object trees and autocomplete, a live DOM tree with styles and box model, a Network panel with timing and replay, storage, sources and device info.
  - title: Small and lazy
    details: About 15 kB gzipped runs before your app to capture logs and requests. The UI and each panel load only when you open them.
  - title: Captures from the first line
    details: Console output, errors and requests are recorded from the moment the script runs, so nothing from page startup is lost.
  - title: Framework aware
    details: Optional panels for React, Vue, Preact, Solid, Svelte, Angular, Redux, TanStack Query and Router, GraphQL and three.js, enabled from Settings.
  - title: Never touches your page
    details: The UI lives in a shadow root, events stay inside, and nothing leaks into your styles or globals. Works under a strict CSP with a nonce.
  - title: Load it any way you like
    details: A script tag, a bookmarklet on any site, an npm import, a bundler plugin for Vite, webpack, Next.js and friends, or a drop-in component.
---
