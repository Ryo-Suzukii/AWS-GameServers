# Game Server

使うときだけ起動し、誰もいなくなったら自動停止するゲームサーバー。
ゲーム本体はコンテナで動かすため、イメージ・ポート・環境変数を差し替えれば別のゲームにも対応できる。

## 構成

```txt
                         ┌──────────────── us-east-1 (game-dns) ────────────────┐
[プレイヤー]              │ Route 53 ホストゾーン (games.hayaa.jp)                │
   │ ① mc.games.hayaa.jp を名前解決   ─▶ クエリログ ─▶ CloudWatch Logs ─▶ Wake Lambda
   │                     └──────────────────────────────────────────────┬───────┘
   │                                                                     │ ② 停止中なら StartInstances
   │                     ┌──────────── ap-northeast-1 (game-<ゲーム名>) ─▼───────┐
   │                     │ EC2 (パブリックサブネット / NAT なし)                  │
   └──③ 再接続 ─────────▶│   └ docker: ゲームサーバーコンテナ                    │
                         │   └ データ用 EBS (/data)  ─ DLM で日次スナップショット │
                         │ EventBridge (running/stopping) ─▶ DNS Lambda           │
                         │   └ A レコードをパブリック IP ⇔ 127.0.0.1 に書き換え   │
                         │ CloudWatch Alarm (受信パケットが少ない状態が 30 分) ─▶ 停止│
                         └────────────────────────────────────────────────────────┘
```

| Category | Name               | Account | Region | 内容                                                           |
| -------- | ------------------ | ------- | ------ | -------------------------------------------------------------- |
| root     | root-dns-delegation| root    | ane1   | 親ドメイン `hayaa.jp` から `games.hayaa.jp` への NS 委任        |
| game     | game-network       | games   | ane1   | VPC / パブリックサブネット / IGW（全ゲーム共通）               |
| game     | game-dns           | games   | use1   | ホストゾーン / クエリログ / Wake Lambda（全ゲーム共通）        |
| game     | game-<ゲーム名>    | games   | ane1   | EC2 / EBS / SG / DNS 更新 / 自動停止 / バックアップ（1 ゲーム 1 スタック） |

ゲームごとのスタックは共通テンプレート [`template/game/game-server.yaml`](../template/game/game-server.yaml) をシンボリックリンクで参照し、差分は `cfn_params/param_common.json` だけで表現する。

### 起動の流れ（Wake on DNS）

1. 停止中の A レコードは `127.0.0.1` を返すので、最初の接続はすぐに失敗する
2. その名前解決がクエリログ経由で Wake Lambda に届き、インスタンスが起動する
3. 起動すると DNS Lambda が A レコードをパブリック IP に書き換える（TTL 30 秒）
4. **1〜2 分ほど待ってから再接続すると入れる**

> [!NOTE]
> 最初の接続でそのまま入ることはできない。接続を保持したまま起動を待つには常時稼働のプロキシが必要で、
> 月額が増えるうえに、ゲームごとのプロトコル対応も必要になる（UDP のゲームでは実質不可能）。
> この構成は TCP/UDP やゲームの種類を問わず、常時稼働するリソースなしで動く方式を採っている。

- 一部の DNS リゾルバーは TTL を無視して長めにキャッシュするため、反映が遅れることがある
- 名前解決だけで起動するので、第三者が偶然問い合わせても起動する。その場合も 30 分後に自動停止する（1 回あたり数円程度）

## デプロイ

ドメインは 2 つの AWS アカウントにまたがる。

- **root** アカウント: 親ドメイン `hayaa.jp` のホストゾーン（既存）。`games.hayaa.jp` の NS 委任だけを置く
- **games** アカウント: `games.hayaa.jp` のホストゾーンと、ゲームサーバー一式。各ゲームは `<Hostname>.games.hayaa.jp`

### 0. AWS プロファイル

`~/.aws/config` に 2 つのプロファイルを用意する（[deploy.md](./deploy.md) の SSO 設定を参照）。

| Profile     | Account | 用途                                                                          |
| ----------- | ------- | ----------------------------------------------------------------------------- |
| `games_prd` | games   | `env_params/env.json` の `ProfilePrefix`（`games`）から決まる。下記以外すべて |
| `root`      | root    | `root-dns-delegation` だけ（`param_common.json` の `Exports.Profile` で固定。環境の接尾辞は付かない） |

