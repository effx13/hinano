# オプションプラグイン {#optional-plugins}

Hinano には、人気のあるフレームワークやライブラリ向けのインテグレーションと、いくつかの追加ツールが同梱されています。要求されるまで読み込まれないため、使わなければコストはかかりません。

## 有効にする {#turning-them-on}

script タグ、ブックマークレット、バンドラープラグインの場合、以下のインテグレーションはすべて同梱済みです。

- **Settings から:** **Settings › Integrations** を開いて **Load** をタップします。**Load automatically** にチェックを入れると、同じオリジンのすべてのページで読み込まれます。
- **script タグから:** `data-plugins="react,tanstack-query"`。
- **バンドラープラグインから:** `hinano({ plugins: ['react'] })`。
- **コードから:** `Hinano.init().then((hinano) => hinano.load('react'))`。

それぞれが `dist/plugins/<id>.js` という独立したファイルで、読み込み時に Subresource Integrity で検証されます。

[npm パッケージ](./npm)の場合は、プラグインのパッケージをインストールして `init` に渡してください。

```ts
import { init } from '@hinano/devtools'
import { reactPlugin } from '@hinano/plugin-react'

init({ plugins: [reactPlugin] })
```

## フレームワーク・ライブラリ用パネル {#framework-and-library-panels}

| Id                | パッケージ                       | 表示内容                                                                                                                                |
| ----------------- | -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `react`           | `@hinano/plugin-react`           | コンポーネントツリー、props、hooks、プロファイラー。                                                                                    |
| `vue`             | `@hinano/plugin-vue`             | コンポーネントツリーと状態、Pinia ストア、ルーター。                                                                                    |
| `preact`          | `@hinano/plugin-preact`          | コンポーネントツリーと状態。                                                                                                            |
| `solid`           | `@hinano/plugin-solid`           | オーナーツリー、シグナル、ストア。                                                                                                      |
| `svelte`          | `@hinano/plugin-svelte`          | コンポーネントツリーと状態。                                                                                                            |
| `angular`         | `@hinano/plugin-angular`         | コンポーネントツリーと変更検知。                                                                                                        |
| `redux`           | `@hinano/plugin-redux`           | アクション、状態、差分、タイムトラベル。Zustand など、Redux DevTools を利用するライブラリにも対応。                                     |
| `tanstack-query`  | `@hinano/plugin-tanstack-query`  | あなたの `QueryClient` に対する公式の TanStack Query DevTools。                                                                         |
| `tanstack-router` | `@hinano/plugin-tanstack-router` | ルート、マッチ、ルーターの状態。                                                                                                        |
| `graphql`         | `@hinano/plugin-graphql`         | あらゆるクライアントからの GraphQL オペレーションと、Apollo のキャッシュ。                                                              |
| `three`           | `@hinano/plugin-three`           | three.js のシーン、オブジェクト、マテリアル、レンダラー情報。                                                                           |
| `tanstack-form`   | `@hinano/plugin-tanstack-form`   | ページ内のすべての TanStack Form の値、状態、フィールドごとのエラー、送信履歴。フォームのリセットと強制送信もできます。開発ビルドのみ。 |

React、Vue、Preact、Solid、Svelte、Redux、three.js は、フレームワークが読み込まれる前に Hinano が設置する小さなフックに依存しています。パネルに「アプリが見つからない」と表示される場合は、Hinano が先に実行されるようにしてください。script タグを `<head>` の先頭に置くか、バンドラープラグインを使います。アプリの邪魔になるフックは **Settings › Early hooks** でオフにでき、変更は次回の再読み込みで反映されます。

TanStack Query と TanStack Router は、それぞれの公式 DevTools が使用するグローバル (`window.__TANSTACK_QUERY_CLIENT__` と `window.__TSR_ROUTER__`) に登録されたクライアントやルーターを見つけます。npm の場合は、`tanstackQueryPlugin({ client })` や `tanstackRouterPlugin({ router })` のように直接渡すこともできます。

React、TanStack Query、TanStack Router のパネルは、公式の DevTools UI を iframe 内で実行し、インラインスクリプトで起動します。CSP でインラインスクリプトを許可していないページでは、[nonce](./security#content-security-policy) が必要です。

TanStack Form v1 がフォームの情報を通知するのは開発ビルドだけで、hinano は最初のフォームより前、遅くとも数秒以内に読み込まれている必要があります。TanStack Devtools が先に接続できるよう、フォームは最初のマウントから約 3 秒後に表示されます。強制送信でもバリデーションは実行されます。

## ツール {#tools}

以下のパネルは、Chrome DevTools の **More tools** メニューにあるツールにならったものです。

| Id           | パッケージ                  | 機能                                                                                                                                                                               |
| ------------ | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sensors`    | `@hinano/plugin-sensors`    | 位置情報 (プリセットの都市、任意の座標、またはエラー) と端末の向きを上書き。ページから見えるタイムゾーンとロケールも表示。                                                         |
| `rendering`  | `@hinano/plugin-rendering`  | タッチの表示、レイアウトシフト領域のハイライト、要素のアウトライン表示、`prefers-color-scheme` と `prefers-reduced-motion` のエミュレーション。                                    |
| `media`      | `@hinano/plugin-media`      | すべての audio / video 要素の状態、バッファ範囲、ドロップフレーム、イベント、エラーを一覧表示。再生、ミュート、シーク、速度変更が可能。                                            |
| `animations` | `@hinano/plugin-animations` | CSS アニメーション、トランジション、Web Animations を一覧表示。一時停止、25% または 10% へのスロー再生、スクラブ、リプレイに加え、キーフレームの確認と再生時間・遅延の編集が可能。 |

いくつか補足します。

- **Sensors** の上書きは保存され、オフにするまで次回以降の読み込みでも再適用されます。位置情報の上書きをオン・オフしてもページの `watchPosition` の id は有効なままなので、実行中のウォッチは新しいソースでそのまま継続します。タイムゾーンとロケールは参考として表示されるだけで、上書きはできません。iOS では、実際の向きのイベントを受け取るには HTTPS 上での権限プロンプトが必要です。パネルにはそのためのボタンがあります。
- **Animations** は、アニメーションをタップすると、そのターゲットを Elements パネルで表示します。スロー再生またはすべて一時停止が設定されている間は、新しいアニメーションも遅くなるよう `Element.prototype.animate` をラップし、通常速度に戻すと元に戻します。
- **Rendering** の設定は保存され、次回の読み込みで再適用されます。メディアのエミュレーションは、同一オリジンのスタイルシートにある `@media` ルールを書き換え、`matchMedia` にパッチを当てます。そのため、クロスオリジンのスタイルシートや shadow root 内のスタイルは実際の値のままになります。レイアウトシフト領域は Chromium のみです。
- **Media** は、プラグインを読み込んだ時点からイベントを記録します。`new Audio()` のようにページ内にないプレーヤーは、ページが `play()` を呼び出すと一覧に表示されます。そのために `HTMLMediaElement.prototype.play` を、MediaSource のプレーヤーを追跡するために `URL.createObjectURL`、`addSourceBuffer`、`changeType` をラップし、プラグインを削除すると元に戻します。iframe 内のプレーヤーは表示されません。コーデックが表示されるのは MediaSource のプレーヤーだけです。ビットレートは推定値で、ブラウザーの対応が必要です。
