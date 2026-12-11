# script タグ (CDN) {#script-tag-cdn}

script タグ用のビルドは `hinano.js` という単一のファイルで、どんなページにもそのまま追加できます。アプリより先に実行されるよう、`<head>` の先頭に置いてください。

::: code-group

```html [jsDelivr]
<script src="https://cdn.jsdelivr.net/npm/@hinano/devtools@2/dist/hinano.js"></script>
```

```html [unpkg]
<script src="https://unpkg.com/@hinano/devtools@2/dist/hinano.js"></script>
```

:::

これだけです。ページの読み込みが終わってブラウザがアイドル状態になると、Hinano が起動してランチャーボタンを表示します。

::: tip バージョン範囲を指定しても安全です
`hinano.js` は `hinano-ui.js`、パネルのファイル、プラグインを自身と同じディレクトリから読み込み、それぞれを自身のビルドに埋め込まれた integrity ハッシュで検証します。URL が `@1` のような範囲を指している場合でも、後続のファイルは実行中の `hinano.js` とまったく同じバージョンから取得されるため、途中で新しいリリースが公開されても 2 つのビルドが混ざることはありません。

`@1` を指定すると、常に最新の 1.x が使われます。本番サイトのようにすべての訪問者へ同じビルドを配信したい場合は、正確なバージョン (例: `@1.0.0`) に固定してください。パッケージ名だけの URL (`https://cdn.jsdelivr.net/npm/@hinano/devtools` または `https://unpkg.com/@hinano/devtools`) も使えます。どちらの CDN もこの URL に対して `dist/hinano.js` を返します。
:::

## script の属性 {#script-attributes}

script タグは `data-*` 属性で設定します。

| 属性                         | 効果                                                                                                                                                                                  |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `data-open="true"`           | ページがアイドル状態になるのを待たず、すぐに UI を読み込んでウィンドウを開きます。                                                                                                    |
| `data-auto="false"`          | UI を起動しません。キャプチャは動作し続けるので、DevTools が必要になったら自分で `Hinano.init()` を呼び出してください。[必要なときに起動する](#start-on-demand)を参照してください。   |
| `data-plugins="react,redux"` | UI の起動と同時に、指定した同梱インテグレーションを読み込みます。id は[オプションプラグイン](./plugins)を参照してください。                                                           |
| `data-theme="dark"`          | デフォルトのテーマ。`light`、`dark`、`system` のいずれかです。誰かが Settings でテーマを選ぶまで使われます。選んだテーマはオリジンごとに保存され、以降はそちらが優先されます。        |
| `data-hooks="false"`         | すべての早期フレームワークフック (React DevTools フックなど) をスキップします。アプリと競合する場合にのみ使ってください。個別のフックは **Settings › Early hooks** でオフにできます。 |
| `nonce="..."`                | Hinano が挿入するすべてのスクリプトとスタイルに再利用されるため、nonce ベースの CSP の下でも動作します。                                                                              |

```html
<script
  src="https://cdn.jsdelivr.net/npm/@hinano/devtools@2/dist/hinano.js"
  data-plugins="react,tanstack-query"
  data-theme="dark"
></script>
```

## 必要なときに起動する {#start-on-demand}

キャプチャはスクリプトが実行されるとすぐに始まりますが、UI は必要になるまで遅らせることができます。たとえば、URL に `?debug` が含まれるときだけ起動する場合は次のようにします。

```html
<script
  src="https://cdn.jsdelivr.net/npm/@hinano/devtools@2/dist/hinano.js"
  data-auto="false"
></script>
<script>
  if (location.search.includes('debug')) Hinano.init({ defaultOpen: true })
</script>
```

エージェントはずっと記録を続けているため、`Hinano.init()` より前のログやリクエストも表示されます。

`data-auto="false"` を指定すると、`data-open`、`data-theme`、`data-plugins` 属性は適用されません。これらは自動起動のための属性だからです。代わりに `defaultOpen` と `theme` を `Hinano.init()` に渡し、インテグレーションはインスタンスから読み込んでください。`data-hooks` と `nonce` はスクリプトの実行時に効果を持つため、引き続き適用されます。

```js
Hinano.init({ defaultOpen: true, theme: 'dark' }).then((hinano) => hinano.load('react'))
```

## `Hinano` グローバル {#the-hinano-global}

スクリプトが定義する公開グローバルは `Hinano` の 1 つだけです (内部状態はいくつかの `__HINANO_*__` キーの下に置かれます)。

| メンバー                        | 説明                                                                                                                                                                                                                                                                  |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Hinano.init(options?)`         | UI を起動し、[インスタンス](../reference/api#hinanoinstance)で解決されます。再度呼び出すと同じインスタンスで解決され、新しいオプションは無視されます。`hinano-ui.js` を読み込めない場合 (CSP にブロックされた場合など) は reject され、次の呼び出しで再試行されます。 |
| `Hinano.get()`                  | 実行中のインスタンス。UI の起動前は `undefined`。                                                                                                                                                                                                                     |
| `Hinano.destroy()`              | UI を取り除き、プラグインのクリーンアップを実行します。キャプチャは動作し続けるため、次の `init()` ではその間の出来事もすべて表示されます。                                                                                                                           |
| `Hinano.definePlugin(plugin)`   | プラグインを宣言します。[プラグインを作る](../reference/writing-plugins)を参照してください。                                                                                                                                                                          |
| `Hinano.registerPlugin(plugin)` | 実行中の DevTools にプラグインを追加します。未起動の場合は、起動するまでキューに入れます。                                                                                                                                                                            |
| `Hinano.version`                | 読み込まれたバンドルのバージョン。                                                                                                                                                                                                                                    |

`Hinano.init()` は、npm パッケージの `init` と同じ[オプション](../reference/api#options)を受け取ります。ただし `defaults` は除きます。デフォルトのパネルは常に含まれ、`plugins` はその後ろに追加されます。

```js
Hinano.init().then((hinano) => {
  hinano.load('react')
  hinano.show('console')
})
```

## セルフホスティング {#self-hosting}

Hinano を自分のオリジンから配信するには、`@hinano/devtools` の `dist` ディレクトリ全体 (`hinano.js`、`hinano-ui.js`、`plugins/` を含みます) をコピーし、script タグをそのコピーに向けてください。ファイルは同じ場所にまとめて置き、すべて同じリリースのものでなければなりません。そうでないと integrity チェックに失敗します。[バンドラープラグイン](./bundlers)を使えば、これを自動で行えます。