プロファイル名を変える場合は `env_params/env.json` の `ProfilePrefix` と、`cfn/root/root-dns-delegation/cfn_params/param_common.json` の `Profile` を合わせる。

### 1. ネットワーク（games）

```shell
cd /path/to/cfn/game/game-network
./deploy.sh prd
```

### 2. サブドメインのホストゾーン（games / us-east-1）

`cfn/game/game-dns/cfn_params/param_common.json` の `ZoneName`（`games.hayaa.jp`）を確認してデプロイする。

```shell
cd /path/to/cfn/game/game-dns
./deploy.sh prd   # us-east-1 に固定されているのでリージョン指定は不要
```

出力 `NameServers`（カンマ区切り 4 つ）を控える。

```shell
aws cloudformation describe-stacks --stack-name <EnvironmentName>-game-dns --region us-east-1 --profile games_prd \
  --query "Stacks[0].Outputs[?OutputKey=='NameServers'].OutputValue" --output text
```

### 3. NS 委任（root）

`cfn/root/root-dns-delegation/cfn_params/param_common.json` の `NameServers` を手順 2 の値に置き換えてデプロイする。

```shell
cd /path/to/cfn/root/root-dns-delegation
./deploy.sh prd
```

`dig NS games.hayaa.jp` で games アカウントのネームサーバーが返れば完了。
`games.hayaa.jp` のホストゾーンを作り直すとネームサーバーが変わるので、その場合は手順 3 もやり直す。

### 4. ゲームサーバー（games）

`cfn/game/game-minecraft/cfn_params/param_common.json` の `ZoneName` と `Hostname` を確認してデプロイする。
ホストゾーンは名前で参照するので、ID の指定は不要。

```shell
cd /path/to/cfn/game/game-minecraft
./deploy.sh prd
```

> [!IMPORTANT]
> 初回デプロイ時はインスタンスの起動が DNS 更新の仕組みより先に終わるため、A レコードは `127.0.0.1` のままになる。
> この間にワールド生成が進み、無通信で 30 分後に自動停止する。その後は `mc.games.hayaa.jp` への接続で起動する。
> すぐに使いたい場合は、一度手動で停止してから接続する。

## 自動デプロイ（GitHub Actions）

