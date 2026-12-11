# Contributing

English | [한국어](./CONTRIBUTING-ko_KR.md)

Bug reports, panel ideas and pull requests are welcome. The docs site has a shorter version of this page, with a map of the repository: [Contributing](https://effx13.github.io/hinano/guide/contributing).

## Setup

hinano needs Node.js 24 and pnpm 12.

```sh
pnpm install
pnpm dev        # build, watch, and serve every example in examples/
pnpm dev basic  # serve only the named examples
```

`pnpm dev` prints a LAN address for each example, so you can open it on a phone on the same network.

## Commands

```sh
pnpm build      # build packages/* and plugins/*, and check the size budgets
pnpm test       # unit tests (vitest)
pnpm lint       # oxlint
pnpm format     # oxfmt
pnpm typecheck  # tsc in every package
pnpm check      # format:check, lint, build, typecheck and test
```

Work on one package with `pnpm --filter @hinano/<name> <script>`, for example `pnpm --filter @hinano/plugin-network test`. The docs site is `pnpm --filter @hinano/docs dev`.

End-to-end suites live in `examples/*/e2e` and are not part of `pnpm test`. They drive headless Chrome over CDP against the dev servers, so start `pnpm dev <example>` first, then run a suite from the repository root:

```sh
pnpm dev basic
node examples/basic/e2e/a11y.mjs
```

The header comment of each file lists the servers it needs and its flags.

## Guidelines

- Keep the page clean. hinano runs inside other people's sites: no globals, styles or prototype changes may leak. `examples/isolation/e2e/run.mjs` checks this.
- Keep it small. The scripts are injected at runtime, so every kilobyte counts. `packages/devtools/scripts/size.mjs` holds the size budgets and the build fails past them. Everything must stay tree-shakeable.
- Mobile first. Touch targets of at least 24px, text inputs at 16px while focused so iOS does not zoom, accessible names on controls, and no axe violations (`examples/basic/e2e/a11y.mjs`).
- Document exported APIs with JSDoc. Prefer clear names over comments.
- Keep `docs/`, `docs/ko/` and `docs/ja/` in sync when you change any of them.

[AGENTS.md](./AGENTS.md) describes the architecture and the code rules in more detail. It is written for coding agents, and is a good overview for people too.

## Adding a plugin

If you build a plugin that other people would find useful (a framework, a state library, a protocol), send a pull request that adds it under `plugins/`. It is then released as part of `@hinano/devtools`, tested in CI, and updated together with the plugin API when it changes.

A plugin in `plugins/` needs:

- A package in `plugins/<id>` named `@hinano/plugin-<id>`, with `"private": true`: it ships inside `@hinano/devtools`. Use an existing optional plugin such as `plugins/redux` as a reference.
- A `"hinano": { "plugin": { id, name, description, bundle, hook? } }` manifest in its `package.json`, and a `src/register.ts` that calls `registerPlugin`.
- An entry in the `devDependencies` of `@hinano/devtools`, so the build ships it as a lazy bundle at `dist/plugins/<id>.js` and lists it under Settings › Integrations.
- A `"./<id>"` entry in the `exports` of `@hinano/devtools`, so that npm users can import it from `@hinano/devtools/<id>`.
- A small bundle that doesn't duplicate modules from the shared runtime.
- Unit tests and a `README.md`.
- A row in the tables in `docs/guide/plugins.md`, `docs/ko/guide/plugins.md` and `docs/ja/guide/plugins.md`.
- A changeset.

Plugins that can't be public, such as company-internal ones, can stay outside the repository. [Writing a plugin](https://effx13.github.io/hinano/reference/writing-plugins) covers the API for both, and [Contributing](https://effx13.github.io/hinano/guide/contributing#in-tree-plugins) shows the manifest in detail.

## AI-assisted contributions

Changes written with AI tools are welcome. You are the author, and you are responsible for the change:

- Point your tool at [AGENTS.md](./AGENTS.md). The change must follow it.
- `pnpm check` passes: format, lint, build (including the size budgets), typecheck and tests.
- The end-to-end suites that cover the change pass: at minimum `a11y` for UI changes and `isolation` for anything that touches the page.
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
- Commit subjects use a type prefix, as in the existing history: `feat:`, `fix:`, `docs:`, `ci:`.
- Give the pull request title the same type prefix (`feat: …`); CI checks it. CI also fails when a published package changes without a changeset (run `pnpm changeset --empty` if the change needs no release), and comments the bundle size difference.
- Describe what changes and why, and link the issue if there is one.
- Run `pnpm check` and the relevant end-to-end suites before you ask for review.
