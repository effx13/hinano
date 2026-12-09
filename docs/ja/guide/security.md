# セキュリティと分離 {#security-isolation}

Hinano は他人のページの中で動作するため、ページへの影響をできるだけ小さくし、想定したファイルだけを読み込むように作られています。このページでは、Hinano が手を出さないもの、実際に変更するもの、そして Content Security Policy に求めるものを説明します。

## ページに干渉しない {#it-stays-out-of-your-page}

- **shadow root。** UI 全体が、単一の `<hinano-devtools>` 要素の shadow root の中にあります。ページの CSS は、すべての要素を対象にするルールであっても UI のスタイルを変えられず、UI のスタイルがページに漏れることもありません。
- **`<body>` の外側。** デフォルトではホスト要素が `<html>` に追加されます。そのため、ナビゲーション時に body を差し替えるアプリ (Turbo、htmx、pjax) や、body に `transform` を指定しているアプリでも、DevTools が移動したり削除されたりしません。
- **イベントは外へ伝播しない。** DevTools で発生したポインター、マウス、タッチ、ホイール、キーボード、クリップボード、フォーカスの各イベントは、ホスト要素で止められます。そのため、ページが通常の方法で登録したリスナーに、パネル上のタップが届くことはありません。これが機能するのはバブリングフェーズだけです。`window` や `document` のキャプチャフェーズのリスナーは、イベントが Hinano に届く前に実行されるため、ホスト要素をターゲットとしてイベントを受け取ります。
- **公開グローバルは 1 つ。** script タグ用のビルドは `Hinano` を公開し、内部状態はいくつかの `__HINANO_*__` キーの下に保持します。早期フレームワークフックは、ブラウザ拡張機能がすでに定義していない限り、`__REACT_DEVTOOLS_GLOBAL_HOOK__` のようにフレームワークが探すグローバルも定義します。

専用の E2E スイート (`examples/isolation`) が、攻撃的なグローバル CSS、右から左へ書く (RTL) ドキュメント、プロトタイプ汚染、body の差し替えを備えた敵対的なページに Hinano を読み込み、双方が正しく動作し続けることを検証しています。

## 実際に変更するもの {#what-it-does-change}

ページの動作を記録するには、ページが呼び出す API をラップする必要があります。すべてのラッパーは元の関数を呼び出し、ラップ対象の関数と同じ `name`、`length`、`toString()` を返し、不要になれば元に戻されます。

| 対象                                                                               | タイミング                                                                    |
| ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `console` のメソッド、`fetch`、`navigator.sendBeacon`、`history.pushState`         | Hinano が実行された時点から                                                   |
| `XMLHttpRequest.prototype.open`、`send`、`setRequestHeader`                        | Hinano が実行された時点から                                                   |
| `WebSocket` と `EventSource` のコンストラクター、および `WebSocket.prototype.send` | Hinano が実行された時点から                                                   |
| `Storage.prototype.setItem`、`removeItem`、`clear`                                 | Resources パネルがストレージを監視している間                                  |
| `Element.prototype.animate`                                                        | Animations パネルがすべてのアニメーションをスロー再生または一時停止している間 |
| `navigator.geolocation` の `getCurrentPosition`、`watchPosition`、`clearWatch`     | Sensors で初めて位置情報を上書きしてから、プラグインが削除されるまで          |
| `matchMedia` と、同一オリジンのスタイルシートにある `@media` ルール                | Rendering パネルがメディア特性をエミュレートしている間                        |

つまり、Hinano は一部の組み込みプロトタイプにパッチを当てます。`Object.prototype`、`Array.prototype`、`Function.prototype` には手を加えません。

npm パッケージの場合、`destroy()` がページ API を元に戻します。script タグの場合、`Hinano.destroy()` は UI を取り除きますが、コンソールとネットワークのキャプチャはページが再読み込みされるまで動作し続けます。

これは、Hinano を全ユーザー向けの本番環境ではなく、開発ビルドやステージングビルドで使うべき理由でもあります。

## Subresource Integrity {#subresource-integrity}

`hinano.js` は意図的に小さく作られており、それ以外はすべて後から読み込まれます。読み込まれるすべてのファイル、つまり `hinano-ui.js`、各 `*.panel.js`、`plugins/` 内の各同梱プラグインは、読み込む側のファイルに埋め込まれた SHA-384 ハッシュと照合されます。CDN やプロキシが別のものを返した場合、ブラウザは実行を拒否します。

