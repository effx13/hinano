# コントリビューション {#contributing}

バグ報告、パネルのアイデア、プルリクエストを歓迎します。このページは要約版です。完全なガイドラインは [CONTRIBUTING.md](https://github.com/effx13/hinano/blob/main/CONTRIBUTING.md) に、アーキテクチャとコードのルールは [AGENTS.md](https://github.com/effx13/hinano/blob/main/AGENTS.md) にあります。

## セットアップ {#setup}

Hinano の開発には Node.js 24 と pnpm 12 が必要です。

```sh
git clone https://github.com/effx13/hinano.git
cd hinano
pnpm install
pnpm dev        # ビルドとウォッチを行い、examples/ のすべてのサンプルを配信
pnpm dev basic  # 指定したサンプルだけを配信
```

`pnpm dev` は各サンプルの LAN アドレスを出力するので、同じネットワーク上のスマートフォンから開けます。

## コマンド {#commands}

| コマンド                         | 内容                                                         |
| -------------------------------- | ------------------------------------------------------------ |
| `pnpm build`                     | `packages/*` と `plugins/*` をビルドし、サイズ予算をチェック |
| `pnpm test`                      | ユニットテスト (vitest)                                      |
| `pnpm lint`                      | oxlint                                                       |
| `pnpm format`                    | oxfmt                                                        |
| `pnpm typecheck`                 | すべてのパッケージで tsc を実行                              |
| `pnpm check`                     | format:check、lint、build、typecheck、test                   |
| `pnpm --filter @hinano/docs dev` | このドキュメントサイト                                       |
| `pnpm --filter @hinano/<name> …` | 特定のパッケージの任意のスクリプト                           |

プルリクエストを作成する前に `pnpm check` を実行してください。

### E2E スイート {#end-to-end-suites}

`examples/*/e2e` のスイートは、スマートフォンのビューポートに設定したヘッドレス Chrome を CDP 経由で操作します。`pnpm test` には含まれません。対象サンプルの開発サーバーを起動してから、別のシェルでリポジトリのルートからスイートを実行してください。

```sh
pnpm dev basic
node examples/basic/e2e/a11y.mjs
```

各ファイル冒頭のコメントに、必要なサーバーとフラグが書かれています。変更内容をカバーするスイートを実行してください。少なくとも、UI の変更では `examples/basic/e2e/a11y.mjs`、ページに触れる変更では `examples/isolation/e2e/run.mjs` が必要です。

## フォルダー構成 {#folder-structure}

```text
hinano/
├─ packages/   ライブラリ、@hinano/<name>
├─ plugins/    パネルごとに 1 パッケージ、@hinano/plugin-<id>
├─ examples/   手動テストと E2E スイート用のデモアプリ
├─ docs/       このサイト (ルートが英語、docs/ko/ が韓国語、docs/ja/ が日本語)
└─ scripts/    開発サーバーとリリース用のヘルパー
```

### `packages/` {#packages}

| パッケージ                                  | 内容                                                                                      |
| ------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `devtools`                                  | `@hinano/devtools`。公開されるバンドル: `hinano.js`、`hinano-ui.js`、サイズ予算           |
| `core`                                      | プラグインホストと DevTools のシェル (shadow root、ランチャー、パネル)                    |
| `agent`                                     | ページ内の CDP スタイルのエージェント: コンソールのキャプチャ、評価、リモートオブジェクト |
| `protocol`                                  | エージェントと UI が共有するプロトコルの型とトランスポート                                |
| `hooks`                                     | フレームワークの読み込み前に設置される小さなフック                                        |
| `plugin-kit`                                | 公開プラグイン API とヘルパー                                                             |
| `ui`                                        | 共有の Solid コンポーネントとテーマ                                                       |
| `inspector`                                 | フレームワークプラグインが共有するコンポーネントツリー                                    |
| `bundler-plugin`                            | Vite、webpack、Rspack、Rsbuild、Rollup、Next.js、Nuxt、Astro 向けインテグレーション       |
| `react`、`vue`、`svelte`、`solid`、`preact` | そのまま置くだけで使える `<HinanoDevtools />` コンポーネント                              |
| `vite-config`                               | 各ビルドが共有する非公開の Vite 設定                                                      |

### `plugins/` {#plugins}

| プラグイン                                                                                                                                                                                                                                                                                                                                                                         | 種類                                               |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `console`、`elements`、`network`、`resources`、`sources`、`info`、`settings`                                                                                                                                                                                                                                                                                                       | 組み込みパネル。`@hinano/devtools` の dependencies |
| `react`、`vue`、`preact`、`solid`、`svelte`、`angular`、`redux`、`tanstack-query`、`tanstack-router`、`graphql`、`three`、`performance`、`sensors`、`rendering`、`animations`、`media`、`request-conditions`、`performance-monitor`、`accessibility`、`changes`、`css-overview`、`prefetch`、`react-hook-form`、`recorder`、`search`、`swr`、`tanstack-form`、`webaudio`、`issues` | オプションプラグイン。遅延バンドルとして配布       |
| `hello`                                                                                                                                                                                                                                                                                                                                                                            | 非公開のサンプルプラグイン                         |

### `examples/` {#examples}

各サンプルは `pnpm dev` が配信する Vite アプリで、E2E スイートは `e2e/` にあります。`examples/bundlers/` にはバンドラーのインテグレーションごとにフィクスチャが 1 つずつあり、`node examples/bundlers/e2e.mjs` で実行します。

## プラグインを追加する {#in-tree-plugins}

作ったプラグインが他の人にも役立ちそうなもの (フレームワーク、状態管理ライブラリ、プロトコルなど) であれば、`plugins/` に追加するプルリクエストを送ってください。そうすると、`@hinano/devtools` の一部としてリリースされ、CI でテストされ、プラグイン API が変わったときには一緒に更新されます。社内専用のものなど公開できないプラグインは、リポジトリの外に置いたままで構いません。どちらの場合の API も[プラグインを作る](../reference/writing-plugins)で説明しています。

`plugins/` に置くプラグインには、次のものが必要です。

- `plugins/<id>` に置かれた `@hinano/plugin-<id>` という名前のパッケージ。`@hinano/devtools` に含めて公開するため、`"private": true` にします。`plugins/redux` を参考にしてください。
- `package.json` の `hinano.plugin` マニフェスト。`bundle` は、`registerPlugin` を呼び出すスタンドアロンのスクリプト (`src/register.ts` からビルドされます) のパスです。`hook` は省略可能です。指定した早期フックがフレームワークを検出すると、Settings でそのプラグインが先頭に表示されます。

  ```json
  {
    "hinano": {
      "plugin": {
        "id": "redux",
        "name": "Redux",
        "description": "Redux actions, state, diffs and time travel",
        "bundle": "dist/redux.js",
        "hook": "redux"
      }
    }
  }
  ```

- `@hinano/devtools` の `devDependencies` へのエントリー。ビルドがバンドルを `dist/plugins/<id>.js` にコピーし、SRI ハッシュを計算して、**Settings › Integrations** に一覧表示します。
- `@hinano/devtools` の `exports` への `"./<id>"` の追加。npm から `@hinano/devtools/<id>` としてインポートできるようになります。
- `packages/devtools/vite.config.ts` の `PLUGIN_GROUPS` への id の追加。一覧でのグループと順序はここで決まります。
- 小さなバンドル。`hinano.js` にすでに含まれているモジュール (`@hinano/agent`、`@hinano/protocol`、`@hinano/hooks`) をコピーして含めないでください。共有ランタイムから読み取るようにします。バンドルのビルド設定の `shared: true` がこれを行います。
- ユニットテスト (`vitest`) と `README.md`。
- `docs/guide/plugins.md`、`docs/ko/guide/plugins.md`、`docs/ja/guide/plugins.md` の表への行の追加。
- changeset。

## AI を利用したコントリビューション {#ai-assisted-contributions}

AI ツールを使って書いた変更も歓迎します。ただし、作者はあなたであり、変更に対する責任もあなたにあります。

- ツールに [AGENTS.md](https://github.com/effx13/hinano/blob/main/AGENTS.md) を読み込ませてください。変更はこれに従っている必要があります。
- `pnpm check` が通ること: format、lint、build (サイズ予算を含む)、typecheck、test。
- 変更をカバーする E2E スイートが通ること。
- 公開パッケージへの変更には changeset を含めること。
- diff のすべての行を読んで理解し、なぜそれが必要なのかを説明できること。

レビューしていない生成コード、説明欄に貼り付けた長大な生成テキスト、再フォーマットやついでのリファクタリングといった無関係な変更を含むプルリクエストは作成しないでください。

## Changesets {#changesets}

公開パッケージを変更するプルリクエストには、必ず changeset が必要です。

```sh
pnpm changeset
```

パッケージとバージョンの上げ方 (bump type) を選び、変更履歴に載せるユーザー向けの要約を 1 行で書いてください。npm に公開するのは `devtools`、`plugin-kit`、`bundler-plugin`、`react`、`vue`、`svelte`、`solid`、`preact` の 8 つだけで、それ以外の非公開パッケージはこれらに含まれます。選ぶのは公開パッケージだけです。パネルや内部パッケージの変更なら `@hinano/devtools`、`agent` や `protocol` の変更なら `@hinano/plugin-kit` を選びます。`@hinano/vite-config`、`@hinano/plugin-hello`、サンプル、ドキュメントには不要です。

## プルリクエスト {#pull-requests}

- `main` からブランチを切り、1 つのプルリクエストでは 1 つのトピックだけを扱ってください。
- コミットの件名には種類を示すプレフィックスを付けます: `feat:`、`fix:`、`docs:`、`ci:`。
- プルリクエストのタイトルにも同じプレフィックスを付けます (`feat: …`)。CI が確認します。公開パッケージを変更したのに changeset がない場合、CI は失敗します (リリースが不要な変更なら `pnpm changeset --empty` を実行してください)。バンドルサイズの差分はコメントで知らせます。
- 何を、なぜ変更するのかを説明し、関連する issue があればリンクしてください。
- `docs/`、`docs/ko/`、`docs/ja/` のいずれかを変更したら、他の言語も合わせて更新してください。
- レビューを依頼する前に、`pnpm check` と関連する E2E スイートを実行してください。
