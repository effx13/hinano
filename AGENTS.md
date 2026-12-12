# AGENTS.md

Guidance for AI coding agents working in this repository.

hinano is an open-source, mobile-first in-page devtools that behaves like Chrome DevTools (an eruda successor). It is published to npm as 8 packages: `@hinano/devtools`, `plugin-kit`, `bundler-plugin`, `react`, `vue`, `svelte`, `solid` and `preact`. Every other workspace package is private and ships inside those. It runs inside other people's pages, on phones, often injected at runtime, so size, isolation and touch usability are product requirements, not nice-to-haves.

## Layout

pnpm workspace (`pnpm-workspace.yaml`), Turborepo for tasks, Node 24 (`.nvmrc`), pnpm 12.

- `packages/`
  - `devtools`: `@hinano/devtools`, the published bundle. `src/global.ts` builds `hinano.js` (script tag, `Hinano` global), `src/ui.ts` builds `hinano-ui.js`, `src/index.ts` is the npm entry (`init`, `get`, `destroy`, `mount`), `src/preset.ts` lists the default panels. `vite.config.ts` splits panels, copies lazy plugins and computes SRI hashes. `scripts/size.mjs` holds the size budgets.
  - `core`: plugin host, kernel and the devtools shell (shadow-root mount, launcher, panels).
  - `agent`: in-page CDP-style agent (console capture, evaluation, remote objects, domains).
  - `protocol`: protocol types and transports shared by agent and frontend.
  - `hooks`: tiny early hooks (React, Vue, Preact, Solid, Svelte, Redux, three.js) installed before frameworks load.
  - `plugin-kit`: public plugin API (`definePlugin`, `registerPlugin`, `contract.ts`, `lazy`/`mountLazy`, DOM/timing/data helpers).
  - `ui`: shared Solid components and theme. `inspector`: component tree shared by framework plugins.
  - `bundler-plugin`: Vite, webpack, Rspack, Rsbuild, Rollup, Next.js, Nuxt and Astro integrations.
  - `react`, `vue`, `svelte`, `solid`, `preact`: drop-in `<HinanoDevtools />` components.
  - `vite-config`: private shared Vite config (`library`, `bundle`, `sharedRuntimeProvider`, `bundledEntries`).
- `plugins/`: one package per panel, `@hinano/plugin-<id>`. Built-in panels (console, elements, network, resources, sources, performance, issues, info, settings) are always loaded; optional ones (react, vue, preact, solid, svelte, angular, redux, tanstack-query, tanstack-router, graphql, three, sensors, rendering, animations) ship as lazy bundles. All of them are private devDependencies of `@hinano/devtools`. `plugins/hello` is the private example plugin.
- `examples/`: Vite demo apps used for manual testing and end-to-end suites (`examples/*/e2e`). `examples/bundlers/*` are real fixtures for each bundler integration.
- `docs/`: VitePress site (`@hinano/docs`), English at the root, Korean under `docs/ko/` and Japanese under `docs/ja/`. Keep all three languages in sync. The site is https://docs.hinano.dev/ on Cloudflare Pages (project `hinano-docs`), and the old GitHub Pages address redirects there. It deploys on every push to main, except while changes wait for a release: then it deploys with the release. Run the Docs workflow by hand to deploy sooner.

## Commands

```sh
pnpm install
pnpm build          # turbo build of packages/* and plugins/*
pnpm test           # vitest unit tests (happy-dom) in packages and plugins
pnpm lint           # oxlint
pnpm format         # oxfmt (format:check in CI)
pnpm typecheck      # tsc in every package
pnpm check          # format:check + lint + build + typecheck + test; run before finishing
pnpm dev [example…] # build, watch, and serve every example (or only the named ones) from one process
pnpm --filter @hinano/docs dev   # docs site
pnpm --filter @hinano/docs build # must pass with no dead links
```

Work on a single package with `pnpm --filter @hinano/<name> <script>`, for example `pnpm --filter @hinano/plugin-network test`.

### End-to-end suites

E2E suites live in `examples/*/e2e/*.mjs`. They drive headless Chrome over CDP (`examples/tanstack/e2e/cdp.mjs`) at a phone viewport with real touch input. They are not part of `pnpm test`; CI runs them on Linux in `.github/workflows/e2e.yml`.

After `pnpm build`, `pnpm e2e [suite…]` (`scripts/e2e.mjs`) starts the example servers the suites need, runs them one after another, prints a PASS/FAIL table and stops everything it started. Without names it runs every suite; `pnpm e2e --list` shows them (`a11y`, `isolation`, `elements`, `network`, `resources`, `react`, `frameworks`, `state`, `tanstack`, `three`, `bundlers`). `--build` builds first, `--retries=1` reruns a failed suite once, and `suite:arg,arg` passes arguments on, as in `pnpm e2e bundlers:vite,--dev-only`. Screenshots and logs go to a temp directory, or to `SHOTS` if set. Chrome is found on Windows, macOS and Linux (`scripts/chrome.mjs`); set `CHROME` to use another binary. `CPU_SLOWDOWN=25` slows the pages down to flush out checks that depend on timing: poll with a function passed to `check`, not a longer `settle`.

