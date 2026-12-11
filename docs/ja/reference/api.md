# API {#api}

`@hinano/devtools` の公開 API の概要です。すべてのエクスポートには詳細な JSDoc が付いているため、エディター上で完全な説明と使用例を確認できます。

## 関数 {#functions}

### `init(options?)` {#init-options}

デフォルトのパネルと、渡されたプラグインを使って Hinano を起動し、`document.body` が存在するようになった時点でランチャーボタンをマウントします。実行中の[インスタンス](#hinanoinstance)を返します。

起動時のコンソール出力、エラー、リクエストをキャプチャできるよう、できるだけ早く呼び出してください。同時に存在できるインスタンスは 1 つだけです。`init` をもう一度呼び出すと同じインスタンスが返され、新しいオプションは無視されます。

```ts
import { init } from '@hinano/devtools'

if (import.meta.env.DEV) init()
```

### `get()` {#get}

`init` が作成したインスタンスを返します。Hinano が実行されていない場合は `undefined` を返します。自分では Hinano を起動すべきでないコードから使ってください。

### `destroy()` {#destroy}

UI を取り除き、すべてのプラグインのクリーンアップを実行して、セッションを切断します。`init` が作成したページエージェントも破棄され、パッチを当てた `console`、`fetch`、XHR、ストレージの各 API が元に戻ります。`options.agent` で渡したエージェントは動作したままになります。Hinano が実行されていない場合は何もしません。

### `mount(options?)` {#mount-options}

コンポーネント向けの、参照カウント付きの `init` です。最初の呼び出しで DevTools を作成し、以降の呼び出しではそれを再利用します。解放用の関数を返し、すべての解放関数が呼び出されてから 1 タスク後に Hinano が破棄されます。そのため、すぐに再マウントされるコンポーネント (React Strict Mode、ホットリロード) でも同じインスタンスが維持されます。[フレームワークコンポーネント](../guide/frameworks)がこれを使用しています。

### `defaultPlugins()` {#defaultplugins}

デフォルトのパネル (Console、Elements、Network、Resources、Sources、Performance、Issues、Info、Settings) の新しいインスタンスを作成します。`init({ defaults: false })` と組み合わせて、絞り込みや並べ替えに使ってください。

### `agentDomains(plugins)` {#agentdomains-plugins}

指定したプラグインのページ側プロトコルドメインと、`Runtime` ドメインを集めます。その結果を `@hinano/plugin-kit/agent` の `createAgent` に渡すと、UI が存在する前からキャプチャを開始できます。

```ts
import { createAgent } from '@hinano/plugin-kit/agent'
import { agentDomains, defaultPlugins, init } from '@hinano/devtools'

const plugins = defaultPlugins()
const agent = createAgent({ domains: agentDomains(plugins) })
init({ defaults: false, plugins, agent })
```

### `installEarlyHooks()` {#installearlyhooks}

早期フレームワークフックを設置します。**Settings › Early hooks** でオフにしたフックはスキップします。Hinano を後から起動する場合は、フレームワークが読み込まれる前に呼び出してください。すでに設置済みのフックには手を加えません。

### `createHinano(version, options?)` {#createhinano-version-options}

デフォルトのパネルなしで、渡したプラグインだけを持つインスタンスを作成します。カスタムビルド向けの関数で、ほとんどのアプリでは `init` を使うべきです。

### その他のエクスポート {#also-exported}

- `definePlugin` と `registerPlugin`。[プラグインを作る](./writing-plugins)を参照してください。
- デフォルトパネルのファクトリー: `consolePlugin`、`elementsPlugin`、`networkPlugin`、`resourcesPlugin`、`sourcesPlugin`、`performancePlugin`、`issuesPlugin`、`infoPlugin`、`settingsPlugin`。
- `version`。インストールされているパッケージのバージョンです。
- 型: `InitOptions`、`HinanoOptions`、`HinanoInstance`、`HinanoPlugin`、`PluginContext`、`PluginManifest`。

## オプション {#options}

`init`、`mount`、`Hinano.init`、およびフレームワークコンポーネントのオプションです。

| オプション      | デフォルト                 | 説明                                                                                                                                                                                                                                             |
| --------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `defaults`      | `true`                     | デフォルトのパネルを含めます。`false` にすると `plugins` だけで起動します。`Hinano.init` では使用できず、デフォルトのパネルが常に含まれます。                                                                                                    |
| `plugins`       | `[]`                       | 追加するプラグイン。デフォルトのパネルの後ろに、指定した順で追加されます。Hinano の起動前に `registerPlugin` でキューに入れられたプラグインは、それより先に追加されます。                                                                        |
| `defaultOpen`   | 前回の状態                 | ウィンドウを開いた状態で起動するかどうか。省略した場合、前回ページを離れたときに開いていれば再び開きます。                                                                                                                                       |
| `theme`         | `'system'`                 | デフォルトのテーマ。`'light'`、`'dark'`、`'system'` のいずれかです。ユーザーが Settings でテーマを選ぶまで使われます。ユーザーの選択はオリジンごとに `localStorage` に保存されて常に優先され、このオプションがそれを上書きすることはありません。 |
| `nonce`         | —                          | Hinano が挿入するスクリプトとフォールバック用スタイルの CSP nonce。プラグインにも `context.ui.nonce` として公開されます。                                                                                                                        |
| `container`     | `document.documentElement` | DevTools のホスト要素を追加する先の要素。デフォルトでは `<body>` の外側に置かれるため、body を差し替えるアプリ (Turbo、htmx) や body への transform があっても DevTools は影響を受けません。                                                     |
| `hooks`         | `true`                     | `false` にすると、早期フレームワークフックの設置をスキップします。                                                                                                                                                                               |
| `agent`         | 新しいエージェント         | 事前に作成したエージェントを再利用します。これにより、UI の起動前にキャプチャされた内容もパネルに表示されます。フレームワークコンポーネントの prop にはありません。                                                                              |
| `manifests`     | `[]`                       | 後から id で読み込むことができ、Settings に一覧表示される同梱プラグイン。script タグ用のビルドが自動で設定するもので、npm ユーザーが必要とすることはほとんどありません。                                                                         |
| `pluginBaseUrl` | —                          | 同梱プラグインのファイルを配信するベース URL。末尾は `/` にします。id が `react` のマニフェストは `<pluginBaseUrl>react.js` から取得されます。                                                                                                   |

## HinanoInstance {#hinanoinstance}

`init`、`get`、`createHinano`、`Hinano.init()` が返すオブジェクトです。

| メンバー                  | 説明                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `version`                 | Hinano のビルドのバージョン。                                                                                                                                                                                                                                                                                                                                                             |
| `session`                 | ページエージェントに接続されたプロトコルセッション。プラグインが受け取るものと同じです。                                                                                                                                                                                                                                                                                                  |
| `agent`                   | コンソール出力、エラー、リクエストをキャプチャするページ側のエージェント。                                                                                                                                                                                                                                                                                                                |
| `plugins`                 | プラグインの一覧取得、読み込み、削除と、自動読み込みおよび早期フックの管理を行います。`context.plugins` と同じものです。[後述](#plugins)を参照してください。                                                                                                                                                                                                                              |
| `show(pluginId?)`         | ウィンドウを開きます。タブを指定することもできます。                                                                                                                                                                                                                                                                                                                                      |
| `hide()`                  | ウィンドウを閉じます。キャプチャは継続します。                                                                                                                                                                                                                                                                                                                                            |
| `toggle()`                | ウィンドウが閉じていれば開き、開いていれば閉じます。                                                                                                                                                                                                                                                                                                                                      |
| `add(plugin)`             | 実行時にプラグインを追加します。読み込み済みの id を持つプラグインは、既存のものを置き換えます。より新しい API バージョン向けにビルドされたプラグインは、警告を出して拒否されます。                                                                                                                                                                                                       |
| `remove(pluginId)`        | プラグインと、そのタブおよびページ側ドメインを削除します。                                                                                                                                                                                                                                                                                                                                |
| `load(idOrUrl, options?)` | 同梱プラグインを id で、または任意のスクリプトやモジュールを URL で読み込みます。`{ type: 'module' }` を指定すると URL を ES モジュールとしてインポートし、その `default` または `plugin` エクスポートを追加します。同梱プラグインの id は、常に integrity チェック済みのクラシックスクリプトとして読み込まれます。すでに追加済みのプラグインの id を指定した場合は、すぐに解決されます。 |
| `destroy()`               | UI を取り除き、プラグインのクリーンアップを実行して、セッションを切断します。エージェントは破棄されません。                                                                                                                                                                                                                                                                               |

### `plugins` {#plugins}

`hinano.plugins`。プラグインには `context.plugins` としても渡されます。

| メンバー                      | 説明                                                                                                                                                                                        |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `list()`                      | 現在追加されているプラグインを、順番どおりに `{ id, name, hasPanel, builtin, preset }` の形式で返します。                                                                                   |
| `manifests()`                 | このビルドに同梱されているインテグレーション (読み込み済みかどうかを問いません)。npm パッケージでは空です。                                                                                 |
| `isLoaded(id)`                | この id のプラグインが現在追加されているかどうか。                                                                                                                                          |
| `load(idOrUrl, options?)`     | `hinano.load` と同じです。                                                                                                                                                                  |
| `remove(id)`                  | `hinano.remove` と同じです。                                                                                                                                                                |
| `autoload()`                  | 次回の訪問時に自動で読み込まれる同梱プラグインの id。                                                                                                                                       |
| `setAutoload(id, enabled)`    | 同梱プラグインを自動読み込みリストに追加、またはリストから削除します。同梱されていない id は無視されるため、URL が自動読み込みされることはありません。                                      |
| `detectedHooks()`             | このページでフレームワークを検出した早期フックの id (`react` など)。                                                                                                                        |
| `hooks()`                     | すべての早期フックを、設置順に `{ id, enabled }` の形式で返します。                                                                                                                         |
| `setHookEnabled(id, enabled)` | 次回のページ読み込みに向けて、早期フックをオンまたはオフにします。**Settings › Early hooks** のチェックボックスと同じ動作です。その場で何かが設置されたり削除されたりすることはありません。 |
| `subscribe(listener)`         | プラグインが追加・削除されたとき、または自動読み込みリストや有効なフックが変わったときに `listener` を呼び出します。購読を解除する関数を返します。                                          |

## script タグのグローバル {#script-tag-global}

script タグ用のビルドは、`Hinano.init`、`Hinano.get`、`Hinano.destroy`、`Hinano.definePlugin`、`Hinano.registerPlugin`、`Hinano.version` を公開します。[script タグ](../guide/script-tag#the-hinano-global)を参照してください。npm の `destroy` とは異なり、`Hinano.destroy()` はキャプチャを動作させたままにします。

## その他のパッケージ {#other-packages}

- `@hinano/bundler-plugin`: オプションは[バンドラープラグイン](../guide/bundlers#options)を参照してください。
- `@hinano/react`、`@hinano/vue`、`@hinano/svelte`、`@hinano/solid`、`@hinano/preact`: [フレームワークコンポーネント](../guide/frameworks)を参照してください。
- `@hinano/plugin-kit`: [プラグインを作る](./writing-plugins)を参照してください。ページエージェントとプロトコルは `@hinano/plugin-kit/agent` と `@hinano/plugin-kit/protocol` にあります。
- `@hinano/devtools/hooks`: 早期フックを選んで設置する `installHooks` を提供します。`@hinano/devtools/hooks/auto` をインポートすると、すべて設置されます。
