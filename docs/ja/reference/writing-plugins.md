# プラグインを作る {#writing-a-plugin}

Console や Network を含め、Hinano のパネルはすべてプラグインです。あなたのプラグインも、`@hinano/plugin-kit` の同じ API を使います。

```sh
npm install -D @hinano/plugin-kit
```

## 最初のプラグイン {#a-first-plugin}

プラグインは、`id`、`name`、そしてタブを持つ場合は `render` 関数を備えたオブジェクトです。`definePlugin` でラップすると、コントラクトのバージョンが刻印されます。

```ts
import { definePlugin, evaluateValue } from '@hinano/plugin-kit'

export const buildInfoPlugin = definePlugin({
  id: 'build-info',
  name: 'Build',
  render(container, context) {
    const output = document.createElement('pre')
    container.append(output)
    evaluateValue<string>(context.session, 'window.APP_VERSION').then((version) => {
      output.textContent = `App ${version}\nhinano ${context.version}`
    })
    return () => output.remove()
  },
})
```

次に、プラグインを追加します。

```ts
import { init } from '@hinano/devtools'
import { buildInfoPlugin } from './build-info'

init({ plugins: [buildInfoPlugin] })
```

リポジトリの `plugins/hello` は完全なサンプルです。ページの詳細を表示し、`Runtime.evaluate` でページエージェントを呼び出します。npm モジュールとスタンドアロンのスクリプトの両方をビルドします。

## ライフサイクル {#lifecycle}

1. プラグインが追加されると、その `agent` ドメインがページエージェントにインストールされ、続いて `setup(context)` が一度だけ実行されます。タブが一度も開かれなくても実行されます。リスナー、コマンド、設定はここで登録してください。
2. タブが初めて表示されるときに、`render(container, context)` が一度だけ実行されます。パネルは非表示の間もマウントされたままなので、タブを切り替えても状態が保たれます。`render` を持たないプラグインにはタブがありません。
3. プラグインが削除されたとき、同じ id の別のプラグインに置き換えられたとき、または DevTools が破棄されたときは、render のクリーンアップ、setup のクリーンアップの順に実行され、その後 agent ドメインがアンインストールされます。

`setup` と `render` は、それぞれクリーンアップ関数を返すことができます。`setup` で投げられたエラーはログに出力され、プラグインはそのまま追加されます。`render` でエラーが起きた場合は、パネルがエラーメッセージに置き換えられます。

### プラグインのフィールド {#plugin-fields}

| フィールド   | 説明                                                                                                                                    |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| `id`         | 一意な id。ストレージの名前空間とタブの選択に使われます。読み込み済みの id を持つプラグインを追加すると、既存のものを置き換えます。     |
| `name`       | タブと Settings に表示されるラベル。                                                                                                    |
| `order`      | タブの位置。小さいほど前に並びます。デフォルトのパネルは 10 (Console) から 60 (Info)、Settings は 1000 を使用します。デフォルトは 100。 |
| `agent`      | ページ側のプロトコルドメイン。API へのパッチなど、ページ内で実行する必要のあるコード向けです。                                          |
| `setup`      | プラグインが追加されたときに一度だけ実行されます。                                                                                      |
| `render`     | タブが初めて開かれたときにパネルをレンダリングします。                                                                                  |
| `apiVersion` | `definePlugin` が設定します。ホストは、より新しいコントラクト向けにビルドされたプラグインを拒否します。                                 |

## プラグインコンテキスト {#the-plugin-context}

`setup` と `render` は同じ `context` を受け取ります。

