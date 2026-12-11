---
'@hinano/devtools': major
'@hinano/plugin-kit': major
'@hinano/bundler-plugin': major
'@hinano/react': major
'@hinano/vue': major
'@hinano/svelte': major
'@hinano/solid': major
'@hinano/preact': major
---

Publish 8 packages instead of 50. The panels now come with `@hinano/devtools`: import `@hinano/plugin-<id>` from `@hinano/devtools/<id>`, and `@hinano/hooks` from `@hinano/devtools/hooks`. `@hinano/agent` and `@hinano/protocol` are now `@hinano/plugin-kit/agent` and `@hinano/plugin-kit/protocol`. `@hinano/core`, `@hinano/ui` and `@hinano/inspector` are internal. The script tag, the bookmarklet and the bundler plugin work as before. See the [migration guide](https://effx13.github.io/hinano/guide/migration).
