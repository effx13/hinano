# Contributing

English | [한국어](./CONTRIBUTING-ko_KR.md)

Thanks for helping make hinano better. Bug reports, panel ideas and pull requests are all welcome.

## Setup

hinano needs Node.js 24 and pnpm 12.

```sh
pnpm install
pnpm dev        # build, watch, and serve every example in examples/
pnpm dev basic  # serve only some examples
```

`pnpm dev` prints a LAN address for each example, so you can open it on a phone on the same network.

## Checks

```sh
pnpm check      # format, lint, build, typecheck and unit tests
```

End-to-end suites live in `examples/*/e2e`. They drive Chrome over CDP against the dev servers, so start `pnpm dev` first, then run one with `node e2e/<file>.mjs` inside the example.

## Guidelines

- Keep the page clean. hinano runs inside other people's sites: no globals, styles or prototype changes may leak. `examples/isolation` checks this.
- Keep it small. The scripts are injected at runtime, so every kilobyte counts. `packages/devtools/scripts/size.mjs` enforces budgets, and everything must stay tree-shakeable.
- Mobile first. Touch targets of at least 24px, inputs of at least 16px so iOS does not zoom, and no axe violations (`examples/basic/e2e/a11y.mjs`).
- Document exported APIs with JSDoc. Prefer clear names over comments.

## Changesets

Every pull request that changes a published package needs a changeset:

```sh
pnpm changeset
```

Pick the packages, the bump type and write a one-line summary for the changelog.
