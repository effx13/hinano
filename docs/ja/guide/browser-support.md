# ブラウザサポート {#browser-support}

Hinano は、実際にデバッグが行われるブラウザ、つまり現行のスマートフォンと、QA で今でも見かける古めの端末を対象に作られています。読み込まれるすべてのファイルは Chrome 80、Safari 13、Firefox 78 向けに ES2019 へコンパイルされており、ポリフィルは追加しません。ポリフィルを入れると、デバッグ対象のページそのものを変えてしまうためです。

## 最小バージョン {#minimum-versions}

| ブラウザ                                                         | 最小        | 完全なレイアウト |
| ---------------------------------------------------------------- | ----------- | ---------------- |
| Chrome、Edge、Android WebView、Chromium ベースのアプリ内ブラウザ | 80          | 84               |
| Safari、iOS Safari、`WKWebView`、iOS 上のすべてのブラウザ        | 13 (iOS 13) | 14.1 (iOS 14.5)  |
| Firefox、Firefox for Android                                     | 78          | 78               |
| Samsung Internet                                                 | 13.0        | 14.0             |

iOS では、すべてのブラウザとアプリ内ブラウザがシステムの WebKit を使用するため、基準になるのはアプリのバージョンではなく iOS のバージョンです。Samsung Internet などの Chromium 系ブラウザは、ベースになっている Chromium のバージョンと同じ挙動になります。Internet Explorer と、旧 EdgeHTML 版の Edge はサポートしていません。

これらの数字は次の要因で決まっています。

- **構文。** ファイルは ES2019 の構文と `import()` を使用しています。これだけで Chrome 66、Safari 11.1、Firefox 67 が必要です。
- **Safari 13** は、ランチャーとすべてのドラッグハンドルが使用する Pointer Events と、`String.prototype.matchAll` を備えた最初の Safari です。
- **Chrome 80 と Firefox 78** はビルドのターゲットバージョンです。それより古いバージョンではテストしていません。
- **完全なレイアウト。** 最小バージョンから 2 列目のバージョンまでの間は flexbox の `gap` がないため、ツールバーやリストがやや窮屈に見えます。機能はすべて動作します。

より新しいブラウザでは、いくつかの細部がさらに改善されます。できること自体は変わりません。

| 詳細                                                                     | Chrome | Safari | Firefox |
| ------------------------------------------------------------------------ | ------ | ------ | ------- |
| `<style>` 要素を使わないスタイルの追加 (後述)                            | 80     | 16.4   | 101     |
| Elements と Network での色付きの選択表示 (`color-mix()`)                 | 111    | 16.2   | 113     |
| 自身の幅に合わせて変化する Info パネル (コンテナクエリ)                  | 105    | 16     | 110     |
| パネルをスクロールしてもページがスクロールしない (`overscroll-behavior`) | 80     | 16     | 78      |

