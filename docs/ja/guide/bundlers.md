# バンドラープラグイン {#bundler-plugin}

`@hinano/bundler-plugin` は、アプリのコードに触れることなく、ビルド設定から Hinano をアプリに追加します。`<head>` のいちばん先頭にクラシックな `<script>` を 1 つ挿入するため、Hinano はあなたのコードより先に実行されます。デフォルトでは、開発サーバーまたはウォッチャーの実行中にだけ挿入されます。

::: code-group

```sh [npm]
npm install -D @hinano/bundler-plugin
```

```sh [pnpm]
pnpm add -D @hinano/bundler-plugin
```

```sh [yarn]
yarn add -D @hinano/bundler-plugin
```

```sh [bun]
bun add -d @hinano/bundler-plugin
```

:::

## セットアップ {#setup}

::: code-group

```ts [Vite]
// vite.config.ts
import hinano from '@hinano/bundler-plugin/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [hinano({ plugins: ['react'] })],
})
```

```js [webpack]
// webpack.config.js
import { HinanoWebpackPlugin } from '@hinano/bundler-plugin/webpack'
import HtmlWebpackPlugin from 'html-webpack-plugin'

export default {
  plugins: [new HtmlWebpackPlugin(), new HinanoWebpackPlugin()],
}
```

```js [Rspack]
// rspack.config.js
import { HinanoRspackPlugin } from '@hinano/bundler-plugin/rspack'
import { rspack } from '@rspack/core'

export default {
  plugins: [new rspack.HtmlRspackPlugin(), new HinanoRspackPlugin()],
}
```

```ts [Rsbuild]
// rsbuild.config.ts
import { pluginHinano } from '@hinano/bundler-plugin/rsbuild'
import { defineConfig } from '@rsbuild/core'

export default defineConfig({
  plugins: [pluginHinano()],
})
```

```js [Rollup]
// rollup.config.mjs
import html from '@rollup/plugin-html'
import hinano from '@hinano/bundler-plugin/rollup'

export default {
  input: 'src/main.js',
  output: { dir: 'dist' },
  plugins: [html(), hinano({ enabled: process.env.NODE_ENV !== 'production' })],
}
```

:::

Vite プラグインは、SvelteKit、React Router、Remix、Qwik、SolidStart など、Vite の開発サーバー上で HTML をレンダリングするフレームワークにも対応しています。webpack と Rspack では、HTML を生成するために `html-webpack-plugin` または `HtmlRspackPlugin` が必要です。

### Next.js {#next-js}

設定を `withHinano` でラップし、`<head>` の先頭で `<HinanoScript />` をレンダリングしてください。App Router と Pages Router のどちらでも、Turbopack と webpack のどちらでも動作します。

```js
// next.config.js
import { withHinano } from '@hinano/bundler-plugin/next'

export default withHinano({ reactStrictMode: true }, { plugins: ['react'] })
```

```tsx
// app/layout.tsx
import { HinanoScript } from '@hinano/bundler-plugin/next/script'

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HinanoScript />
      </head>
      <body>{children}</body>
    </html>
  )
}
```

Pages Router では、`pages/_document.tsx` の `<Head>` の中に `<HinanoScript />` を置いてください。Hinano が有効な間、ファイルは `public/__hinano/` にコピーされます (専用の `.gitignore` 付き)。無効な場合、`<HinanoScript />` は何もレンダリングせず、コピーも削除されます。

### Nuxt {#nuxt}

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  modules: ['@hinano/bundler-plugin/nuxt'],
  hinano: { plugins: ['vue'] },
})
```

### Astro {#astro}

```js
// astro.config.mjs
import hinano from '@hinano/bundler-plugin/astro'
import { defineConfig } from 'astro/config'

export default defineConfig({
  integrations: [hinano()],
})
```

ミドルウェアがすべての HTML レスポンスにスクリプトを追加するため、アイランドがどのフレームワークを使っていても、ハイドレーションが始まる前に Hinano が読み込まれます。

### その他 {#anything-else}

独自の SSR サーバーや手書きのテンプレートでは、`hinanoScriptTag()` がタグを文字列として返します。これを `<head>` の先頭に置き、いつレンダリングするかは自分で決めてください。

```ts
// src/hooks.server.ts (SvelteKit)
import { dev } from '$app/environment'
import { hinanoScriptTag } from '@hinano/bundler-plugin'

const tag = hinanoScriptTag({ source: 'cdn' })

export const handle = ({ event, resolve }) =>
  resolve(event, {
    transformPageChunk: ({ html }) => (dev ? html.replace('<head>', `<head>${tag}`) : html),
  })
