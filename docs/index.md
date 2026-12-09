---
layout: home
title: Hinano
titleTemplate: ':title — In-page DevTools for the mobile web'

hero:
  name: Hinano
  text: In-page DevTools for the mobile web
  tagline: Inspired by eruda. Chrome DevTools-style tools at runtime in WebViews and iOS Safari.
  image:
    src: /logo.svg
    alt: Hinano
  actions:
    - theme: brand
      text: Get started
      link: /guide/installation
    - theme: alt
      text: Why Hinano?
      link: /guide/intro
    - theme: alt
      text: Playground
      link: /playground
    - theme: alt
      text: GitHub
      link: https://github.com/effx13/hinano

features:
  - title: Small
    details: Under 16 kB gzipped runs before your app. The UI and every panel are separate files, loaded only when needed.
  - title: Captures from the first line
    details: Hooks install before your framework loads, so console output, errors, requests and component trees from page startup are all recorded.
  - title: CDP-based
    details: An in-page agent and the UI talk in the Chrome DevTools Protocol format. Plugins add panels on the same protocol through a versioned API.
  - title: Isolated
    details: The UI runs in a shadow root. Patched native APIs keep their name, length and toString and are restored on cleanup. The only public global is Hinano.
  - title: Secure
    details: Every lazily loaded file is verified with Subresource Integrity. Works under a strict nonce-based CSP and Trusted Types.
  - title: Framework and bundler support
    details: Plugins for React, Vue, Svelte, Solid, Preact, Angular, Redux, TanStack, GraphQL and three.js, and integrations for Vite, webpack, Rspack, Rsbuild, Rollup, Next.js, Nuxt and Astro.
---
