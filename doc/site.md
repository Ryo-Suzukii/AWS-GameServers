# Game Site

ブラウザで遊べるゲームを公開する静的サイト。`https://games.hayaa.jp`

- ゲームは `https://games.hayaa.jp/games/<ゲーム名>` で公開する
- サーバー（Lambda や EC2）は持たない。S3 に置いたファイルを CloudFront が配信するだけ
- 課金要素は無く、広告を掲載する（広告の ID を設定するまでは、広告の枠もスクリプトも出ない）

## 構成

```txt
ブラウザ ─▶ games.hayaa.jp（Route 53）─▶ CloudFront（ACM 証明書、HTTP/3、圧縮）
                                           │ CloudFront Function: 拡張子の無いパスを <パス>/index.html に読み替える
                                           │ OAC で署名（バケットは非公開で、CloudFront からしか読めない）
                                           ▼
                                         S3（1 バケット）
```

| URL | S3 上のファイル | 内容 |
| --- | --- | --- |
| `/` | `index.html` | ゲームの一覧 |
| `/games` | `games/index.html` | ゲームの一覧（`/` と同じ内容） |
| `/games/<game>` | `games/<game>/index.html` | ゲーム本体。CSS と JavaScript を埋め込んだ 1 ファイル |
| `/games/<game>/<page>` | `games/<game>/<page>/index.html` | ゲームの補足ページ（遊び方など） |
| `/games/<game>/s/<code>` | `games/<game>/s/<code>/index.html` | 結果ごとのシェア用ページ（後述） |
| `/games/<game>/t/<event>.gif` | 同じ | 回数を数えるための 1x1 の画像（後述） |
| `/about` `/privacy` | `about/index.html` `privacy/index.html` | このサイトについて、プライバシーポリシー |
| `/ads.txt` `/robots.txt` `/sitemap.xml` | 同じ | 広告の販売者の宣言（広告の ID を設定したときだけ）、検索エンジン向け |
| それ以外 | `404.html` | 見つからないページ（404 で返す） |

- CloudFront 用の証明書は us-east-1 にしか置けないため、スタックは `game-dns` と同じ us-east-1 にデプロイする
- 1 つのディストリビューションと 1 つのバケットで全ゲームを配信する。ゲームを増やしても AWS のリソースは増えない
- 配信は遊ぶ人に近い拠点から行われ、ゲーム 1 回の読み込みは基本的に HTML 1 ファイルだけなので、
  アクセスが急に増えてもサーバーが落ちることは無い（費用は「料金の目安」を参照）
- 将来バックエンドが必要なゲームを作る場合は、CloudFront に `/games/<game>/api/*` を
  Lambda に振り分ける設定（CacheBehaviors）を足す。いまは 1 つも無い
- ほかのサイトへの埋め込み（iframe）は禁止している（ゲームを丸ごと転載して広告を付けるサイトへの対策）

### キャッシュ

| ファイル | Cache-Control | 更新の反映 |
| --- | --- | --- |
| `assets/` 配下（`/assets/*` と `/games/<game>/assets/*`） | 1 年（`immutable`） | 中身を変えるときはファイル名を変える |
| それ以外（HTML、画像など） | 5 分 | デプロイのたびに CloudFront のキャッシュを全消去するので、最長でも 5 分で切り替わる |

- X のカード（リンクの画像）は X 側に 1 週間ほど残る。シェア用の画像を差し替えるときは、
  ファイル名かシェア用ページの `code` を変える

## ファイルの置き場所

```txt
cfn/game/game-site
├── template.yaml        ... S3 / CloudFront / 証明書 / DNS
├── deploy.sh            ... ビルド → スタックのデプロイ → S3 へ同期 → キャッシュの消去
├── tests/               ... 手元で動かすテストと道具
├── build.py             ... dist/ を組み立てる（Python の標準ライブラリだけで動く）
├── site.json            ... サイト全体の設定（サイト名、運営者、広告）
├── kit/                 ... ゲームが共通で使う部品（kit.js / kit.css）
├── web/                 ... サイト共通のページ。そのままサイトのルートに置かれる
│   └── _partials/       ... ページに差し込む部品（ヘッダー、フッター、<head> の共通部分）
└── games/<game>/        ... ゲームごとのソース
    ├── game.json        ... 名前、説明、シェア用ページの一覧など
    ├── index.html       ... ゲーム本体。相対パスで参照した CSS / JS はビルド時に埋め込まれる
    ├── <page>.html      ... 補足ページ（/games/<game>/<page> になる）
    └── static/          ... そのまま /games/<game>/ にコピーするファイル（画像など）
```

