# オプションプラグイン {#optional-plugins}

Hinano には、人気のあるフレームワークやライブラリ向けのインテグレーションと、いくつかの追加ツールが同梱されています。要求されるまで読み込まれないため、使わなければコストはかかりません。

## 有効にする {#turning-them-on}

script タグ、ブックマークレット、バンドラープラグインの場合、以下のインテグレーションはすべて同梱済みです。

- **Settings から:** **Settings › Integrations** を開いて **Load** をタップします。**Load automatically** にチェックを入れると、同じオリジンのすべてのページで読み込まれます。
- **script タグから:** `data-plugins="react,tanstack-query"`。
- **バンドラープラグインから:** `hinano({ plugins: ['react'] })`。
- **コードから:** `Hinano.init().then((hinano) => hinano.load('react'))`。

それぞれが `dist/plugins/<id>.js` という独立したファイルで、読み込み時に Subresource Integrity で検証されます。

[npm パッケージ](./npm)の場合は、プラグインをサブパスからインポートして `init` に渡してください。

```ts
import { init } from '@hinano/devtools'
import { reactPlugin } from '@hinano/devtools/react'

init({ plugins: [reactPlugin] })
```

## フレームワーク・ライブラリ用パネル {#framework-and-library-panels}

| Id                | インポートパス                     | 表示内容                                                                                                                                                                   |
| ----------------- | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `react`           | `@hinano/devtools/react`           | コンポーネントツリー、props、hooks、プロファイラー。                                                                                                                       |
| `vue`             | `@hinano/devtools/vue`             | コンポーネントツリーと状態、Pinia ストア、ルーター。                                                                                                                       |
| `preact`          | `@hinano/devtools/preact`          | コンポーネントツリーと状態。                                                                                                                                               |
| `solid`           | `@hinano/devtools/solid`           | オーナーツリー、シグナル、ストア。                                                                                                                                         |
| `svelte`          | `@hinano/devtools/svelte`          | コンポーネントツリーと状態。                                                                                                                                               |
| `angular`         | `@hinano/devtools/angular`         | コンポーネントツリーと変更検知。                                                                                                                                           |
| `redux`           | `@hinano/devtools/redux`           | アクション、状態、差分、タイムトラベル。Zustand など、Redux DevTools を利用するライブラリにも対応。                                                                        |
| `tanstack-query`  | `@hinano/devtools/tanstack-query`  | あなたの `QueryClient` に対する公式の TanStack Query DevTools。                                                                                                            |
| `tanstack-router` | `@hinano/devtools/tanstack-router` | ルート、マッチ、ルーターの状態。                                                                                                                                           |
| `graphql`         | `@hinano/devtools/graphql`         | あらゆるクライアントからの GraphQL オペレーションと、Apollo のキャッシュ。                                                                                                 |
| `three`           | `@hinano/devtools/three`           | three.js のシーン、オブジェクト、マテリアル、レンダラー情報。                                                                                                              |
| `react-hook-form` | `@hinano/devtools/react-hook-form` | 表示中の React Hook Form のフォームについて、状態と各フィールドの値、エラー、dirty・touched の有無を表示します。検証やリセットのほか、フィールドをページ上で確認できます。 |
| `swr`             | `@hinano/devtools/swr`             | SWR のキャッシュキーの状態、データ、エラー、リクエスト履歴を表示し、キーの再検証や削除ができます。                                                                         |
| `tanstack-form`   | `@hinano/devtools/tanstack-form`   | ページ内のすべての TanStack Form の値、状態、フィールドごとのエラー、送信履歴。フォームのリセットと強制送信もできます。開発ビルドのみ。                                    |

React、Vue、Preact、Solid、Svelte、Redux、three.js は、フレームワークが読み込まれる前に Hinano が設置する小さなフックに依存しています。パネルに「アプリが見つからない」と表示される場合は、Hinano が先に実行されるようにしてください。script タグを `<head>` の先頭に置くか、バンドラープラグインを使います。アプリの邪魔になるフックは **Settings › Early hooks** でオフにでき、変更は次回の再読み込みで反映されます。

TanStack Query と TanStack Router は、それぞれの公式 DevTools が使用するグローバル (`window.__TANSTACK_QUERY_CLIENT__` と `window.__TSR_ROUTER__`) に登録されたクライアントやルーターを見つけます。npm の場合は、`tanstackQueryPlugin({ client })` や `tanstackRouterPlugin({ router })` のように直接渡すこともできます。

