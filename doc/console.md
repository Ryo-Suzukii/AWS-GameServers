# Game Console

ゲームサーバーの起動状況とログをブラウザで見るためのサイト。`https://console.games.hayaa.jp`

## できること

| 機能 | 閲覧者 | 管理者 |
| --- | --- | --- |
| サーバーの一覧（起動状態 / アドレス / IP / 稼働時間） | ✅ | ✅ |
| ゲームのログ（最新 100〜500 行、5 秒ごとに自動更新、停止中でも見られる） | ✅ | ✅ |
| CPU・メモリ使用率の時系列グラフ（直近 1 / 3 / 12 / 24 時間、1 分ごとに更新） | ✅ | ✅ |
| 停止中のサーバーを起動 | ✅ | ✅ |
| 起動中のサーバーを停止 | - | ✅ |
| 閲覧者の追加・削除 | - | ✅ |

- ログインは Google アカウント。管理者は `cfn/game/game-console/cfn_params/param_common.json` の `AdminEmails`（カンマ区切り）で固定
- 閲覧者は管理者が画面から追加・削除する（DynamoDB に保存）。削除はすぐに反映される
- 登録されていないアカウントは、ログインしても何も見られない

## 構成

```txt
ブラウザ ─▶ console.games.hayaa.jp（Route 53）─▶ CloudFront（ACM 証明書）
                                                   │ OAC で署名（関数 URL は CloudFront からしか呼べない）
                                                   ▼
                                    Lambda 関数 URL（Python、us-east-1）
                                      ├ Google OAuth 2.0（認可コードフロー）＋署名付き Cookie のセッション
                                      ├ DynamoDB: 閲覧者の一覧
                                      ├ EC2（ap-northeast-1）: GameFqdn タグ付きインスタンスの状態取得・起動・停止
                                      └ CloudWatch Logs（ap-northeast-1）: /game/<スタック名> のログ
```

- すべてサーバーレスで、常時起動しているものは無い。個人利用の範囲なら料金はほぼ 0（Lambda / CloudFront / DynamoDB の無料枠内。ログの保存は 14 日）
- CloudFront 用の証明書は us-east-1 にしか置けないため、スタックは `game-dns` と同じ us-east-1 にデプロイする
- CPU・メモリ使用率は、各ゲームサーバーが起動中に 1 分ごとに CloudWatch のカスタムメトリクス（名前空間 `GameServers`）へ送っている。
  EC2 の標準メトリクスにはメモリが無く、CPU も 5 分間隔のため。料金は起動している時間に比例し、
  2 台を月 120 時間ずつ動かして月 0.3〜0.4 ドル程度
- ゲームのログは、各ゲームサーバーがコンテナの出力を CloudWatch Logs（`/game/<スタック名>`）に送っている。
  送信に失敗する場合はログ送信なしで起動する（ゲームは止めない）

## セットアップ（初回のみ）

### 1. デプロイ

main にマージすると GitHub Actions がデプロイする。手動の場合:

```shell
cd /path/to/cfn/game/game-console
./deploy.sh dev
```

初回は証明書の発行と CloudFront の作成で 5〜10 分かかる。

### 2. Google の OAuth クライアントを作る

[Google Cloud Console](https://console.cloud.google.com/) で行う（無料）。

1. プロジェクトを作成（または既存のものを選択）
2. 「API とサービス」→「OAuth 同意画面」を設定する
   - ユーザーの種類: **外部**
   - スコープは追加不要（`openid` と `email` だけを使う）
   - **公開ステータスを「本番環境」にする**。「テスト」のままだと、テストユーザーに登録したアカウントしかログインできない。
     このスコープだけなら Google の審査は不要。誰がサイトを見られるかは、このサイト側の閲覧者リストで決まる
3. 「認証情報」→「認証情報を作成」→「OAuth クライアント ID」
   - アプリケーションの種類: **ウェブ アプリケーション**
   - 承認済みのリダイレクト URI: `https://console.games.hayaa.jp/auth/callback`
4. 表示された **クライアント ID** と **クライアント シークレット** を控える

### 3. クライアント ID とシークレットを AWS に登録する

リポジトリには置かず、暗号化した SSM パラメーター（SecureString）に入れる。**リージョンは us-east-1**。

```shell
aws ssm put-parameter --profile games_dev --region us-east-1 --type SecureString --overwrite \
  --name /dev-gameservers/game-console/google-oauth \
  --value '{"client_id":"<クライアント ID>","client_secret":"<クライアント シークレット>"}'
```

登録するとすぐに使える（再デプロイは不要）。未登録の間、サイトには「セットアップが必要です」と表示される。

### 4. ログインする

`https://console.games.hayaa.jp` を開き、管理者の Google アカウントでログインする。
「閲覧者の管理」に友達の Google アカウントのメールアドレスを追加すると、その人もログインできるようになる。

## 運用メモ

- 管理者を増やす・変える: `AdminEmails` を変更してデプロイする
- 全員を強制ログアウトする: Google のクライアント シークレットを再発行して手順 3 をやり直す（セッションの署名鍵をシークレットから作っているため）
- ログが出ない: ゲームサーバーを一度起動する（ログの送信は、この機能を入れた後の起動分から）
- サイト自体のログ: CloudWatch Logs（us-east-1）の `/aws/lambda/<ConsoleFunction>`。ログイン・起動・停止・閲覧者の変更を記録している
- OAuth の SSM パラメーターと閲覧者のテーブルは、スタックを削除しても残る
