# 2.0 への移行

Hinano 2.0 では、npm パッケージが 50 個から 8 個に減りました。パネルはすべて `@hinano/devtools` に含まれるため、インストールは 1 つで済みます。変わったのはインポートパスだけで、パネルとそのオプション、プラグイン API は 1.1 と同じです。

| 使い方                          | 必要な作業                                                       |
| ------------------------------- | ---------------------------------------------------------------- |
| script タグ、ブックマークレット | URL の `@hinano/devtools@1` を `@hinano/devtools@2` に変更します |
| バンドラープラグイン            | `@hinano/bundler-plugin` を更新します                            |
| フレームワークコンポーネント    | 更新し、渡しているプラグインがあればインポートを変更します       |
| npm の `init()`                 | `@hinano/devtools` を更新し、以下のとおりインポートを変更します  |
| 自作のプラグイン                | [プラグインの作者向け](#plugin-authors)を参照してください        |

## インポートを変更する {#change-the-imports}

`package.json` から `@hinano/plugin-*` パッケージ (`@hinano/plugin-kit` を除く) と、次の表にあるその他のパッケージを削除し、新しいパスからインポートしてください。

| 1.x                                   | 2.0                                                     |
| ------------------------------------- | ------------------------------------------------------- |
| `@hinano/plugin-<id>`                 | `@hinano/devtools/<id>`                                 |
| `@hinano/plugin-<id>/bundle`          | `@hinano/devtools/plugins/<id>.js`                      |
| `@hinano/plugin-network/agent`        | `@hinano/devtools/network`                              |
| `@hinano/core`                        | `@hinano/devtools`                                      |
| `@hinano/hooks`、`@hinano/hooks/auto` | `@hinano/devtools/hooks`、`@hinano/devtools/hooks/auto` |
| `@hinano/agent`                       | `@hinano/plugin-kit/agent`                              |
| `@hinano/protocol`                    | `@hinano/plugin-kit/protocol`                           |

例:

```ts
import { swrPlugin } from '@hinano/plugin-swr' // [!code --]
import { swrPlugin } from '@hinano/devtools/swr' // [!code ++]
```

以前のパッケージは npm に残りますが、今後は更新されません。2.0 と混在させると Hinano の内部コードがアプリに二重に含まれるため、併用しないでください。

## プラグインの作者向け {#plugin-authors}

- `@hinano/plugin-kit` を 2.0 に更新してください。`@hinano/agent` と `@hinano/protocol` は依存関係ではなくなり、`@hinano/plugin-kit` に含まれます。
- モジュール拡張の `declare module '@hinano/protocol'` を `declare module '@hinano/plugin-kit/protocol'` に変更してください。`@hinano/plugin-kit` を拡張する宣言はそのままで構いません。
- 他のパネルのサービスやコマンドの型が必要な場合は、`import type {} from '@hinano/plugin-network'` を `import type {} from '@hinano/devtools/network'` に置き換えてください。
- `@hinano/ui` と `@hinano/inspector`、`@hinano/core` の `loadScript` と `scriptBase` は内部専用になり、代わりになるものはありません。
