# フレームワークコンポーネント {#framework-components}

コンポーネントツリーから Hinano を追加したい場合は、対応する各フレームワーク向けに、そのまま置くだけで使える `<HinanoDevtools />` コンポーネントがあります。ツリーには何もレンダリングせず、DevTools は独自の要素をページに取り付けます。

どのコンポーネントにも共通する特徴が 2 つあります。

- **本番環境では消えます。** 開発時以外 (`process.env.NODE_ENV !== 'development'`、Svelte の場合は `esm-env` の `DEV` フラグ) ではコンポーネントは空になり、バンドラーが Hinano のモジュールをすべて取り除きます。ステージングビルドなどで意図的に Hinano を含めたい場合は、代わりに `<package>/production` からインポートしてください。
- **遅延読み込み。** DevTools のコードは動的な `import()` で読み込まれるため、初回レンダリングがそれを待つことはありません。

## Props {#props}

すべてのコンポーネントが同じ props を受け取ります。`agent` を除くすべての [`init` オプション](../reference/api#options)です。props は最初のインスタンスがマウントされるときに一度だけ読み取られ、その後の変更は無視されます。

| Prop                         | 説明                                                                                                        |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `defaultOpen`                | ランチャーボタンだけを表示するのではなく、すぐにウィンドウを開きます。                                      |
| `theme`                      | デフォルトのテーマ。`'light'`、`'dark'`、`'system'` のいずれかです。Settings で選んだテーマが優先されます。 |
| `plugins`                    | 追加のプラグイン。`@hinano/devtools/<id>` のインテグレーションや自作のプラグインなど。                      |
| `nonce`                      | Hinano が追加するスクリプトとスタイルの CSP nonce。                                                         |
| `container`                  | DevTools のホスト要素を追加する先の要素。デフォルトは `<html>`。                                            |
| `hooks`                      | `false` にすると、早期フレームワークフックの設置をスキップします。                                          |
| `defaults`                   | `false` にすると、デフォルトのパネルなしで、`plugins` だけで起動します。                                    |
| `manifests`、`pluginBaseUrl` | 後から id で読み込める同梱プラグインと、そのファイルの配信元。必要になることはほとんどありません。          |

`@hinano/react` には独自の prop として `react` があります (後述)。Vue のテンプレートでは props をケバブケースで書き、文字列以外の値はバインドしてください。例: `:default-open="true"`。

## React {#react}

```sh
npm install -D @hinano/react
```

```tsx
// main.tsx
import '@hinano/react/hook'
import { createRoot } from 'react-dom/client'
import { HinanoDevtools } from '@hinano/react'

createRoot(document.getElementById('root')!).render(
  <>
    <App />
    <HinanoDevtools />
  </>,
)
```

React タブ (コンポーネントツリー、props、hooks、プロファイラー) はデフォルトで含まれます。外したい場合は `react={false}` を渡してください。このタブは `react-dom` の読み込みより前に React DevTools フックが存在している必要があり、1 行目の `@hinano/react/hook` のインポートがそれを行っています。[バンドラープラグイン](./bundlers)を使っている場合は省略できます。パッケージには `'use client'` が付いているため、Next.js のレイアウトでも動作します。

## Vue {#vue}

```sh
npm install -D @hinano/vue
```

```vue
<!-- App.vue -->
<script setup lang="ts">
import { HinanoDevtools } from '@hinano/vue'
</script>

<template>
  <RouterView />
  <HinanoDevtools theme="dark" />
</template>
```

または、アプリのプラグインとしてインストールします。

```ts
import { createApp } from 'vue'
import { HinanoPlugin } from '@hinano/vue'

createApp(App).use(HinanoPlugin, { defaultOpen: true }).mount('#app')
```

## Svelte {#svelte}

Svelte 4 と 5 で動作し、SvelteKit にも対応しています。

```sh
npm install -D @hinano/svelte
```

```svelte
<!-- src/routes/+layout.svelte -->
<script>
  import { HinanoDevtools } from '@hinano/svelte'
</script>

<slot />
<HinanoDevtools theme="dark" />
```

## Solid {#solid}

```sh
npm install -D @hinano/solid
```

```tsx
import { render } from 'solid-js/web'
import { HinanoDevtools } from '@hinano/solid'

render(
  () => (
    <>
      <App />
      <HinanoDevtools defaultOpen />
    </>
  ),
  document.getElementById('root')!,
)
```

Hinano を script タグやバンドラープラグインで読み込む場合は、`render` の前に `@hinano/solid` の `attachSolid()` を呼び出して、Solid の開発ビルドを Solid パネルに接続してください。

## Preact {#preact}

```sh
npm install -D @hinano/preact
```

```tsx
import { render } from 'preact'
import { HinanoDevtools } from '@hinano/preact'

render(
  <>
    <App />
    <HinanoDevtools defaultOpen />
  </>,
  document.getElementById('root')!,
)
```

## フレームワーク用パネル {#framework-panels}

React を除き、コンポーネントがフレームワーク用パネルを自動で追加することはありません。`plugins` を通して渡してください。たとえば、`@hinano/devtools/vue` の `vuePlugin` を使って `plugins={[vuePlugin]}` とします。フレームワーク用パネルは、フレームワークの読み込み前に Hinano のフックが設置されているときに最も多くの情報を取得できます。ツリーが空に見える場合は、先に実行される[バンドラープラグイン](./bundlers)か [script タグ](./script-tag)を追加してください。[オプションプラグイン](./plugins)も参照してください。

## Strict Mode とホットリロード {#strict-mode-and-hot-reload}

コンポーネントは参照カウントで管理されています。Hinano は最初のコンポーネントがマウントされたときに起動し、最後のコンポーネントがアンマウントされてから 1 タスク後に停止します。そのため、React Strict Mode の二重マウントや Hot Module Replacement が起きても、同じインスタンスとそのログが維持されます。
