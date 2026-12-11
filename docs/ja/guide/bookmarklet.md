# ブックマークレット {#bookmarklet}

ブックマークレットは、アドレスが短い JavaScript になっているブックマークです。どのページでもタップするだけで Hinano が表示され、サイト側の変更は必要ありません。自分のものではないページをデバッグしたり、他の人が自分のスマートフォンでデバッグするのを手伝ったりするのに、いちばん簡単な方法です。

## コード {#the-code}

次の 1 行をまるごとコピーしてください。jsDelivr から Hinano を読み込んで開きます。すでにページ上にある場合は、開くだけです。

```text
javascript:(function(){if(window.Hinano){Hinano.init().then(function(h){h.show()});return}var s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/@hinano/devtools@2/dist/hinano.js';s.setAttribute('data-open','true');document.documentElement.appendChild(s)})()
```

デスクトップブラウザでは、代わりにこのリンクをブックマークバーへドラッグすることもできます: <a href="javascript:(function(){if(window.Hinano){Hinano.init().then(function(h){h.show()});return}var s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/@hinano/devtools@2/dist/hinano.js';s.setAttribute('data-open','true');document.documentElement.appendChild(s)})()">hinano</a>

## iOS Safari に追加する {#add-it-on-ios-safari}

Safari では任意のアドレスを持つブックマークを直接作成できないため、適当なページをブックマークしてから編集します。

1. 任意のページを開き、**共有**ボタン、**ブックマークを追加**の順にタップします。名前を `hinano` にして保存します。
2. ブックマーク (本のアイコン) を開いて**編集**をタップし、`hinano` ブックマークを選びます。
3. アドレスを上のコードに置き換えて、**完了**をタップします。

使うときは、デバッグしたいページを開いてからブックマークを開き、**hinano** をタップします。

## Android Chrome に追加する {#add-it-on-android-chrome}

1. 任意のページを開き、**⋮**、**☆** (スター) の順にタップしてブックマークします。
2. 表示されるトーストの**編集**をタップします (後から **⋮ › ブックマーク** で探して長押しすることもできます)。
3. 名前を `hinano` にし、URL を上のコードに置き換えて保存します。

Android Chrome にはブックマークバーがないため、アドレスバーから実行するのがいちばん手早い方法です。

1. デバッグしたいページでアドレスバーをタップし、ブックマーク名の `hinano` を入力します。
2. 候補に表示されるブックマーク (スターの付いた項目) をタップします。Chrome が現在のページ上で実行します。

## アドレスバーに直接入力する {#typing-it-in-the-address-bar}

ブックマークを使わず、コードをアドレスバーへ直接入力することもできます。ただし、いくつか注意点があります。

- **Android Chrome** は、コードを*貼り付けた*ときに先頭の `javascript:` を取り除きます。コードを貼り付けたあと、先頭に `javascript:` を手で入力し直してから Enter を押してください。たいていは上のブックマークを使う方法のほうが早く済みます。
- **iOS Safari** は、アドレスバーに入力した `javascript:` アドレスを一切実行せず、エラーを表示するか検索として扱います。ブックマークを使ってください。
- **デスクトップブラウザ**は Android Chrome と同じ挙動です。貼り付けたあとに `javascript:` を入力し直してください。

## 制限事項 {#limitations}

- **起動が遅くなります。** ブックマークレットはページの読み込み後に実行されるため、ページ起動時のコンソール出力やリクエストはキャプチャされません。また、Hinano のフックが設置される前に作られたルートを、フレームワーク用パネルが認識できないことがあります。再読み込み直後に起きるバグを調べるには、[script タグ](./script-tag)か[バンドラープラグイン](./bundlers)が必要です。
- **Content Security Policy。** CSP で `cdn.jsdelivr.net` からのスクリプトを許可していないサイトや、Trusted Types を強制しているサイトではブロックされます。何も表示されず、たいていはブラウザ自体のログに CSP エラーが残ります。
- **セルフホストしたコピー。** 自分でホストしたコピーを使うには、`s.src` の URL を置き換えてください。同じリリースの `hinano-ui.js` と `plugins/` を `hinano.js` と同じ場所に置いておく必要があります。
