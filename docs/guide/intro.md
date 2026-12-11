# Introduction

hinano is an in-page devtools for mobile browsers. Add one script to a page and you get a floating button that opens a panel much like Chrome DevTools: Console, Elements, Network, Resources, Sources, Performance, Issues, Info and Settings, plus optional panels for the frameworks and libraries your app uses.

Use it when attaching DevTools is hard: a bug that only reproduces on a customer's iPhone, a page inside an in-app browser, a QA build on an Android tablet, or a quick look at a site you don't manage.

::: tip Try it now
hinano runs on every page of this site: tap the floating button. The [playground](/playground) has logs, requests and more for you to inspect.
:::

## Why hinano?

There are already two common ways to debug a page on a phone. hinano does not replace either of them; it fills the gap between them.

### Compared with eruda

[eruda](https://github.com/liriliri/eruda) made in-page devtools popular, and hinano started as an attempt to build its successor. The goals are the same, the trade-offs differ:

- **Familiar UI.** Panels follow Chrome DevTools closely, so there is little to learn.
- **Smaller up front.** Only a capture script of under 16 kB (gzipped) runs before your app. The UI loads when hinano starts, and each panel loads the first time you open it.
- **Captures from page start.** Console output, errors and network requests are recorded from the moment the script runs, including what happens before the UI exists.
- **Framework panels.** React, Vue, Preact, Solid, Svelte, Angular, Redux, TanStack, GraphQL and three.js integrations, and Sensors, Rendering and Animations tools, ship in the same package and load on demand.
- **Isolation.** The UI lives in a shadow root, keeps its taps and scrolls from bubbling into the page, and adds no styles and only one public global. A dedicated end-to-end suite checks this against a hostile page.
- **Touch input.** Tap targets are at least 24px, and text inputs don't trigger iOS zoom.

### Compared with remote debugging

Chrome remote debugging (`chrome://inspect`) and the Safari Web Inspector give you the full desktop DevTools for a phone. When you can use them, they are the best tool. But they need a cable or pairing, a desktop next to you, and a browser that allows it. They don't help with:

- In-app browsers and WebViews that don't enable debugging.
- Testers, designers or customers who don't have a desktop setup.
- A device in someone else's hands, where you can only ask them to open a link or tap a bookmark.

hinano runs entirely in the page, so all it needs is the page itself.

## How it works

hinano is split so the part that has to run early stays small:

1. `hinano.js` runs first. It installs the page agent that records console output, errors and network activity, a small buffer of the CSP violations and failed loads that the Issues panel lists, plus tiny hooks so framework panels can find React, Vue and others later.
2. `hinano-ui.js` loads when the devtools start, verified with Subresource Integrity. It contains the shell, the Console and Settings.
3. Each other panel (Elements, Network, Resources, Sources, Performance, Issues, Info) is a separate file loaded the first time you open its tab. Issues also loads on its own once the page has a problem to list.
4. Optional integrations, such as React or TanStack Query, are listed in Settings and loaded only when you enable them.

Next: [pick an installation method](./installation).
