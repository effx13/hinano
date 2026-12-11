<p align="center"><img src="./docs/public/logo.svg" width="96" height="96" alt="Hinano logo"></p>

# Hinano &middot; [![npm](https://img.shields.io/npm/v/@hinano/devtools?logo=npm)](https://www.npmjs.com/package/@hinano/devtools) [![CI](https://github.com/effx13/hinano/actions/workflows/ci.yml/badge.svg)](https://github.com/effx13/hinano/actions/workflows/ci.yml) [![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE) [![bundle size](https://img.shields.io/bundlejs/size/@hinano/devtools)](https://bundlejs.com/?q=@hinano/devtools) [![jsDelivr](https://data.jsdelivr.com/v1/package/npm/@hinano/devtools/badge)](https://www.jsdelivr.com/package/npm/@hinano/devtools)

[English](./README.md) | [한국어](./README-ko_KR.md) | 日本語

Hinano は、[eruda](https://github.com/liriliri/eruda) にインスパイアされたモバイルブラウザ向けの DevTools です。ページの中で動作するため、WebView や iOS Safari のように DevTools をつなぎにくい環境でも、実行中のページで Chrome DevTools と同じ感覚でデバッグできます。

- **軽量**: アプリより先に実行されるコードは gzip 後 16 kB 未満。UI とパネルは必要なときだけ読み込み
- **最初の 1 行から記録**: フレームワークより先にフックを設置し、起動時のログ、エラー、リクエストも保持
- **CDP ベース**: エージェントと UI は Chrome DevTools Protocol 形式でやり取り。プラグインでパネルを追加可能
- **分離とセキュリティ**: shadow root の UI、クリーンアップ時に元へ戻るパッチ、全ファイルの SRI 検証、厳格な CSP と Trusted Types への対応
- **フレームワークとバンドラーに対応**: React、Vue、Svelte、Angular、Redux、TanStack などのプラグインと、Vite、webpack、Next.js を含む 8 種類のバンドラー向けインテグレーション

## クイックスタート

**script タグ。** `<head>` の先頭に置いてください。

```html
<script src="https://cdn.jsdelivr.net/npm/@hinano/devtools@2/dist/hinano.js"></script>
```

**ブックマークレット。** これをブックマークのアドレスとして保存し、デバッグしたいページでそのブックマークをタップしてください。自分が管理していないページでも使えます。iOS Safari ではアドレスバーに貼り付けても実行されず、GitHub のように CSP が厳しいサイトではブロックされます ([設定方法](https://effx13.github.io/hinano/ja/guide/bookmarklet))。

```text
javascript:(function(){if(window.Hinano){Hinano.init().then(function(h){h.show()});return}var s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/@hinano/devtools@2/dist/hinano.js';s.setAttribute('data-open','true');document.documentElement.appendChild(s)})()
```

**npm。** エントリーファイルから、開発時にだけ起動してください。

```sh
npm install -D @hinano/devtools
```

```ts
import { init } from '@hinano/devtools'

if (import.meta.env.DEV) init()
```

**バンドラープラグイン。** Vite、webpack、Rspack、Rsbuild、Rollup、Next.js、Nuxt、Astro に対応しています。開発サーバーまたはウォッチャーの実行中にだけ追加されます。

```sh
npm install -D @hinano/bundler-plugin
```

```ts
// vite.config.ts
import hinano from '@hinano/bundler-plugin/vite'

export default defineConfig({
  plugins: [hinano()],
})
```

**フレームワークコンポーネント。** React、Vue、Svelte、Solid、Preact 向けの `<HinanoDevtools />`。本番ビルドからは取り除かれます。

```tsx
import { HinanoDevtools } from '@hinano/react'

export const Root = () => (
  <>
    <App />
    <HinanoDevtools />
  </>
)
```

## ドキュメント

iOS でのブックマーク設定から独自パネルの作り方まで、その他の内容はすべて **[effx13.github.io/hinano/ja](https://effx13.github.io/hinano/ja/)** にあります。

## コントリビューション

バグ報告、パネルのアイデア、プルリクエストを歓迎します。はじめに [CONTRIBUTING.md](./CONTRIBUTING.md) をご覧ください。

## ライセンス

[MIT](./LICENSE) © hinano contributors
