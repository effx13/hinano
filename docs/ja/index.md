---
layout: home
title: Hinano
titleTemplate: ':title — モバイルウェブのためのインページ DevTools'

hero:
  name: Hinano
  text: モバイルウェブのためのインページ DevTools
  tagline: eruda にインスパイアされたツールです。WebView や iOS Safari でも、実行中のページで Chrome DevTools と同じ感覚でデバッグできます。
  image:
    src: /logo.svg
    alt: Hinano
  actions:
    - theme: brand
      text: はじめる
      link: /ja/guide/installation
    - theme: alt
      text: なぜ Hinano なのか
      link: /ja/guide/intro
    - theme: alt
      text: プレイグラウンド
      link: /ja/playground
    - theme: alt
      text: GitHub
      link: https://github.com/effx13/hinano

features:
  - title: 軽量
    details: アプリより先に実行されるコードは gzip 後 16 kB 未満です。UI と各パネルは別ファイルで、必要になったときだけ読み込みます。
  - title: 最初の 1 行から記録
    details: フレームワークの読み込みより前にフックを設置するため、ページ起動時のコンソール出力、エラー、リクエスト、コンポーネントツリーをすべて記録できます。
  - title: CDP ベース
    details: ページ内のエージェントと UI は Chrome DevTools Protocol 形式でやり取りします。プラグインは同じプロトコルの上で、バージョン管理された API を使ってパネルを追加します。
  - title: 分離
    details: UI は shadow root の中で動作します。パッチを当てたネイティブ API は name、length、toString を保ち、クリーンアップ時に元へ戻します。公開グローバルは Hinano だけです。
  - title: セキュア
    details: 遅延読み込みするすべてのファイルを Subresource Integrity で検証します。nonce ベースの厳格な CSP や Trusted Types の下でも動作します。
  - title: フレームワークとバンドラーに対応
    details: React、Vue、Svelte、Solid、Preact、Angular、Redux、TanStack、GraphQL、three.js 向けのプラグインと、Vite、webpack、Rspack、Rsbuild、Rollup、Next.js、Nuxt、Astro 向けのインテグレーションを用意しています。
---