main ブランチにマージされると [`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml) が games アカウントに
`game-network` → `game-dns` → `game-*`（ゲームサーバー全て）の順にデプロイする。変更の無いスタックはスキップされる。
root アカウントの `root-dns-delegation` と `infra-github` は対象外で、変更時は手動でデプロイする。

初回のみ、以下を手動で行う。

1. 上の「デプロイ」の手順 1〜3 を済ませておく（NS 委任は root アカウントなのでワークフローからはできない）
2. games アカウントにデプロイ用ロールを作成する

   ```shell
   cd /path/to/cfn/infra/infra-github
   ./deploy.sh prd
   ```

   - アカウントに GitHub の OIDC プロバイダが既にある場合は `CreateOidcProvider` を `false` にする
   - `GitHubOwnerId` / `GitHubRepositoryId` は GitHub の数値 ID。OIDC トークンの `sub` が `repo:<owner>@<id>/<repo>@<id>:...` の形式で届くため、信頼ポリシーに使う
   - ロールは `main` ブランチのワークフローからのみ引き受けられる。権限は PowerUserAccess と、ゲーム用スタックのロールに限定した IAM 操作
   - `infra-github` 自体はワークフローからは更新しない（自分の権限を書き換えられないようにするため）

3. GitHub リポジトリの Settings → Secrets and variables → Actions → Variables に登録する

   | Name                 | Value                                         |
   | -------------------- | --------------------------------------------- |
   | `AWS_DEPLOY_ROLE_ARN`| 手順 2 の出力 `DeployRoleArn`                 |
   | `DEPLOY_ENVIRONMENT` | 省略時 `prd`。`dev` / `stg` にする場合に設定 |

> [!NOTE]
> AMI は最新の Amazon Linux 2023 を参照しているため、新しい AMI が出た後のデプロイではインスタンスが置換される
> （ワールドデータは引き継がれる）。置換後のインスタンスは起動状態になり、無通信なら 30 分後に停止する。

## ゲームを追加する

```shell
cd /path/to/cfn/game
cp -a game-minecraft game-<ゲーム名>   # template.yaml はシンボリックリンクのまま
vi game-<ゲーム名>/cfn_params/param_common.json
cd game-<ゲーム名> && ./deploy.sh (dev|stg|prd)
```

| Key                  | 説明                                                                                   |
| -------------------- | -------------------------------------------------------------------------------------- |
| Hostname             | 接続先は `<Hostname>.<ZoneName>`。ゲームごとに変える                                   |
| InstanceType         | Graviton（`t4g` / `m7g`）が最安。x86 専用のゲームは `t3a` / `m6a` など                 |
| ImageId              | x86 の場合は `/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-x86_64`   |
| DataVolumeSize       | ワールドデータ + コンテナイメージ（GiB）                                               |
| GameImage            | ゲームサーバーのコンテナイメージ                                                       |
| GameEnv              | コンテナの環境変数（`;` 区切り、値に空白と `;` は使えない。`OPS=a,b` のようにカンマは使える） |
| GameDataPath         | コンテナ内のデータディレクトリ                                                         |
| GameConsoleFifo / GameStopCommand | 停止前にコンソール用パイプへ送るコマンド。SIGTERM でワールドを保存しないイメージ用（例 Terraria: `/tmp/terraria.stdin` と `exit`）。空ならそのまま停止 |
| GameStatsFiles       | game-console の統計表示用に S3 へ定期コピーするファイルのパターン（例 Terraria: `*.wld`）。空ならコピーしない |
| GamePortFrom / To    | 公開ポートの範囲                                                                       |
| GameProtocol         | `tcp` / `udp` / `both`                                                                 |
| IdlePacketsThreshold | 5 分間の受信パケット数がこれ未満なら無通信とみなす（既定 1500）                        |
| IdleEvaluationPeriods| 無通信が何回（× 5 分）続いたら停止するか（既定 6 = 30 分）                             |
| BackupRetainCount    | スナップショットの保持世代（既定 7）                                                   |

主なゲームの設定例（Minecraft 以外は未検証。イメージのドキュメントでポートや必要メモリを確認すること）

| ゲーム            | GameImage                            | Port                | Arch   | GameDataPath | 目安          |
| ----------------- | ------------------------------------ | ------------------- | ------ | ------------ | ------------- |
| Minecraft Java    | `itzg/minecraft-server:java25`       | 25565/tcp           | arm64  | `/data`      | t4g.medium    |
| Terraria          | `diyagi/terraria-server-docker`      | 7777/tcp            | x86_64 | `/home/terraria/worlds` | t3a.medium |
| Minecraft Bedrock | `itzg/minecraft-bedrock-server`      | 19132/udp           | x86_64 | `/data`      | t3a.medium    |
| Valheim           | `lloesche/valheim-server`            | 2456-2457/udp       | x86_64 | `/config`    | t3a.large     |
| Palworld          | `thijsvanloef/palworld-server-docker`| 8211/udp            | x86_64 | `/palworld`  | 16GB 以上     |

### Minecraft のバージョン

`game-minecraft` は Java 版 **Paper 26.2**（Paper の最新安定版）に固定している（`GameEnv` の `TYPE=PAPER;VERSION=26.2`）。
26.x は Java 25 が必要なので、イメージも `itzg/minecraft-server:java25` に固定している。

- クライアントはランチャーで 26.2 を選ぶ（新しいバージョンが出ても、サーバーは勝手には上がらない）
- バージョンを上げる場合は `VERSION` を変える（例: Paper 26.3 が安定版になったら `VERSION=26.3`）。
  上げたワールドは下げられないので、事前にスナップショットがあることを確認する

### Terraria

`game-terraria` は `terraria.games.hayaa.jp:7777` で接続する（Steam 版 PC の「IP で参加」にホスト名を入れる）。

- バージョン: `VERSION=latest` で、起動のたびに公式 API から最新のサーバーを取得する。Steam のクライアントは自動更新されるので、常に合う
- ワールド: `hayaa`（中サイズ、難易度クラシック。`AUTOCREATE=2;DIFFICULTY=0`）。初回起動時に自動生成される
- 停止時は `GameConsoleFifo` / `GameStopCommand` で `exit` を送り、ワールドを保存してから止める（このイメージは SIGTERM では保存しない）
- x86 のインスタンス（t3a.medium）にしている。Terraria 公式の Linux サーバーをそのまま動かせるため
- パスワード: このリポジトリは公開されているので、パスワードはパラメーターファイルに書かない。
  暗号化した SSM パラメーター（SecureString）`/<EnvironmentName>/game-terraria/secret-env` に env-file 形式で入れておくと、
  起動時に `GameEnv` の後ろへ追加される（無ければ何もしない）。変更は次回起動時に反映される

  ```shell
  aws ssm put-parameter --profile games_dev --region ap-northeast-1 --type SecureString --overwrite \
    --name /dev-gameservers/game-terraria/secret-env --value 'PASSWORD=<パスワード>'
  ```

  - この SSM パラメーターは CloudFormation の管理外（SecureString は CloudFormation で作れないため）。スタックを消しても残る
  - 他のゲームでも同じ仕組みで使える（`/<EnvironmentName>/<AppName>/secret-env`）

### OP とホワイトリスト

`GameEnv` の `OPS`（OP 権限）と `WHITELIST`（入れるプレイヤー）に、Minecraft のプレイヤー名をカンマ区切りで書く。

```text
OPS=Hayaaaa;ENABLE_WHITELIST=TRUE;ENFORCE_WHITELIST=TRUE;WHITELIST=Hayaaaa,friend1,friend2
```

- ホワイトリストに無いプレイヤーは、サーバーが起動していても入れない（起動そのものは防げない。停止は 30 分無通信で自動）
- 変更は次回の起動時に反映される。すぐ反映したい場合は起動中にゲーム内で `/whitelist add <名前>` を使う

## 運用

- 起動状況とログの確認: [Game Console](./console.md)（`https://console.games.hayaa.jp`）で見られる。起動・停止もできる
- サーバーへのログイン: SSH は開けていない。Session Manager を使う

  ```shell
  aws ssm start-session --target <InstanceId> --profile <profile>
  sudo journalctl -u game -f        # ゲームのログ
  sudo systemctl restart game       # 再起動（イメージの更新もここで行われる）
  ```

- 設定変更: `GameImage` / `GameEnv` は SSM パラメータに入っており、次回起動時（または `systemctl restart game`）に反映される。
  インスタンスは置換されない
- ワールドデータ: データ用 EBS の `/data/game`。インスタンスが置換されてもボリュームは引き継がれ、
  スタックを削除した場合もスナップショットが残る
- 自動停止の調整: 停止しない、またはプレイ中に止まる場合は、CloudWatch で `NetworkPacketsIn` の実測値を見て
  `IdlePacketsThreshold` を調整する
- スタックの削除: **インスタンスを停止してから**削除する（A レコードの値が CloudFormation の管理値に戻っている必要があるため）

## 料金の目安（東京、Minecraft / t4g.medium、1 日 4 時間 = 月 120 時間）

| 項目                            | 月額      |
| ------------------------------- | --------- |
| EC2 t4g.medium オンデマンド     | 約 5.2 ドル |
| パブリック IPv4（起動中のみ）   | 約 0.6 ドル |
| EBS gp3 18GiB（ルート 8 + データ 10） | 約 1.7 ドル |
| スナップショット（増分）        | 約 0.3 ドル |
| Route 53 ホストゾーン           | 0.5 ドル  |
| Lambda / CloudWatch / クエリログ | ほぼ 0   |
| **合計**                        | **約 8 ドル** |

- NAT Gateway / ロードバランサー / Elastic IP は使っていない（使うと月 20〜45 ドル増える）
- t4g は CPU クレジットが無制限モードで、ベースラインを長時間超えると追加課金がある
- スポットインスタンスは採用していない。停止・起動できる永続スポットリクエストは、CloudFormation でインスタンスを
  置換・削除したときにリクエストが残って再起動する問題がある。自動停止で稼働時間が短いため、節約できる額も月 3 ドル程度にとどまる