React、TanStack Query、TanStack Router のパネルは、公式の DevTools UI を iframe 内で実行し、インラインスクリプトで起動します。CSP でインラインスクリプトを許可していないページでは、[nonce](./security#content-security-policy) が必要です。

React Hook Form は、アプリが読み取る `formState` の値だけを計算し、パネルがそれを有効にすることはありません。アプリが `isValid` を読み取らない場合は「not tracked」と表示され、読み取られない dirty は既定値との比較で求めます。
SWR パネルには SWR 2 が必要で、hinano は SWR より先に実行されている必要があります。再検証はマウント中のコンポーネントを通じて行われるため、どのコンポーネントも取得していないキーのデータは変わりません。リクエスト履歴はパネルを読み込んだ時点から記録されます。
TanStack Form v1 がフォームの情報を通知するのは開発ビルドだけで、hinano は最初のフォームより前、遅くとも数秒以内に読み込まれている必要があります。TanStack Devtools が先に接続できるよう、フォームは最初のマウントから約 3 秒後に表示されます。強制送信でもバリデーションは実行されます。

## ツール {#tools}

以下のパネルは、Chrome DevTools の **More tools** メニューにあるツールにならったものです。

| Id                    | インポートパス                         | 機能                                                                                                                                                                                                         |
| --------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `sensors`             | `@hinano/devtools/sensors`             | 位置情報 (プリセットの都市、任意の座標、またはエラー) と端末の向きを上書き。ページから見えるタイムゾーンとロケールも表示。                                                                                   |
| `rendering`           | `@hinano/devtools/rendering`           | タッチの表示、レイアウトシフト領域のハイライト、要素のアウトライン表示、印刷メディア、`prefers-color-scheme` などのメディア特性、視覚障害のエミュレーション。                                                |
| `media`               | `@hinano/devtools/media`               | すべての audio / video 要素の状態、バッファ範囲、ドロップフレーム、イベント、エラーを一覧表示。再生、ミュート、シーク、速度変更が可能。                                                                      |
| `animations`          | `@hinano/devtools/animations`          | CSS アニメーション、トランジション、Web Animations を一覧表示。一時停止、25% または 10% へのスロー再生、スクラブ、リプレイに加え、キーフレームの確認と再生時間・遅延の編集が可能。                           |
| `accessibility`       | `@hinano/devtools/accessibility`       | axe-core でページの WCAG 2.2 A/AA とベストプラクティスの問題を検査し、該当する要素をハイライトし、見出し構造、ランドマーク、アクセシブルな名前付きのタブ順序を表示します。結果はレポートとしてコピーできます |
| `changes`             | `@hinano/devtools/changes`             | hinano で編集したスタイル、CSS ルール、属性、テキスト、HTML、ストレージを確認し、CSS としてコピーしたり元に戻したりします                                                                                    |
| `css-overview`        | `@hinano/devtools/css-overview`        | ページの色、コントラストの問題、フォント、効果のない宣言、メディアクエリを一覧表示します。CSS カバレッジを記録し、未使用のルールをコピーできます。                                                           |
| `performance-monitor` | `@hinano/devtools/performance-monitor` | フレームレート、メインスレッドの負荷、JS ヒープ、DOM 要素数、リクエスト、レイアウトシフトをリアルタイムのグラフで表示します。hinano を閉じてもページに残る小さなグラフも使えます。                           |
| `prefetch`            | `@hinano/devtools/prefetch`            | プリフェッチ、プリロード、投機ルール（speculation rules）のサイズと使用の有無を一覧にし、ページのリンクをプリフェッチの状態ごとに枠線で示します。                                                            |
| `recorder`            | `@hinano/devtools/recorder`            | クリック、入力、キー操作、スクロール、ページ移動を記録して再生します。Chrome の Recorder の JSON、Playwright のテスト、Puppeteer のスクリプトとして書き出せます。                                            |
| `request-conditions`  | `@hinano/devtools/request-conditions`  | ネットワークの速度制限 (Fast 4G からオフライン、カスタムまで) と、URL ごとの `fetch`・`XMLHttpRequest` のブロック、速度制限、遅延、失敗、モックレスポンス。                                                  |
| `search`              | `@hinano/devtools/search`              | ページの HTML、スクリプト、スタイルシート、リクエスト、記録されたレスポンスのテキストを検索。大文字と小文字の区別や正規表現にも対応。                                                                        |
| `webaudio`            | `@hinano/devtools/webaudio`            | オーディオコンテキストの状態、時刻、レイテンシを一覧し、再開や一時停止ができます。音が出ない理由、ノードグラフとパラメーターの現在値、出力レベルも確認できます。                                             |

いくつか補足します。

- **Sensors** の上書きは保存され、オフにするまで次回以降の読み込みでも再適用されます。位置情報の上書きをオン・オフしてもページの `watchPosition` の id は有効なままなので、実行中のウォッチは新しいソースでそのまま継続します。タイムゾーンとロケールは参考として表示されるだけで、上書きはできません。iOS では、実際の向きのイベントを受け取るには HTTPS 上での権限プロンプトが必要です。パネルにはそのためのボタンがあります。
- **Animations** は、アニメーションをタップすると、そのターゲットを Elements パネルで表示します。スロー再生またはすべて一時停止が設定されている間は、新しいアニメーションも遅くなるよう `Element.prototype.animate` をラップし、通常速度に戻すと元に戻します。
- **Media** は、プラグインを読み込んだ時点からイベントを記録します。`new Audio()` のようにページ内にないプレーヤーは、ページが `play()` を呼び出すと一覧に表示されます。そのために `HTMLMediaElement.prototype.play` を、MediaSource のプレーヤーを追跡するために `URL.createObjectURL`、`addSourceBuffer`、`changeType` をラップし、プラグインを削除すると元に戻します。iframe 内のプレーヤーは表示されません。コーデックが表示されるのは MediaSource のプレーヤーだけです。ビットレートは推定値で、ブラウザーの対応が必要です。
- **Rendering** の設定は保存され、次回の読み込みで再適用されます。メディアのエミュレーションは、同一オリジンのスタイルシートにある `@media` ルールを書き換え、`matchMedia` にパッチを当てます。そのため、クロスオリジンのスタイルシートや shadow root 内のスタイルは実際の値のままになります。視覚障害のエミュレーションは hinano を含む画面全体に適用されます。レイアウトシフト領域は Chromium のみです。
- **Request conditions** が適用されるのは、ページが呼び出した `fetch` と非同期の `XMLHttpRequest` だけです。ページ遷移、HTML や CSS が読み込む画像・スクリプト・スタイルシート、ワーカーや Service Worker 内のリクエスト、WebSocket、EventSource、`sendBeacon` には影響しません。ブロックまたはモックしたリクエストは、Network パネルにレスポンスボディなしで表示されます。
- **Performance monitor**: メインスレッドの負荷は、Chromium では 50 ms を超えるタスクを集計した値です。Safari と Firefox はこの情報を提供しないため、タイマーの遅れから推定します。JS ヒープとレイアウトシフトは Chromium のみの対応です。
- **Accessibility** パネルは最上位のドキュメントと open の shadow root を検査し、iframe と closed の shadow root の中は検査しません。検査はメインスレッドで実行されるため、大きなページでは一時的に操作できなくなることがあります。自動検査で見つかるのはアクセシビリティの問題の一部だけです。
- **Changes** パネルには読み込み後の編集だけが表示されるため、すべて記録するには起動時から有効にしてください。ページ自身による変更と、Cookie、IndexedDB、Cache Storage の編集は表示されません。再読み込みすると一覧は空になります。
- **CSS overview** は、CORS なしで配信されるクロスオリジンのスタイルシートを読み取れません。画像の上のテキストなど、背景を特定できない場合はコントラストを検査しません。カバレッジでは、ページに `a` があれば `a:hover` も使用済みとみなし、`@container` の条件は評価しません。サイズは解析後のルールから計算するため、ファイルのサイズとは異なります。JavaScript のカバレッジはページ内からは計測できません。
- **Prefetch** パネルが示せるのはブラウザーが公開する情報だけです。別オリジンのサイズには `Timing-Allow-Origin` が必要で、`Speculation-Rules` ヘッダーで送られたルールは見えず、Safari は `rel=prefetch` を無視します。ページ全体の遷移後に使用されたかを確認するには、遷移先でもプラグインが読み込まれている必要があるため、**Load automatically** をオンにしてください。
- **Recorder** はパスワード、ワンタイムコード、カード情報の入力値を記録せず、再生時に入力を求めます。ページを読み込み直しても続けるには、ページと一緒に読み込まれる必要があるため、**Load automatically** をオンにしてください。再生時のイベントはスクリプトが発生させるため、ファイルの選択、権限の許可、ポップアップの表示、`:hover` は再現できません。フレーム内の操作、ドラッグ、長押しは記録されません。
- **Search**: CORS で許可されていない別オリジンのファイルは検索できず、未検索のファイルとして一覧に表示されます。レスポンス本文の検索対象は、Network パネルが記録した `fetch` と `XMLHttpRequest` のみです。Shadow Root とソースマップは検索されません。 検索語に `file:名前` を加えるとその名前のファイルだけを検索し、`-file:名前` を加えると除外します。
- **WebAudio** は読み込まれた時点からコンテキストとノードを追跡するため、自動で読み込むか `data-plugins` に指定してください。それより前に作られたコンテキストは、次にノードを作成、接続するか再開したときに表示され、以前のノードと接続は表示されません。読み込まれている間は Web Audio のコンストラクターとメソッドをラップします。iOS 14.5 以降が必要です。