| メンバー                      | 用途                                                                                                                                      |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `session`                     | ページエージェントとのプロトコルセッション。`Runtime.evaluate` などのメソッドや、独自のドメインを呼び出せます。                           |
| `events`                      | すべてのプラグインが共有するイベントバス (`emit`、`on`)。                                                                                 |
| `commands`                    | 他のプラグインから呼び出せる、名前付きのアクション。                                                                                      |
| `services`                    | プラグイン間で共有される、長寿命のオブジェクト。                                                                                          |
| `extensions`                  | コントリビューションのリスト。Settings にブロックを追加する `settings.section` など。                                                     |
| `storage`                     | プラグインごとに名前空間が分けられた `localStorage` (`get`、`set`、`remove`)。プライベートブラウジングでも安全に使えます。                |
| `plugins`                     | 実行時のプラグインの一覧取得、読み込み、削除と、自動読み込みおよび早期フックの管理。[API リファレンス](./api#plugins)を参照してください。 |
| `ui`                          | DevTools のウィンドウ: `root` (shadow root)、`nonce`、`theme()` と `onThemeChange`、`show`、`hide`、`setBadge` など。                     |
| `hook(id)`                    | `react` などの早期フレームワークフック。フレームワークの読み込み前に Hinano が設置していた場合に取得できます。                            |
| `id`、`version`、`apiVersion` | プラグインの id、Hinano のバージョン、ホストのコントラクトバージョン。                                                                    |

## スタイル {#styles}

UI は shadow root の中にあるため、ページのスタイルはパネルに届かず、パネルのスタイルが外へ漏れることもありません。CSS は `injectStyle` で `context.ui.root` に挿入し、厳格な CSP の下でも動作するよう nonce を渡してください。

```ts
import { definePlugin, h, injectStyle } from '@hinano/plugin-kit'

export const clockPlugin = definePlugin({
  id: 'clock',
  name: 'Clock',
  render(container, context) {
    const removeStyle = injectStyle(context.ui.root, '.clock { padding: 8px }', context.ui.nonce)
    const label = h('div', { className: 'clock' })
    container.append(label)
    const timer = setInterval(() => (label.textContent = new Date().toLocaleTimeString()), 1000)
    return () => {
      clearInterval(timer)
      removeStyle()
    }
  },
})
```

現在のテーマに合わせるには、`--hinano-*` の CSS 変数 (`--hinano-muted` や `--hinano-font-mono` など) を使ってください。

## ページとやり取りする {#talking-to-the-page}

- `evaluateValue(session, expression)` は、ページ内で式を評価し、結果を JSON として返します。
- `callInPage(session, fn, ...args)` は、外部に依存しない自己完結した関数を、JSON の引数を付けてページ内で実行します。
- `context.session.send(method, params)` は、任意のプロトコルメソッドを直接呼び出します。

`evaluateValue` と `callInPage` はソーステキストを送信し、ページエージェントがそれを `eval` で実行します。そのため、CSP に `'unsafe-eval'` がないページではブロックされます。`agent` ドメインにはこの制限がありません。ページ内で実行される通常のコードだからです。厳格な CSP の下でも動作しなければならないものや、呼び出しを記録するための API へのパッチのように最初から実行する必要があるものには、agent ドメインを定義してください。例は `packages/agent` と組み込みプラグインを参照してください。

パネルが要素などのページオブジェクトを保持していて、そのプロトコル上の `objectId` が必要な場合は、`@hinano/plugin-kit/agent` の `createObjectAccess()` を使い、その `domain` をプラグインの `agent` に列挙してください。コードを評価することなく、エージェントのオブジェクトストアに直接アクセスします。

## 設定 {#settings}

Settings パネルにセクションを追加し、プラグインのストレージに保存されるシンプルなフィールドを置くことができます。

```ts
setup(context) {
  return context.extensions.contribute('settings.section', {
    id: context.id,
    title: 'My plugin',
    fields: [{ key: 'verbose', label: 'Verbose logging', type: 'boolean' }],
  })
}
```

値は `context.storage.get('verbose', false)` で読み取ります。独自の UI が必要な場合は、`fields` の代わりに、または `fields` と併せて `render(container)` を渡してください。

## 重いパネルを遅延読み込みする {#loading-heavy-panels-lazily}

プラグインオブジェクトは小さく保ち、パネルのコードは `lazy` と `mountLazy` を使って、タブが初めて開かれたときに読み込んでください。`mountLazy` は「Loading…」を表示し、失敗した場合は再試行ボタンを表示します。

```ts
import { definePlugin, lazy, mountLazy } from '@hinano/plugin-kit'

const loadPanel = lazy(() => import('./panel'))

export const myTool = definePlugin({
  id: 'my-tool',
  name: 'My tool',
  render: (container, context) =>
    mountLazy(container, loadPanel, (panel) => panel.mount(container, context)),
})
```

## プラグインをスクリプトとして配布する {#shipping-a-plugin-as-a-script}

プラグインをアプリと一緒にバンドルする必要はありません。クラシックスクリプトから `registerPlugin` で登録できます。Hinano がすでに実行中であればプラグインはすぐに追加され、そうでなければ Hinano が起動するまで待機します。

```html
<script src="https://cdn.jsdelivr.net/npm/@hinano/devtools@2/dist/hinano.js"></script>
<script>
  Hinano.registerPlugin(
    Hinano.definePlugin({
      id: 'build-info',
      name: 'Build',
      render(container) {
        container.textContent = 'Commit abc123'
      },
    }),
  )
</script>
```

コードや **Settings › Load script** から、URL を指定してプラグインを読み込むこともできます。クラシックスクリプトの場合は `registerPlugin` を呼び出し、ES モジュールの場合はプラグインを `default` または `plugin` としてエクスポートしてください。

```ts
hinano.load('https://example.com/my-plugin.js')
hinano.load('https://example.com/my-plugin.mjs', { type: 'module' })
```

## 厳格な CSP と Trusted Types {#strict-csp-and-trusted-types}

Hinano は、厳格な Content Security Policy を持つページに読み込まれることがよくあります。いくつかのルールに従えば、プラグインもそこで動作します。

- **nonce を渡す。** `injectStyle`、`createFrame`、そして自分で作成する `<script>` には `context.ui.nonce` を渡してください。
- **`style` 属性を使わない。** `h('div', { style })` は、文字列のスタイルもオブジェクトのスタイルも CSSOM 経由で適用するため、CSP にブロックされません。`setAttribute('style', …)` や、HTML 文字列内のインラインスタイルは避けてください。
- **shadow root の中でコピーする。** `copyText(text, context.ui.root)` は、フォールバック用の textarea をページの外に保ちます。コピーに成功すると `true` で解決されます。
- **Trusted Types が保護する対象はラップする。** `require-trusted-types-for 'script'` を送信するページでは、`script.src`、スクリプトのテキスト、`innerHTML`、`iframe.srcdoc` に素の文字列を代入すると例外が投げられます。`trustedScriptUrl`、`trustedScript`、`trustedHtml` は、値を Hinano の `hinano` ポリシーに通します。Trusted Types が存在しない環境では、値をそのまま返します。サニタイズは一切行わないため、信頼できる値だけを渡してください。

```ts
import { trustedHtml, trustedScriptUrl } from '@hinano/plugin-kit'

const script = document.createElement('script')
script.src = trustedScriptUrl('https://cdn.example.com/widget.js')
if (context.ui.nonce) script.nonce = context.ui.nonce

const preview = document.createElement('iframe')
preview.srcdoc = trustedHtml('<!doctype html><p>Preview</p>')
```

`createFrame` は、同一オリジンの `about:blank` の iframe を作成します。サードパーティ製 UI のスタイル、ポータル、イベントデリゲーションを、ページと Hinano の両方から切り離します。ただし、サンドボックスではありません。フレーム内のスクリプトはページにアクセスでき、ページの CSP がそれらにも適用されます。`{ text }` として渡すインラインスクリプトには nonce が必要です。

Hinano 自体が CSP に求めるものについては、[セキュリティと分離](../guide/security#content-security-policy)を参照してください。

## ヘルパー {#helpers}

`@hinano/plugin-kit` は、組み込みパネルが使用している小さなユーティリティもエクスポートしています。すべてツリーシェイキングに対応しています。

- DOM: `h`、`injectStyle`、`observeSize`
- タイミング: `debounce`、`throttle`、`frameThrottle`、`sleep`
- グローバル: `waitForGlobal`、`onGlobalAssigned`、`patchMethod`
- データ: `formatBytes`、`formatDuration`、`safeStringify`、`toPlain`、`createRingBuffer`
- ブラウザ: `copyText`、`downloadText`、`createStorage`、`isMobile`、`isSafeUrl`
- 状態: `createEmitter`、`createState`、`createDisposables`
- フレーム: `createFrame` と `frameGlobals`。サードパーティ製の UI (公式の DevTools バンドルなど) を専用の iframe 内で実行するためのものです
- Trusted Types: `trustedScriptUrl`、`trustedHtml`、`trustedScript`

各エクスポートには詳細な JSDoc が付いているため、エディター上で使い方と例をその場で確認できます。

## プラグインを Hinano に追加する {#adding-your-plugin-to-hinano}

他の人にも役立ちそうなプラグインであれば、`plugins/` に追加するプルリクエストを送ってください。要件は[コントリビューション](../guide/contributing#in-tree-plugins)を参照してください。