HTML の中では、次の書き方が使える（`build.py` が置き換える）。

| 書き方 | 意味 |
| --- | --- |
| `{{site.name}}` `{{game.title}}` | 設定値（HTML 用にエスケープされる） |
| `{{{config_json}}}` | エスケープしない値（スクリプト用の JSON） |
| `{{> header}}` | `web/_partials/header.html` を差し込む |
| `{{#if site.operator}}…{{/if}}` `{{#unless …}}…{{/unless}}` | 値が空でないとき（空のとき）だけ残す |

手元で確かめるとき:

```sh
cd cfn/game/game-site
python3 build.py                       # dist/ に組み立てる
python3 -m http.server -d dist 8000    # http://localhost:8000/games/<game>/ を開く（末尾の / が必要）
```

## デプロイ

`main` にマージすると GitHub Actions がデプロイする（[Game Server](./game.md#自動デプロイgithub-actions) と同じ仕組み）。手元から行う場合:

```sh
cd cfn/game/game-site
./deploy.sh dev   # 環境名は、GitHub Actions が使っているもの（リポジトリの Variables の DEPLOY_ENVIRONMENT）に合わせる
```

`deploy.sh` は、ビルド → スタックのデプロイ → S3 への同期 → CloudFront のキャッシュ消去の順に行う。
ビルドやスタックのデプロイに失敗したら、ファイルはアップロードしない。

- サイトのホスト名は `cfn_params/param_common.json` の `DomainName` で決まる。同じホスト名を 2 つの CloudFront に付けることは
  できないので、別の環境名でもう 1 つ作る場合は、その環境の `param_<環境名>.json` で `DomainName` を変えること
- GitHub Actions では、ゲームサーバーとは別のステップでデプロイする（片方が失敗しても、もう片方は止まらない）

- 初回は、証明書の発行と CloudFront の作成に 10 分ほどかかる
- `game-dns` のスタック（`games.hayaa.jp` のホストゾーン）が先に必要
- 前提として `aws` と `python3`（3.9 以降）が要る

## テスト

`cfn/game/game-site/tests/` に、手元で動かすテストと道具がある（GitHub Actions では動かしていない）。

| ファイル | 内容 | 必要なもの |
| --- | --- | --- |
| `test_build.py` | ビルド（埋め込み、エスケープ、広告の設定、シェア用ページ、失敗するべき入力） | `python3` だけ |
| `test_functions.js` | CloudFront Functions（URL の読み替え、親ドメインからの転送）。テンプレートのコードを取り出して動かす | `node` |
| `test_kit.py` / `test_shell.py` | 共通部品と画面の流れを、スマホの大きさのブラウザで確かめる | Python 版の Playwright と Chromium |
| `test_auto_door.py` | ゲーム「自動ドア（手動）」の進行・判定・4 つの言葉の文言・結果の画面 | Python 版の Playwright と Chromium |
| `playtest.js` | ゲームをスマホの大きさのブラウザで動かし、操作を再生して録画と画面写真を残す | Node 版の Playwright |
| `make_og.py` | X のカードと一覧に出す画像（`static/og.png`、1200x630）を、ゲームの実際の画面の 1 コマと題名から作る | Python 版の Playwright |
| `record_clip.py` | 告知用の動画を、時計を止めて 1 コマずつ進めながら録る（`clips/<game>.json` が操作の台本） | Python 版の Playwright と `ffmpeg` |
| `site_serve.py` | CloudFront と同じ URL の読み替えをする、手元の確認用サーバー（`python3 tests/site_serve.py dist`） | `python3` だけ |

```sh
cd cfn/game/game-site
python3 tests/test_build.py && node tests/test_functions.js
python3 tests/test_kit.py && python3 tests/test_shell.py && python3 tests/test_auto_door.py   # Chromium の場所は環境変数 CHROMIUM_PATH で指定できる
```

## サイトの設定（site.json）

| キー | 内容 |
| --- | --- |
| `name` / `tagline` / `description` | サイト名、ひとこと、説明 |
| `operator` | 運営者名（空なら表示しない）。広告の審査では運営者の情報があるほうがよい |
| `contact_url` / `contact_label` | 連絡先のリンク（例: X のプロフィールの URL と `X (@アカウント名)`）。空なら表示しない |
| `policy_updated` | プライバシーポリシーの最終更新日（広告の設定を変えたら書き換える） |
| `ads` | 広告の設定（次の節） |

このリポジトリは公開されているので、メールアドレスなど公開したくない連絡先は書かないこと。

## 共通部品（kit）

`kit/` のファイルは、ゲームのページに埋め込んで使う。X などのアプリ内ブラウザで開かれる前提で、端末ごとの差を吸収する。

| ファイル | 内容 |
| --- | --- |
| `kit.js` / `kit.css` | 土台（画面の大きさ、入力、ループ、乱数、保存、音、シェア、広告の枠、計測） |
| `shell.js` / `shell.css` | 画面の流れ（題名 → 遊ぶ → 結果 → シェア）。ゲームは「遊ぶ場面」と「結果の画像」と「文言」だけを書けばよい |

```html
<head>
{{> game_head}}
<link rel="stylesheet" href="../../kit/kit.css">
<link rel="stylesheet" href="../../kit/shell.css">
<link rel="stylesheet" href="game.css">
</head>
<body>
<div class="hg-stage" id="hg-stage">
  <canvas id="hg-canvas"></canvas>
  <section class="hg-title" id="hg-title">
    <h1 class="hg-title-name">{{game.title}}</h1>
    <p class="hg-title-pitch" data-i18n="pitch">ひとことの説明</p>
    <button class="hg-btn hg-btn-big" id="hg-start" type="button" data-i18n="hg.start">あそぶ</button>
  </section>
  {{> game_tools}}
</div>
{{> game_result}}
<div class="hg-below" id="hg-below">
  <!-- 遊び方などの文章。結果の画面ではこの下に広告の枠を置く -->
  <div class="hg-ad" data-placement="result" data-size="320x100" hidden></div>
</div>
<script type="application/json" id="hg-config">{{{config_json}}}</script>
<script src="../../kit/kit.js"></script>
<script src="../../kit/shell.js"></script>
<script src="game.js"></script>
</body>
```

`game.js` の最後で `HG.shell({ core, card, strings })` を呼ぶ。

| 渡すもの | 内容 |
| --- | --- |
| `core.setup(canvas, api)` | 最初に 1 回呼ばれる。遊び終わったら `api.finish(result)` を呼ぶ（`result` は JSON にできる値）。題名の画面で canvas をさわって始めるゲームは `api.begin()` を呼ぶ |
| `core.start({ seed, run })` | 遊び始める。`seed` が同じなら同じ展開になるようにする |
| `core.resize()` / `core.setLang(lang)` / `core.debug()` | 任意。画面の大きさや言葉が変わったとき、自動テスト用の状態 |
| `card.render(result, { lang })` | 結果の画像（縦 1080x1350）を描いた canvas を返す |
| `card.sentence(result, lang, n)` | 投稿に使う 1 文（ハッシュタグと URL は shell が付ける）。`n` は言い回しの番号 |
| `card.sentenceCount(result, lang)` | 任意。言い回しの数。2 以上なら「ひとことを変える」のボタンが出る |
| `card.code(result)` | 任意。結果ごとのシェア用ページの `code` |
| `strings` | `{ ja: { キー: 文 }, en: {...} }`。HTML の `data-i18n="キー"` の要素に入る |

色と書体は、ゲームの CSS で `--g-bg` / `--g-ink` / `--g-accent` などの変数を上書きして変える（`shell.css` の先頭を参照）。

URL に付けられる指定（確認用）: `?lang=en`（言葉）、`?seed=123`（1 回目の展開を固定）、`?autostart=1`（題名の画面を飛ばす）。

`kit.js` の部品:

| 部品 | 内容 |
| --- | --- |
| `HG.viewport` | 画面の実際の大きさを測り、CSS の `--app-w` / `--app-h` に入れる。アプリが文字だけを拡大している場合は打ち消す |
| `HG.fitCanvas(canvas)` | canvas を端末の画素密度に合わせる（負荷を抑えるため密度は 2 まで） |
| `HG.input.guard(el)` / `HG.input.pointer(el, {down, move, up, accept})` | スクロールや拡大などブラウザ側の動きを止める / 押している指を追う（`down` は 1 本目が触れたとき、`up` は最後の 1 本が離れたとき。`move` はいちばん新しい指の位置。着信などで中断されたときも `up` が来る。`accept(e)` が false を返した押し始めは無視するので、ボタンの上を除くのに使う） |
| `HG.loop({update, render})` | 一定の刻みで `update(dt)` を呼ぶループ。端末の描画回数（毎秒 30〜120 回）に左右されない |
| `HG.rng(seed)` / `HG.hash(text)` / `HG.day` | 種が同じなら同じ並びになる乱数、日本時間の日付（全員同じ「今日のお題」用） |
| `HG.store` | 端末内への保存。保存できない環境でもエラーにしない |
| `HG.sfx` / `HG.buzz()` | 効果音（その場で合成する。音声ファイルは使わない）、振動（Android のみ） |
| `HG.share` | X の投稿画面の URL、端末の共有メニュー（画像つき）、コピー、保存 |
| `HG.draw` | 結果の画像を canvas に描くときの補助（日本語の折り返し、幅に収める、角丸） |
| `HG.i18n` | 言葉の切り替え（`?lang=`、前回の選択、ブラウザの設定の順で決める） |
| `HG.ads` | 広告の枠（設定するまでは何もしない） |
| `HG.track(event)` | 回数の計測（後述） |

決まりごと:

- 文字の大きさは `rem`、箱の大きさは `px`・`%`・`--app-w` / `--app-h` で書く（文字の拡大を打ち消す仕組みのため）。
  遊んでいる最中の文字は、できるだけ canvas に描く（拡大の影響を受けない）
- 画面の端の余白は `var(--hg-top)` / `var(--hg-bottom)` を使う。下の端には大事な操作を置かない
  （iPhone の X アプリの中では、下の端に投稿のボタンの帯が重なり、上の端の余白は端末の値が当てにならない）
- 最初の画面（題名と「あそぶ」）は、JavaScript が動く前から HTML と CSS だけで見えるようにする
  （X のアプリは、リンクを押される前にページを先読みする）
- 外へのリンクに `window.open` は使わない（アプリ内ブラウザでは開かないことがある）。`<a>` を使う
- 遊んでいる間は `<body class="hg-playing">` にして、ページが動かないようにする
- 音が無くても遊べるようにする（消音にしている人が多い）
- 記録は「消えることがある」前提にする（アプリ内ブラウザの保存領域は Safari と別で、消えることがある）

## ゲームを追加する

1. `cfn/game/game-site/games/<game>/` を作る（`<game>` は英小文字・数字・ハイフン。これが URL になる。
   `assets`・`s`・`t` は別の意味を持つので使えない。補足ページ `<page>.html` の名前も同じ決まり）
2. `game.json` を書く

    | キー | 内容 |
    | --- | --- |
    | `title` / `description` | 名前と説明（一覧、検索結果、X のカードに出る） |
    | `thumbnail` | 一覧と X のカードに使う画像（1200x630）。`static/` からの相対パス。ファイルが無いとビルドが失敗する。省略すると、カードにはサイト共通の画像が出る |
    | `order` | 一覧での並び順（小さいほど上。省略すると 100） |
    | `langs` | 対応する言葉（例 `["ja", "en", "zh"]`。先頭が既定） |
    | `events` | 回数を数える出来事の名前。shell を使うなら `["start", "end", "retry", "share-x", "share-image", "share-copy", "share-save"]` |
    | `share.hashtag` | 投稿に付けるハッシュタグ（# は付けない） |
    | `share.quote_url` | 告知の投稿の URL（`https://x.com/<アカウント>/status/<番号>`）。設定すると、遊んだ人の投稿がその投稿の引用になる（次の節） |
    | `share.pages` | 結果ごとのシェア用ページ。`code`（URL の一部）、`title`、`image`（`static/` からの相対パス）、任意で `description` / `lang` |

3. `index.html`（と CSS / JS）を書く。上の「共通部品」の形にすると、`{{> game_head}}` が題名や X のカード用のタグを入れ、
   `shell.js` が結果の画面とシェアのボタンを受け持つ
    - CSS と JS は、`<link rel="stylesheet" href="…">` と `<script src="…"></script>` の形で書く（この形のものが HTML に埋め込まれる。
      属性の順番を変えたり `defer` を付けたりすると埋め込まれないので、ビルドが失敗する）
    - シンボリックリンクは置けない（リンク先のファイルが公開されてしまうのを防ぐため、ビルドが失敗する）
    - class や id の名前を `ad-` / `ads-` で始めない（広告を止める機能が、広告とみなして消す。ビルドが失敗する）
    - `#hg-stage` は `<body>` の直下に置く（遊んでいる間、それ以外を隠すため）
    - ページは `/games/<game>` で開かれ、相対パスのために `<base href="/games/<game>/">` が付く。`<a href="#id">` は `kit.js` が
      ページ内の移動として扱う。インライン SVG の `url(#id)`（グラデーションや切り抜き）は、古いブラウザで効かないことがあるので使わない
4. `python3 build.py` で確かめ、`main` にマージする

### シェアのしくみ

結果の画面の「X でポスト」は、X の投稿画面を開くリンク（`https://x.com/intent/tweet?text=…&url=…`）で作る。
このリンクには画像を付けられないので、投稿に出る絵は、文に続けて載せる URL で決まる。

| 載せる URL | 投稿の見え方 | 設定 |
| --- | --- | --- |
| ゲームの URL（既定） | ゲームのカード（`thumbnail` の画像）が出る | 何もしない（`card.code()` が返す code のページが `share.pages` に無いときも、これになる） |
| 告知の投稿の URL | 告知の投稿（動画つき）の引用になる。遊んだ人の投稿がすべて告知の投稿に集まる | 告知したあとで `share.quote_url` を設定してマージする |
| 結果ごとのシェア用ページ | 結果ごとに違うカードが出る | `share.pages` に画像を用意する |

- 2026 年後半に X で広まったブラウザゲームの多くは、2 番目の「引用」の形を使っている
  （引用された告知の投稿が、動画つきの紹介としてタイムラインに流れ続ける）。
  告知の投稿の URL は投稿するまで決まらないので、投稿したらすぐ `game.json` に書いてマージする（デプロイは数分）
- ハッシュタグは文の中に書く（X のアプリは、このリンクの `text` と `url` しか読まない）
- その人だけの画像（結果の画像）を付けたい人のために、端末の共有メニュー（`HG.share.image`）と、
  長押しで保存できる画像（`<img>`）も用意する。iPhone の X アプリの中ではファイルの保存ができないので、保存のボタンは出さない
- `share.pages` の 1 件につき `/games/<game>/s/<code>` が 1 ページできる。中身は X が読むタグ（カード用の画像など）だけで、
  人が開くとすぐゲーム本体へ移動する。X は JavaScript を実行しないので、画像の違うページをあらかじめ作っておく必要がある

## 広告

`site.json` の `ads` で設定する。既定は広告なし（`"provider": "none"`）。

| キー | 内容 |
| --- | --- |
| `provider` | `none`（出さない） / `adsense`（Google AdSense） / `custom`（ほかの広告サービスのタグを使う） |
| `adsense_client` | AdSense のパブリッシャー ID（`ca-pub-…`）。設定すると、全ページに審査用のタグ（`google-adsense-account`）と `/ads.txt` を出す。`provider` が `none` のままでもよい（審査中はこの状態にする） |
| `adsense_slots` | 広告ユニットの ID。`{"page": "…", "title": "…", "result": "…"}`（置き場所ごと） |
| `custom_name` / `custom_policy_url` | `custom` のときの広告サービスの名前と、説明ページの URL（プライバシーポリシーに載る） |
| `custom_html` | `custom` のときのタグ。`{"result": "<管理画面でもらった HTML>", …}`（置き場所ごと） |
| `ads_txt` | `/ads.txt` に足す行（AdSense の行は `adsense_client` から自動で入る） |

広告の置き場所は、ページの中の `<div class="hg-ad" data-placement="…">` で決まる。

| placement | 場所 |
| --- | --- |
| `page` | 一覧や説明のページ |
| `title` | ゲームを始める前の画面 |
| `result` | ゲームの結果の画面 |

`custom` のタグは、ゲームのページには直接入れない。ビルドが、タグだけを置いた小さなページ（`/ad/<placement>.html`）を作り、
ゲームのページはそれを枠（iframe）の中に表示する。こうすると、タグがふつうのページに貼られたときと同じように動き、
タグの中の `document.write` がゲームの画面を消してしまうことが無い。枠の高さは広告の大きさに合わせて変わり、
10 秒たっても何も表示されなければ枠ごと消える。

- 枠には、タップされていないのにページ全体を別のサイトへ移動させること（強制リダイレクト）だけを禁じる指定を付けている。
  それ以外は、ふつうのページに貼ったときと同じ。タグはこのサイトの権限で動くので、**信頼できる広告サービスのタグだけ**を入れること
- 使うのは、**その場所に収まるバナー型の広告だけ**にする。画面にかぶさるもの（オーバーレイ）、全画面のもの（インタースティシャル）、
  画面の端に張りつくものは使わない（遊んでいる最中に出ると、押し間違いでアカウントが制限される）
- 初めて有効にしたときは、実際のスマホで、結果の画面に広告が表示されることを確かめること（こちらでは実際のタグを試せていない）
- 広告（や AdSense の審査用のタグ）を有効にするには、`site.json` の `operator`（運営者名）と `contact_url`（連絡先）が要る。空のままだとビルドが失敗する

決まりごと（広告のアカウントを守るため）:

- 遊んでいる最中の画面には置かない。押すボタンのすぐ近くにも置かない（押し間違いが多いと、アカウントが制限される）。
  shell を使うゲームでは、遊んでいる間は遊ぶ場面（`#hg-stage`）のほかは何も表示しないようにしてある
  （読み込み済みの広告も、次の 1 回を遊んでいる間は隠れる。AdSense を有効にする前に、この扱いが規約上問題ないかを確かめておくこと。
  確かめられていない。問題がある場合は、`kit/shell.css` の `body.hg-playing` の決まりから広告の枠だけを外す）
- 同じ枠を何度も読み込み直さない（`HG.ads.mount` は 1 つの枠に 1 回だけ読み込む。広告が入らなかった枠は自動で消える）
- AdSense の「自動広告」は、このサイトではオフにする（遊んでいる最中に全画面の広告が出るのを防ぐ）
- 広告の管理画面で、成人向けなどの分野は配信しない設定にしておく
- 広告を始めたら `site.json` の `policy_updated` を書き換える（プライバシーポリシーの記載は、設定に合わせて自動で切り替わる）

### 広告を始める手順

広告サービスの申し込みは、サイトの持ち主が自分で行う必要がある（本人確認や振込先の登録があるため）。

1. **すぐ始める場合: 忍者AdMax など、審査がすぐ終わるサービス**
    1. 申し込んで広告枠を作り、管理画面でもらったタグ（HTML）を `site.json` の `ads.custom_html` に入れる
       （`"provider": "custom"`、`custom_name` にサービス名、`custom_policy_url` にそのサービスの説明ページ）
    2. `ads.txt` に書く行を指定された場合は `ads.ads_txt` に入れる
2. **Google AdSense**（審査に数日〜数週間かかり、ゲームだけのサイトは通りにくい）
    1. `ads.adsense_client` にパブリッシャー ID を入れてマージする（`provider` は `none` のまま。審査用のタグと `ads.txt` だけが出る）
    2. AdSense の「サイト」に **親ドメイン（`hayaa.jp`）** を追加する（次の節）
    3. 審査に通ったら広告ユニットを作り、`adsense_slots` に ID を入れて `"provider": "adsense"` にする

### 親ドメイン（hayaa.jp）について

AdSense は、サブドメイン（`games.hayaa.jp`）だけを登録することができない。審査も `ads.txt` の確認も、
親ドメイン（`hayaa.jp`）に対して行われる。ほかの広告サービスでも、`ads.txt` は親ドメインのものが読まれる。そのため、次のどちらかが必要になる。

- `hayaa.jp` ですでに何かを公開している場合: そのサイトの `/ads.txt` に、`https://games.hayaa.jp/ads.txt` と同じ行を置く
- `hayaa.jp` で何も公開していない場合: `cfn/root/root-apex-redirect` をデプロイして、`hayaa.jp` へのアクセスをすべて
  `games.hayaa.jp` に転送する（`/ads.txt` も転送される。親ドメインの中での転送は認められている）

```sh
# root アカウントで実行する（GitHub Actions の対象外）。cfn_params/param_common.json の ParentHostedZoneId に hayaa.jp のホストゾーン ID を書いておく
cd cfn/root/root-apex-redirect
./deploy.sh dev
```

`hayaa.jp` をほかの用途に使う予定がある場合は、このスタックをデプロイせず、そちらのサイトに `ads.txt` を置くこと。

## 回数の計測

外部の解析サービスは使っていない。ゲームの中の出来事が起きたときに、
このサイト自身の 1x1 の画像（`/games/<game>/t/<event>.gif`）を読み込み、その回数を数える。Cookie は使わない。

| event | 数えるもの |
| --- | --- |
| `start` / `retry` | 遊び始めた回数（ページを開いて最初の 1 回 / 2 回目以降）。合計が遊ばれた回数 |
| `end` | 最後まで遊んだ回数 |
| `share-x` / `share-image` / `share-copy` / `share-save` | X でポスト / 画像でシェア / 文をコピー / 画像を保存 が押された回数 |

- AWS コンソールの CloudFront の「人気オブジェクト（Popular Objects）」のレポートで、画像ごとのリクエスト数が見られる
  （例: `/games/<game>/t/start.gif` のリクエスト数 = 遊び始めた回数）。過去 60 日までの期間を指定でき、リクエストの多い上位 50 件が出る
- ページそのもの（HTML）のリクエスト数は、遊ばれた回数より多く出る（X のアプリが、リンクを押される前にページを先読みするため）。
  回数は、この画像のほうで数える
- 投稿に載せる URL に `?ref=…` を付けると、その値も画像の読み込みに付く（どこから来た人かを、ログを有効にしたときに分けられる）

## 料金の目安

| 項目 | 料金 |
| --- | --- |
| CloudFront | 毎月 1 TB の転送と 1,000 万リクエストまで無料。超えた分は日本向けで 1 GB あたり 0.114 ドル、1 万リクエストあたり 0.012 ドル |
| S3 | 数 MB しか置かないので、ほぼ 0 |
| 証明書（ACM）、Route 53 のレコード | 追加の料金なし（ホストゾーンは `game-dns` のものを使う） |
| DNS の問い合わせ（`game-dns`） | サイトのホスト名は `game-dns` のゾーンにあるので、サイトへのアクセスが増えると、問い合わせの記録（CloudWatch Logs）と、ゲームサーバー起動用の Lambda の呼び出し、Route 53 の問い合わせ料金（CloudFront 向けの A / AAAA 以外）も増える。目安は 100 万回の問い合わせで 0.5 ドルほど（問い合わせの数は、遊んだ人数ではなく、DNS サーバーの数と時間で決まる）。定額プランの対象外 |

- ゲーム 1 回の読み込みが 100 KB・3 リクエスト程度なら、月 300 万回遊ばれても無料の範囲に収まる
- 従量課金には上限が無い。大きく広まった（または攻撃を受けた）ときに請求を固定したい場合は、CloudFront の定額プランに切り替える
  - 月 15 ドルの Pro は 1,000 万リクエストまで、月 200 ドルの Business は 1 億 2,500 万リクエストまで。超えても追加料金は出ない
    （長く超え続けると、配信が遅くなることがある）。月 0 ドルの Free は 100 万リクエストまでで、従量課金の無料枠（1,000 万）より少ない
  - 切り替えは AWS コンソールの CloudFront の画面から行い、すぐに反映される。やめるときは、その月の終わりに反映される
  - 定額プランでは AWS WAF の Web ACL が必須になる。コンソールで付いた Web ACL の ARN を
    `cfn_params/param_common.json` の `WebAclArn` に書いておくこと（書かずにデプロイすると、Web ACL が外れてしまう）
  - 定額プランでは使えない設定がある（配信する拠点の限定や、独自のレスポンスヘッダーポリシーが拒否されたという報告がある）。
    このテンプレートは、全拠点で配信し、AWS 管理のポリシーだけを使う形にしてある。切り替え時にエラーが出たら、その内容に従うこと
  - 1 つのプランで使えるのは 1 つのディストリビューション。AWS の無料利用枠のアカウントでは定額プランを使えない