constructable stylesheets が使えない環境では、Hinano は代わりに shadow root の中へ `<style>` 要素を追加します。Content Security Policy で `style-src` を制限しているページでは、この要素に [nonce](./security#content-security-policy) が必要です。

一部のオプションパネルは、もう少し新しいバージョンを必要とします。

| パネル                                 | Chrome | Safari | Firefox |
| -------------------------------------- | ------ | ------ | ------- |
| React、TanStack Query、TanStack Router | 86     | 14     | 78      |
| Animations                             | 84     | 14     | 78      |

React と TanStack のパネルは各プロジェクト公式の DevTools UI を実行するため、ブラウザサポートもそれぞれのプロジェクトに従います。Animations は、ブラウザに `document.getAnimations()` がない場合、その旨をパネル内に表示します。

## 最小バージョン未満の場合 {#below-the-minimum}

Hinano は、自身が動作できないブラウザでもページを壊しません。何が起きるかは、ブラウザの古さによって変わります。

- **ES2019 をパースできない** (Chrome 66 未満、Safari 11.1 未満、Firefox 58 未満): `hinano.js` はコンソールに構文エラーを 1 つ出して失敗し、何も実行されません。
- **`globalThis` がない** (Chrome 71 未満、Safari 12.1 未満、Firefox 65 未満): `hinano.js` は最初の文で `ReferenceError` を出して停止します。`console` や `fetch` などをラップする前の段階です。
- **それより新しいが最小バージョン未満:** `hinano.js` は実行されて記録も行いますが、UI はサポートされません。ブラウザによっては UI が読み込まれず `[hinano]` エラーがログに出るか、ランチャーが表示されてもタップに反応しません (iOS 12)。

いずれの場合も、ページ自体は動き続けます。最初の 2 つのケースでは、Hinano の痕跡は何も残りません。グローバルも、スタイルも、ラップされた API もありません。

レガシービルドはありません。古い構文へコンパイルすること自体のコストは小さいのですが、それで対応できるようになるブラウザには、UI が依存する Pointer Events などの API もありません。それらをパッチで補うには、ページのグローバルを変更することになります。これはまさに、Hinano が「しない」と約束していることです。最小バージョン未満の端末では、リモートデバッグを使ってください。

## プラットフォーム別の機能 {#features-by-platform}

ここに挙げていないものは、サポート対象のすべてのブラウザで同じように動作します。Console、Elements、Sources、Settings と、`fetch`、`XMLHttpRequest`、`sendBeacon`、WebSocket、EventSource、およびブラウザ自身が読み込むリソースに対する Network のキャプチャが該当します。

数字は、その機能に対応した最初のバージョンです。「Chromium」は Chrome、Edge、Android WebView、Samsung Internet を指し、「Safari」には iOS Safari と `WKWebView` を含みます。

| 機能                                                       | Chromium | Safari   | Firefox |
| ---------------------------------------------------------- | -------- | -------- | ------- |
| **Resources**                                              |          |          |         |
| ローカルストレージ、セッションストレージ、Cookie           | 対応     | 対応     | 対応    |
| IndexedDB のデータベース一覧                               | 対応     | 14       | 126     |
| Cache Storage、Service Worker                              | HTTPS    | HTTPS    | HTTPS   |
| ストレージの使用量とクォータ                               | 対応     | 17       | 対応    |
| **Performance**                                            |          |          |         |
| TTFB                                                       | 対応     | 15       | 対応    |
| FCP                                                        | 対応     | 14.1     | 84      |
| LCP                                                        | 対応     | 26.2     | 122     |
| INP                                                        | 96       | 26.2     | 144     |
| CLS                                                        | 対応     | 非対応   | 非対応  |
| ロングタスク                                               | 対応     | 非対応   | 非対応  |
| JS ヒープサイズ                                            | 対応     | 非対応   | 非対応  |
| **Issues**                                                 |          |          |         |
| CSP 違反、読み込み失敗、混在コンテンツ                     | 対応     | 対応     | 対応    |
| 非推奨機能と介入 (intervention)                            | 対応     | 非対応   | 非対応  |
| **Info**                                                   |          |          |         |
| メモリ、デバイスメモリ、接続の種類                         | 対応     | 非対応   | 非対応  |
| **Sensors**                                                |          |          |         |
| 位置情報と向きの上書き                                     | 対応     | 対応     | 対応    |
| 実際の向きの読み取り                                       | 対応     | タップ後 | 対応    |
| **Rendering**                                              |          |          |         |
| タッチの表示、アウトライン、メディア特性のエミュレーション | 対応     | 対応     | 対応    |
| レイアウトシフト領域                                       | 対応     | 非対応   | 非対応  |

補足:

- Cookie は `document.cookie` 経由で読み取るため、`HttpOnly` の Cookie はどのブラウザでも一覧に表示されません。
- Cache Storage と Service Worker は、HTTPS のページと `localhost` でのみ利用できます。一部の WebView では Service Worker が無効になっています。
- iOS は、ページが権限を要求した後にしか実際の向きやモーションのイベントを配信しません。権限の要求にはタップと HTTPS が必要です。Sensors パネルにはそのためのボタンがあります。上書きは権限がなくても動作します。
- ブラウザが報告しない指標は、ゼロとして表示するのではなく、非表示にするか非対応と表示します。

## モジュール形式 {#module-formats}

| パッケージ                                                                    | 提供形式                                                                     |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `@hinano/devtools`                                                            | バンドラー向けの ES モジュールと、script タグ用のファイル (`dist/hinano.js`) |
| `@hinano/plugin-*`                                                            | ES モジュール。オプションパネルは script タグ用のファイルも同梱              |
| `@hinano/react`、`vue`、`svelte`、`solid`、`preact`                           | ES モジュール                                                                |
| `@hinano/plugin-kit`、`core`、`agent`、`protocol`、`hooks`、`ui`、`inspector` | ES モジュール                                                                |
| `@hinano/bundler-plugin`                                                      | ES モジュールと CommonJS (Node 18 以降)                                      |

ブラウザ向けのパッケージは ES モジュールのみです。バンドラーを通して `import` で読み込んでください。CommonJS のツールからは、ES モジュールを同期的に読み込める Node 20.19+ および 22.12+ で `require()` できます。これらはブラウザで動作するものなので、サーバーレンダリングするアプリでは、クライアントでのみ実行されるコードから `@hinano/devtools` をインポートするか、[フレームワークコンポーネント](./frameworks)または[バンドラープラグイン](./bundlers)を使ってください。

`@hinano/bundler-plugin` は Node 上で動作し、どちらの形式の設定ファイルからも使えます。`vite.config.ts` や `next.config.mjs` では `import`、`webpack.config.js` や `next.config.js` では `require()` を使います。

script タグ用のファイルはモジュールではなくクラシックスクリプトです。`type="module"` は不要で、定義するグローバルは `Hinano` の 1 つだけです。