To iterate on one suite, serve the example yourself with `pnpm dev basic` (add `--no-watch` or `--no-build` to skip the rebuilds) and run the file with node, for example `node examples/basic/e2e/a11y.mjs`. Each file's header comment lists its servers and flags. The slow `bundlers` suite (`examples/bundlers/e2e.mjs [fixture…] [--dev-only] [--build-only]`) runs real dev servers and builds for every bundler fixture.

Run the suites that cover what you changed: `a11y` for any UI change, `isolation` for anything that touches the page, the panel's own suite for panel changes.

## Architecture

- **Two-stage loading.** `hinano.js` (budget 16 kB gzip) runs first: it installs the agent (`Runtime` + `Network` domains) and the early hooks so nothing from page startup is missed. On `init()` it loads `hinano-ui.js` from the same directory with an SRI hash and the script's nonce.
- **Shared runtime.** `hinano.js` puts the modules it already contains on `globalThis.__HINANO_SHARED__` (agent, protocol, network agent, hooks). `hinano-ui.js` and lazy plugins import those from the global instead of bundling copies (`shared` in `packages/devtools/vite.config.ts`, `sharedRuntimeProvider` in `vite-config`). Never duplicate a shared module into a lazy bundle.
- **Lazy built-in panels.** A built-in plugin keeps its tab shell in `src/index.tsx` and its panel in `src/lazy.tsx`, loaded with `import("./lazy.js")`. The devtools build rewrites that import to `__HINANO_SHARED__.loadPanel(id)` and emits `dist/plugins/<id>.panel.js` with an SRI hash.
- **npm packages.** `@hinano/devtools` takes its private packages in: every subpath in its `exports` (`./swr`, `./hooks`) is one of them, built to one file per module, with the rest in `dist/internal`. `packages/vite-config/scripts/bundle-types.mjs` does the same for the `.d.ts` files. `@hinano/plugin-kit` takes in `agent` and `protocol` as `./agent` and `./protocol`; published code imports them from there, so there is one copy of each. Never add a private package to the `dependencies` of a published one. `pnpm check:install` installs the packed packages in an empty project to check all of this.
- **Optional plugins.** A package with `"hinano": { "plugin": { id, name, description, bundle, hook? } }` in `package.json`, listed as a devDependency of `@hinano/devtools`, is copied to `dist/plugins/<id>.js`, hashed, and listed in Settings › Integrations. It also needs a `"./<id>"` entry in the `exports` of `@hinano/devtools` for npm users. Its `src/register.ts` calls `registerPlugin`. It loads only when picked, autoloaded, or named in `data-plugins` / the bundler `plugins` option.
- **Isolation.** The UI mounts in an open shadow root on a `<hinano-devtools>` element appended to `<html>`. Styles go in with `injectStyle(root, css, nonce)`; the host is styled through the CSSOM (strict CSP). Pointer, touch, wheel and focus events are stopped at the host. Public global: `Hinano` only; internal state lives under `__HINANO_*__` keys.
- **Plugin contract.** `packages/plugin-kit/src/contract.ts` is the public API (`HinanoPlugin`, `PluginContext`, `API_VERSION`). Changes there are API changes: keep them backward compatible or bump `API_VERSION` deliberately.

## Code rules

- **No comments**, except a rare one-line `//` explaining something non-obvious (why, not what). Prefer clear names.
- **JSDoc**: no type information in JSDoc (TypeScript has it), but detailed JSDoc on every exported API: what it does, `@param`, `@returns`, `@remarks` for caveats, and an `@example`. The docs site is written from this JSDoc; keep them accurate together.
- **Bundle size matters.** Check `pnpm --filter @hinano/devtools size` after changes; the build fails past the budgets in `packages/devtools/scripts/size.mjs`. Don't raise a budget to make a change fit without a good reason. Keep everything tree-shakeable (`"sideEffects": false`, no top-level side effects in library entries) and keep heavy code in lazy chunks.
- **Mobile first and accessible.** Touch targets at least 24px, text inputs 16px while focused (no iOS zoom), accessible names on icon buttons and controls, AA contrast in light and dark themes. `examples/basic/e2e/a11y.mjs` (axe-core, WCAG 2.2 A/AA) must stay clean.
- **Never pollute the host page.** No new globals, no prototype changes, no styles or events leaking out, no reliance on page CSS. Restore anything you patch in cleanups. `examples/isolation/e2e/run.mjs` must pass.
- **Strict CSP.** Pass `context.ui.nonce` to anything that injects scripts or styles; don't use inline `style` attributes on page-level elements.
- Formatting is oxfmt (no semicolons, single quotes, trailing commas, width 100); lint is oxlint. Don't hand-format against them.

## Releases

Releases use Changesets. Any change to a published package, or to a private one that ships inside it, needs a changeset: run `pnpm changeset`, pick the published packages (`@hinano/devtools` for a panel or an internal package, `@hinano/plugin-kit` for `agent` and `protocol`) and bump type, and write a user-facing summary. `@hinano/vite-config`, `@hinano/plugin-hello`, examples and docs don't need one. Don't run `changeset version` or publish yourself.

## Before you finish

1. `pnpm check` passes.
2. Size budgets pass (`pnpm build` runs them).
3. Relevant e2e suites pass, at minimum `a11y` and `isolation` for UI or page-facing changes.
4. Public API changes have JSDoc, docs updates in `docs/`, `docs/ko/` and `docs/ja/`, and a changeset.
