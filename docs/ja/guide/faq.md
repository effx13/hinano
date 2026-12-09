# FAQ {#faq}

## スクリプトを追加しても何も表示されません {#nothing-appears-after-i-add-the-script}

- スクリプトの `src` をタブで開き、読み込めることを確認してください。Hinano は他のファイルを `hinano.js` と同じディレクトリから取得するため、セルフホストする場合は同一リリースの `dist` ディレクトリ全体が必要です。バージョンの異なるファイルは integrity チェックに失敗します。
- ページの Content Security Policy を確認してください。CDN がブロックされている場合は、ファイルをセルフホストするか、[バンドラープラグイン](./bundlers)を `source: 'local'` で使ってください。ポリシーが nonce を使っている場合は、[nonce](./security#content-security-policy) も追加してください。
- `data-open="true"` を指定していない場合、Hinano はページの読み込みが終わり、ブラウザがアイドル状態になるまで待ちます。処理の多いページでは少し時間がかかることがあります。
- `data-auto="false"` を指定している場合は、`Hinano.init()` を呼び出すまで何も表示されません。

## React (または Vue、Svelte…) パネルに「アプリが見つからない」と表示されます {#the-react-or-vue-svelte-panel-says-it-can-t-find-my-app}

フレームワーク用パネルは、フレームワークが読み込まれる前に Hinano のフックが設置されている必要があります。script タグを `<head>` の先頭に置くか、これを自動で行うバンドラープラグインを使ってください。`@hinano/react` の場合は、エントリーの 1 行目で `@hinano/react/hook` をインポートしてください。ブックマークレットは実行が遅すぎるため、起動時に作られたルートを認識できません。Hinano がページに入った状態で再読み込みしてください。

## パネルや Console のプロンプトに「ページにブロックされた」と表示されます {#a-panel-or-the-console-prompt-says-the-page-blocked-it}

原因はページの Content Security Policy です。React、TanStack Query、TanStack Router のパネルは Hinano の script タグに nonce が必要で、Console のプロンプトと Snippets は `'unsafe-eval'` が必要です。[各機能に必要なもの](./security#content-security-policy)を参照してください。

## テーマのオプションが無視されます {#my-theme-option-is-ignored}

`data-theme`、`theme` オプション、バンドラープラグインの `theme` は、デフォルトを設定するだけです。誰かが **Settings › Appearance** でテーマを選ぶと、その選択がオリジンに対して保存され、優先されます。変更するには、そこで **System**、**Light**、**Dark** のいずれかを選んでください。

## 本番環境で使えますか？ {#can-i-use-it-in-production}

使えますが、誰の手に渡るのかをよく考えてください。Hinano はコンソール出力とネットワークトラフィックを記録し、そのスマートフォンを手にしている人なら誰でもページ内でコードを実行できるようにします。よくあるパターンは、ステージング環境にだけ配信するか、`?debug` のようなフラグの内側で[動的インポート](./npm#load-it-only-when-asked)を使って必要なときだけ読み込む方法です。

## ページが遅くなりますか？ {#does-it-slow-down-my-page}

ほとんど影響しません。最初に実行されるのは、gzip 後 16 kB 未満のキャプチャ用スクリプトだけです。UI は Hinano の起動時に、各パネルは初めて開いたときに読み込まれ、インテグレーションは有効にしたときだけ読み込まれます。Performance はタブを初めて開くまで何も計測せず、Performance や Animations のようにポーリングするパネルも、表示されている間しかポーリングしません。

## アプリ内ブラウザや WebView でも動作しますか？ {#does-it-work-in-in-app-browsers-and-webviews}

はい。Hinano は普通のスクリプトなので、ページが JavaScript を実行できる場所ならどこでも動作します。アプリ内ブラウザ、Android の WebView、iOS の `WKWebView`、そしてデスクトップブラウザでも使えます。

## ランチャーボタンがページの一部を隠してしまいます {#the-launcher-button-covers-part-of-my-page}

ドラッグして邪魔にならない場所へ移動してください。位置はオリジンごとに記憶され、**Settings › Appearance** にはリセット用のボタンがあります。

## ページから Hinano を取り除くには？ {#how-do-i-remove-hinano-from-a-page}

npm の場合は `destroy()` を呼び出してください。UI を取り除き、Hinano がラップしたページ API を元に戻します。script タグの場合、`Hinano.destroy()` は UI を取り除きますが記録は続けるため、後で `Hinano.init()` を呼び出すと、その間の出来事が表示されます。完全に取り除くには、ページを再読み込みしてください。

## Hinano はデータをどこかに送信しますか？ {#does-hinano-send-my-data-anywhere}

いいえ。テレメトリーはなく、ログやリクエストはページ内にとどまります。[セキュリティと分離](./security#your-data)を参照してください。

## eruda とは何が違いますか？ {#how-is-it-different-from-eruda}

[なぜ Hinano なのか](./intro#why-hinano)を参照してください。