```

`source: 'local'` の場合は、`@hinano/devtools/dist` のファイルも、指定したパスで配信してください。

## オプション {#options}

すべてのインテグレーションが同じオプションを受け取ります。

| オプション | デフォルト    | 説明                                                                                                                                                                                                                                                                                                  |
| ---------- | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `enabled`  | `'dev'`       | `'dev'` は開発サーバーまたはウォッチャーの実行中にだけ Hinano を追加し、単発のビルドには手を加えません。`true` と `false` は強制的にオン・オフします。関数を渡すと `{ bundler, command, mode }` を受け取り、ビルドごとに判断できます。[dev と見なされる条件](#what-counts-as-dev)を参照してください。 |
| `source`   | `'local'`     | `'local'` は、インストール済みの `@hinano/devtools` のファイルを自分のオリジンから配信します (オフラインでも、`script-src 'self'` の下でも動作します)。`'cdn'` は同じバージョンを jsDelivr から読み込みます。それ以外の文字列は、スクリプトの URL として使われます。                                  |
| `path`     | `'__hinano/'` | ローカルファイルの公開パス。アプリのベース URL からの相対パスです。ルートと衝突する場合にのみ変更してください。                                                                                                                                                                                       |
| `plugins`  | `[]`          | Hinano の起動と同時に読み込む同梱インテグレーション。`['react', 'tanstack-query']` のように id で指定します。                                                                                                                                                                                         |
| `open`     | `false`       | ランチャーを表示するだけでなく、ページの読み込み時にパネルを開きます。                                                                                                                                                                                                                                |
| `theme`    | `'system'`    | デフォルトのテーマ。`'light'`、`'dark'`、`'system'` のいずれかです。誰かが Settings でテーマを選ぶまで使われます。選んだテーマはオリジンごとに保存され、常にそちらが優先されます。                                                                                                                    |
| `hooks`    | `true`        | アプリの起動前に早期フレームワークフックを設置します。アプリが独自の DevTools フックを持っていて競合する場合にのみオフにしてください。個別のフックは **Settings › Early hooks** でオフにできます。                                                                                                    |
| `nonce`    | —             | 挿入される script タグの CSP nonce。Hinano は、以降に追加するすべてのものにこれを再利用します。                                                                                                                                                                                                       |

Next.js のラッパーは、ローカルファイルのコピー先ディレクトリを指定する `publicDir` (デフォルトは `public`) も受け取ります。

### dev と見なされる条件 {#what-counts-as-dev}

`enabled: 'dev'` は、ツールが `command: 'serve'` を報告したときに Hinano を有効にします。この値は `enabled` に渡した関数も受け取ります。

| ツール                   | `serve`                                                                                     | `build`              |
| ------------------------ | ------------------------------------------------------------------------------------------- | -------------------- |
| Vite                     | `vite` (開発サーバー)                                                                       | `vite build`         |
| webpack、Rspack、Rsbuild | ウォッチモード: `webpack serve`、`rspack serve`、`rsbuild dev`、dev ミドルウェア、`--watch` | あらゆる単発のビルド |
| Rollup                   | ウォッチモード (`rollup -w`)                                                                | `rollup -c`          |
| Next.js                  | `next dev`                                                                                  | `next build`         |
| Nuxt                     | `nuxt dev`                                                                                  | `nuxt build`         |
| Astro                    | `astro dev`                                                                                 | `astro build`        |

webpack や Rspack の単発ビルドは、`mode: 'development'` であっても変更されません。そうしたビルドに Hinano を含めるには、`enabled: true`、`({ mode }) => mode !== 'production'` のような関数、または `HINANO=true` を使ってください。

## `HINANO` 環境変数 {#the-hinano-environment-variable}

`HINANO=true` (または `1`) と `HINANO=false` (または `0`) は、どのインテグレーションでも `enabled` を上書きします。共有の設定を編集せずに開発者が個別にオン・オフしたり、特定のステージングビルドでだけ Hinano を有効にしたりできます。

```sh
HINANO=true pnpm build
```

この変数はビルドプロセスの `process.env` から読み取られるため、`.env` ファイルが効くかどうかはツールによって異なります。

- **Next.js と Nuxt** は、設定の実行前に `.env` ファイルを `process.env` へ読み込みます。そのため、`.env.local` (Next.js) や `.env` (Nuxt) に `HINANO=true` のような行を書くだけで十分です。
- **Vite、Astro、webpack、Rspack、Rsbuild、Rollup** は読み込みません。Vite と Astro は `.env` ファイルを `import.meta.env` としてアプリのコードに公開するだけで、それ以外のツールは `.env` ファイルを一切読みません。シェルや npm スクリプトで変数を設定するか、`node --env-file=.env.local` などを使って自分でファイルを読み込んでください。