すべてのファイルが同じリリースのものでなければならないのも、このハッシュがあるためです。`hinano.js` は、URL が `@1` のような範囲を指している場合でも、自身とまったく同じバージョンの他のファイルを要求します。[script タグ](./script-tag)を参照してください。

**Settings › Load script** や `hinano.load(url)` を使って自分で URL から読み込むスクリプトには、照合するハッシュがありません。信頼できるコードだけを読み込んでください。

## Content Security Policy {#content-security-policy}

Hinano は厳格な CSP の下でも動作します。必要なものは、使う機能によって異なります。

| ディレクティブ                           | 必要になる場面                                                                                                                                                                                                                |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hinano のオリジンを許可する `script-src` | すべて。バンドラープラグインのデフォルトである `source: 'local'` ではファイルが自分のオリジンから配信されるため、`'self'` で足ります。それ以外の場合は CDN を許可するか、`'strict-dynamic'` と nonce を組み合わせてください。 |
| `script-src` の nonce                    | React、TanStack Query、TanStack Router のパネル。公式の DevTools UI を iframe 内で実行し、インラインスクリプトで起動するため、`'self'` だけでは不十分です。                                                                   |
| `script-src` の `'unsafe-eval'`          | 自分のコードの実行。Console のプロンプトとそのオートコンプリート、および Snippets が該当します。これがない場合にブロックされるのはこれらだけで、DevTools の他の部分は動作し続けます。                                         |
| `trusted-types hinano`                   | Trusted Types を強制し、ポリシー名を制限しているページ。後述します。                                                                                                                                                          |

- **nonce。** Hinano の script タグに `nonce` を指定すると、Hinano は追加するすべてのスクリプトとスタイルにそれを再利用します。npm の場合は `init` に `nonce` を渡してください。バンドラープラグインにも `nonce` オプションがあります。
- **スタイル。** Hinano のスタイルは constructable stylesheets で、ホスト要素のスタイルは CSSOM 経由で設定されます。どちらも `style-src` の制限を受けません。constructable stylesheets に対応していないブラウザ (16.4 より前の iOS Safari など) では、nonce を付けた `<style>` 要素にフォールバックします。
- **ログの内容は無害なまま。** コンソールメッセージの `%c` スタイルは、テキストの見た目だけを変える宣言に絞り込まれるため、ログから URL が取得されることはありません。Network パネルでプレビューする HTML レスポンスは、独自のポリシーを持つサンドボックス化された iframe に表示されます。スクリプトは実行されず、何も取得されません。

[ブックマークレット](./bookmarklet)は例外で、CSP が CDN からのスクリプト読み込みを許可しているページでしか実行できません。

### Trusted Types {#trusted-types}

script タグ用のビルドは、`require-trusted-types-for 'script'` を送信するページでも動作します。`hinano` という名前のポリシーを 1 つ作成し、自身が書き込むすべてのスクリプト URL、インラインスクリプト、マークアップをそのポリシーに通します。CSP で許可するポリシー名を列挙している場合は、次のように追加してください。

```http
Content-Security-Policy: require-trusted-types-for 'script'; trusted-types hinano
```

対象外のものがいくつかあります。

- **npm パッケージ。** バンドラーは `solid-js` のコピーを独自に取り込みます。`solid-js` はテンプレートを素の `innerHTML` 代入で構築するため、Trusted Types にブロックされます。そのようなページでは、script タグか[バンドラープラグイン](./bundlers)を使ってください。
- **Console のプロンプト、Snippets、「Edit as HTML」。** 入力された文字列を `eval` や `outerHTML` に渡すため、これらも Trusted Types にブロックされます。
- **埋め込みの DevTools。** React、TanStack Query、TanStack Router のパネルは、Hinano が制御していないサードパーティの UI コードを実行します。それらは Trusted Types を想定して書かれていない可能性があります。

このポリシーは何もサニタイズしません。integrity チェック済みの Hinano 自身のコードを実行できるようにするためのもので、ページ上の他のコードを安全にするものではありません。

## あなたのデータ {#your-data}

Hinano にテレメトリーはなく、どこにも何も送信しません。ログ、リクエスト、設定はページ内にとどまります。設定、コンソールの履歴、スニペット、パネルの設定は、そのオリジンの `localStorage` に `hinano:` で始まるキーで保存され、ページ自身のスクリプトからも読み取れます。Hinano が行うネットワークリクエストは、自身のファイルの取得と、リクエストの再送信のようにあなた自身が引き起こすものだけです。
