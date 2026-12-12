# @hinano/plugin-kit

## 2.0.1

### Patch Changes

- [#50](https://github.com/effx13/hinano/pull/50) [`61cad57`](https://github.com/effx13/hinano/commit/61cad577a339e47aae1e365f1581d1c647ad3a60) Thanks [@effx13](https://github.com/effx13)! - The documentation moved to https://docs.hinano.dev/. Links to the old address redirect there.

## 2.0.0

### Major Changes

- [#45](https://github.com/effx13/hinano/pull/45) [`501c3d5`](https://github.com/effx13/hinano/commit/501c3d587e2bc2ab01b04ec01789cf291426cd3f) Thanks [@effx13](https://github.com/effx13)! - Publish 8 packages instead of 50. The panels now come with `@hinano/devtools`: import `@hinano/plugin-<id>` from `@hinano/devtools/<id>`, and `@hinano/hooks` from `@hinano/devtools/hooks`. `@hinano/agent` and `@hinano/protocol` are now `@hinano/plugin-kit/agent` and `@hinano/plugin-kit/protocol`. `@hinano/core`, `@hinano/ui` and `@hinano/inspector` are internal. The script tag, the bookmarklet and the bundler plugin work as before. See the [migration guide](https://effx13.github.io/hinano/guide/migration).

## 1.1.0

### Minor Changes

- [#42](https://github.com/effx13/hinano/pull/42) [`d4891fd`](https://github.com/effx13/hinano/commit/d4891fd8f7481ad804f596e5aae960c2e9ea0b70) Thanks [@effx13](https://github.com/effx13)! - Settings › Integrations groups the optional plugins into developer tools, frameworks and libraries, in a fixed order.

### Patch Changes

- Updated dependencies [[`579999a`](https://github.com/effx13/hinano/commit/579999af3fb497abe260779e8838aa9324960aea), [`3d587b5`](https://github.com/effx13/hinano/commit/3d587b5d8c9ae481781cd02116fba484c699473e)]:
  - @hinano/agent@1.1.0
  - @hinano/protocol@1.1.0

## 1.0.1

### Patch Changes

- Updated dependencies [[`e2dd11e`](https://github.com/effx13/hinano/commit/e2dd11eb0dbd90505704b437e91fbb5c0b234d5d)]:
  - @hinano/agent@1.0.1
  - @hinano/protocol@1.0.1
