# Contributing

Bug reports, panel ideas and pull requests are welcome. This page is the short version. [CONTRIBUTING.md](https://github.com/effx13/hinano/blob/main/CONTRIBUTING.md) has the full guidelines, and [AGENTS.md](https://github.com/effx13/hinano/blob/main/AGENTS.md) describes the architecture and the code rules.

## Setup

hinano needs Node.js 24 and pnpm 12.

```sh
git clone https://github.com/effx13/hinano.git
cd hinano
pnpm install
pnpm dev        # build, watch, and serve every example in examples/
pnpm dev basic  # serve only the named examples
```

`pnpm dev` prints a LAN address for each example, so you can open it on a phone on the same network.

## Commands

| Command                          | What it does                                                 |
| -------------------------------- | ------------------------------------------------------------ |
| `pnpm build`                     | Builds `packages/*` and `plugins/*`, checks the size budgets |
| `pnpm test`                      | Unit tests (vitest)                                          |
| `pnpm lint`                      | oxlint                                                       |
| `pnpm format`                    | oxfmt                                                        |
| `pnpm typecheck`                 | tsc in every package                                         |
| `pnpm check`                     | format:check, lint, build, typecheck and test                |
| `pnpm --filter @hinano/docs dev` | This docs site                                               |
| `pnpm --filter @hinano/<name> …` | Any script in one package                                    |

Run `pnpm check` before you open a pull request.

### End-to-end suites

The suites in `examples/*/e2e` drive headless Chrome over CDP at a phone viewport. They aren't part of `pnpm test`. Start the dev server for the example, then run the suite from the repository root in another shell:

```sh
pnpm dev basic
node examples/basic/e2e/a11y.mjs
```

The header comment of each file lists the servers it needs and its flags. Run the suites that cover your change: at minimum `examples/basic/e2e/a11y.mjs` for UI changes and `examples/isolation/e2e/run.mjs` for anything that touches the page.

## Folder structure

```text
hinano/
├─ packages/   libraries, @hinano/<name>
├─ plugins/    one package per panel, @hinano/plugin-<id>
├─ examples/   demo apps for manual testing and end-to-end suites
├─ docs/       this site (English at the root, Korean in docs/ko/, Japanese in docs/ja/)
└─ scripts/    dev server and release helpers
```

### `packages/`

| Package                                     | What it does                                                                            |
| ------------------------------------------- | --------------------------------------------------------------------------------------- |
| `devtools`                                  | `@hinano/devtools`, the published bundle: `hinano.js`, `hinano-ui.js`, the size budgets |
| `core`                                      | Plugin host and the devtools shell (shadow root, launcher, panels)                      |
| `agent`                                     | In-page CDP-style agent: console capture, evaluation, remote objects                    |
| `protocol`                                  | Protocol types and transports shared by the agent and the UI                            |
| `hooks`                                     | Small hooks installed before frameworks load                                            |
| `plugin-kit`                                | Public plugin API and helpers                                                           |
| `ui`                                        | Shared Solid components and theme                                                       |
| `inspector`                                 | Component tree shared by the framework plugins                                          |
| `bundler-plugin`                            | Vite, webpack, Rspack, Rsbuild, Rollup, Next.js, Nuxt and Astro integrations            |
| `react`, `vue`, `svelte`, `solid`, `preact` | Drop-in `<HinanoDevtools />` components                                                 |
| `vite-config`                               | Private Vite config shared by the builds                                                |

### `plugins/`

| Plugins                                                                                                                                                                                                                                                                                                                                                                            | Kind                                                |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `console`, `elements`, `network`, `resources`, `sources`, `info`, `settings`                                                                                                                                                                                                                                                                                                       | Built-in panels, dependencies of `@hinano/devtools` |
| `react`, `vue`, `preact`, `solid`, `svelte`, `angular`, `redux`, `tanstack-query`, `tanstack-router`, `graphql`, `three`, `performance`, `sensors`, `rendering`, `animations`, `media`, `request-conditions`, `performance-monitor`, `accessibility`, `changes`, `css-overview`, `prefetch`, `react-hook-form`, `recorder`, `search`, `swr`, `tanstack-form`, `webaudio`, `issues` | Optional plugins, shipped as lazy bundles           |
| `hello`                                                                                                                                                                                                                                                                                                                                                                            | Private example plugin                              |

### `examples/`

Each example is a Vite app that `pnpm dev` serves, with its end-to-end suites in `e2e/`. `examples/bundlers/` holds one fixture per bundler integration, run by `node examples/bundlers/e2e.mjs`.

## Adding a plugin {#in-tree-plugins}

If your plugin would be useful to other people (a framework, a state library, a protocol), send a pull request that adds it under `plugins/`. It is then released as part of `@hinano/devtools`, tested in CI, and updated together with the plugin API when it changes. Plugins that can't be public, such as company-internal ones, can stay outside the repository. [Writing a plugin](../reference/writing-plugins) covers the API for both.

A plugin in `plugins/` needs:

- A package in `plugins/<id>` named `@hinano/plugin-<id>`, with `"private": true`: it ships inside `@hinano/devtools`. Use `plugins/redux` as a reference.
- A `hinano.plugin` manifest in `package.json`. `bundle` is the path of the standalone script that calls `registerPlugin` (built from `src/register.ts`). `hook` is optional: when that early hook detects its framework, Settings lists the plugin first.

  ```json
  {
    "hinano": {
      "plugin": {
        "id": "redux",
        "name": "Redux",
        "description": "Redux actions, state, diffs and time travel",
        "bundle": "dist/redux.js",
        "hook": "redux"
      }
    }
  }
  ```

- An entry in the `devDependencies` of `@hinano/devtools`. The build copies the bundle to `dist/plugins/<id>.js`, computes its SRI hash and lists it under **Settings › Integrations**.
- A `"./<id>"` entry in the `exports` of `@hinano/devtools`, so that npm users can import it from `@hinano/devtools/<id>`.
- Its id in `PLUGIN_GROUPS` in `packages/devtools/vite.config.ts`, which sets the group and order there.
- A small bundle. Don't copy modules that `hinano.js` already contains (`@hinano/agent`, `@hinano/protocol`, `@hinano/hooks`) into it; read them from the shared runtime, which `shared: true` in the bundle build config does.
- Unit tests (`vitest`) and a `README.md`.
- A row in the tables in `docs/guide/plugins.md`, `docs/ko/guide/plugins.md` and `docs/ja/guide/plugins.md`.
- A changeset.

## AI-assisted contributions

Changes written with AI tools are welcome. You are the author, and you are responsible for the change:

- Point your tool at [AGENTS.md](https://github.com/effx13/hinano/blob/main/AGENTS.md). The change must follow it.
- `pnpm check` passes: format, lint, build (including the size budgets), typecheck and tests.
- The end-to-end suites that cover the change pass.
- Changes to a published package include a changeset.
- You have read and understood every line of the diff, and can explain why it is there.

Don't open pull requests with generated code you haven't reviewed, generated walls of text in the description, or unrelated churn such as reformatting and drive-by refactors.

## Changesets

npm gets 8 packages: `devtools`, `plugin-kit`, `bundler-plugin`, `react`, `vue`, `svelte`, `solid` and `preact`. The others are private and ship inside them. Every pull request that changes either kind needs a changeset:

```sh
pnpm changeset
```

Pick the packages and the bump type, and write a one-line, user-facing summary for the changelog. Pick only published packages: `@hinano/devtools` for a panel or an internal package, `@hinano/plugin-kit` for `agent` and `protocol`. `@hinano/vite-config`, `@hinano/plugin-hello`, the examples and the docs don't need one.

## Pull requests

- Branch from `main` and keep one topic per pull request.
- Commit subjects use a type prefix: `feat:`, `fix:`, `docs:`, `ci:`.
- Give the pull request title the same type prefix (`feat: …`); CI checks it. CI also fails when a published package changes without a changeset (run `pnpm changeset --empty` if the change needs no release), and comments the bundle size difference.
- Describe what changes and why, and link the issue if there is one.
- Keep `docs/`, `docs/ko/` and `docs/ja/` in sync when you change any of them.
- Run `pnpm check` and the relevant end-to-end suites before you ask for review.
