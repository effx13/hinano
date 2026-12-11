# Migrating to 2.0

hinano 2.0 publishes 8 packages instead of 50. The panels are now part of `@hinano/devtools`, so one install covers them all. Only import paths changed: the panels, their options and the plugin API are the same as in 1.1.

| You use                   | What to do                                                     |
| ------------------------- | -------------------------------------------------------------- |
| Script tag or bookmarklet | Change `@hinano/devtools@1` in the URL to `@hinano/devtools@2` |
| Bundler plugin            | Update `@hinano/bundler-plugin`                                |
| Framework component       | Update it, and change the imports of any plugins you pass      |
| `init()` from npm         | Update `@hinano/devtools`, and change the imports below        |
| Your own plugin           | See [Plugin authors](#plugin-authors)                          |

## Change the imports

Remove the `@hinano/plugin-*` packages (except `@hinano/plugin-kit`) and the other packages in this table from your `package.json`, then import from the new paths:

| 1.x                                   | 2.0                                                     |
| ------------------------------------- | ------------------------------------------------------- |
| `@hinano/plugin-<id>`                 | `@hinano/devtools/<id>`                                 |
| `@hinano/plugin-<id>/bundle`          | `@hinano/devtools/plugins/<id>.js`                      |
| `@hinano/plugin-network/agent`        | `@hinano/devtools/network`                              |
| `@hinano/core`                        | `@hinano/devtools`                                      |
| `@hinano/hooks`, `@hinano/hooks/auto` | `@hinano/devtools/hooks`, `@hinano/devtools/hooks/auto` |
| `@hinano/agent`                       | `@hinano/plugin-kit/agent`                              |
| `@hinano/protocol`                    | `@hinano/plugin-kit/protocol`                           |

For example:

```ts
import { swrPlugin } from '@hinano/plugin-swr' // [!code --]
import { swrPlugin } from '@hinano/devtools/swr' // [!code ++]
```

The old packages stay on npm, but get no more updates. Don't mix them with 2.0: your app would load a second copy of hinano's internals.

## Plugin authors {#plugin-authors}

- Update `@hinano/plugin-kit` to 2.0. It no longer depends on `@hinano/agent` and `@hinano/protocol`; it contains them.
- Change module augmentations from `declare module '@hinano/protocol'` to `declare module '@hinano/plugin-kit/protocol'`. Those of `@hinano/plugin-kit` stay as they are.
- For the types of another panel's services and commands, replace `import type {} from '@hinano/plugin-network'` with `import type {} from '@hinano/devtools/network'`.
- `@hinano/ui`, `@hinano/inspector`, and `loadScript` and `scriptBase` from `@hinano/core`, are internal now and have no replacement.
