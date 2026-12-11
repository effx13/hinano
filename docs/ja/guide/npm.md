# npm パッケージ {#npm-package}

自分のコードから Hinano を起動したい場合は、`@hinano/devtools` をインストールしてください。

::: code-group

```sh [npm]
npm install -D @hinano/devtools
```

```sh [pnpm]
pnpm add -D @hinano/devtools
```

```sh [yarn]
yarn add -D @hinano/devtools
```

```sh [bun]
bun add -d @hinano/devtools
```

:::

## 開発時に起動する {#start-it-in-development}

Hinano を起動する小さなモジュールを作り、エントリーファイルの**先頭**でインポートしてください。ES モジュールはインポートされた順に実行されるため、アプリの残りの部分が読み込まれる前に Hinano が記録を始めます。

```ts
// src/devtools.ts
import { init } from '@hinano/devtools'

if (import.meta.env.DEV) init()
```

```ts
// src/main.ts
import './devtools'
import { createApp } from './app'

createApp()
```

`@hinano/devtools` 自体には副作用がないため、`import.meta.env.DEV` が `false` のとき、バンドラーはパッケージ全体を本番ビルドから取り除きます。Vite を使っていない場合は、`process.env.NODE_ENV !== 'production'` や独自のフラグを使ってください。

## 必要なときだけ読み込む {#load-it-only-when-asked}

`?debug` で有効にするなど、実際のユーザーが使うビルドにも Hinano を含めたい場合は、動的インポートで読み込んでください。Hinano は独立したチャンクになり、条件が真のときにだけダウンロードされます。

```ts
if (new URLSearchParams(location.search).has('debug')) {
  import('@hinano/devtools').then(({ init }) => init({ defaultOpen: true }))
}
```

代償はタイミングです。チャンクが届く前に起きたことは記録されず、フレームワーク用パネルのフックはもっと早く設置しておく必要があるかもしれません (後述)。

## プラグインを追加する {#adding-plugins}

フレームワークやライブラリ向けのインテグレーションは、`@hinano/devtools` のサブパスとして提供されます。必要なものをインポートして `init` に渡してください。それ以外はバンドルに含まれません。

```ts
import { init } from '@hinano/devtools'
import { reactPlugin } from '@hinano/devtools/react'
import { tanstackQueryPlugin } from '@hinano/devtools/tanstack-query'
import { queryClient } from './query'

init({
  plugins: [reactPlugin, tanstackQueryPlugin({ client: queryClient })],
})
```

script タグ用のビルドとは異なり、npm ビルドでは同梱インテグレーションが Settings に一覧表示されません。インポートしない限り、そのコードはアプリに含まれないためです。すべてのインポートパスは[オプションプラグイン](./plugins)を参照してください。

## 早期フック {#early-hooks}

React、Vue、Preact、Solid、Svelte、Redux、three.js などのフレームワーク用パネルは、起動時に作られるルートを認識できるよう、フレームワークが読み込まれる前に小さなフックを設置しておく必要があります。`init()` はこれを自動で設置します。`init()` を呼び出すのがフレームワークの読み込みより後になる場合は、代わりに `installEarlyHooks()` を最初に呼び出してください。

```ts
import { installEarlyHooks } from '@hinano/devtools'

installEarlyHooks()
```

**Settings › Early hooks** でオフにしたフックはスキップされ、すでに設置済みのフックに対しては何もしません。

## パネルを選ぶ {#choosing-panels}

`init` は、`defaults: false` を渡さない限り、デフォルトのパネル (Console、Elements、Network、Resources、Sources、Performance、Issues、Info、Settings) を常に含めます。絞り込みや並べ替えには `defaultPlugins()` を使ってください。

```ts
import { defaultPlugins, init } from '@hinano/devtools'

init({
  defaults: false,
  plugins: defaultPlugins().filter((plugin) => plugin.id !== 'sources'),
})
```

## インスタンスを操作する {#controlling-the-instance}

`init` は実行中の[インスタンス](../reference/api#hinanoinstance)を返します。他の場所からは `get()` で取得でき、`destroy()` を呼び出すと Hinano を取り除いて、パッチを当てたページ API を元に戻します。

```ts
import { destroy, get } from '@hinano/devtools'

get()?.show('network')
destroy()
```

Hinano の実行中に `init` をもう一度呼び出すと、同じインスタンスが返され、新しいオプションは無視されます。最初からやり直すには、先に `destroy()` を呼び出してください。オプションとメソッドの全一覧は [API リファレンス](../reference/api)にあります。
