# AWS-GameServers

使うときだけ起動し、誰もいなくなったら自動停止するゲームサーバーを AWS 上に CloudFormation で構築する。

## Directory Structure

```txt
.
├── cfn
│   ├── game
│   │   ├── game-console                           ... 起動状況とログを見るWebコンソール(us-east-1)
│   │   ├── game-dns                               ... ゲーム用ホストゾーン/DNS問い合わせによる自動起動(us-east-1)
│   │   ├── game-network                           ... ゲーム用VPC
│   │   ├── game-site                              ... ブラウザゲームを公開する静的サイト(us-east-1)
│   │   └── game-terraria                          ... ゲームサーバー(Terraria)
│   ├── infra
│   │   └── infra-github                           ... GitHub Actions用デプロイロール(OIDC)
│   └── root
│       ├── root-apex-redirect                     ... 親ドメインからゲームのサイトへの転送(rootアカウント/任意)
│       └── root-dns-delegation                    ... 親ドメインからゲーム用サブドメインへのNS委任(rootアカウント)
├── doc
│   ├── console.md                                 ... Webコンソールの構成・セットアップ
│   ├── deploy.md                                  ... デプロイの共通設定
│   ├── game.md                                    ... ゲームサーバーの構成・デプロイ手順
│   ├── site-auto-door.md                          ... ゲーム「自動ドア（手動）」のルール・判定・確かめ方
│   ├── site-launch.md                             ... ゲームの公開と告知の手引き
│   ├── site-research.md                           ... ブラウザゲームの流行の調査メモ
│   └── site.md                                    ... ブラウザゲームのサイトの構成・ゲームの追加・広告
├── env_params
│   ├── env.json                                   ... 共通パラメータ
│   └── env_common.sh                              ... 共通シェル
├── template
│   └── game
│       └── game-server.yaml                       ... ゲームサーバー共通テンプレート
├── .github
│   └── workflows
│       └── deploy.yml                             ... main へのマージで自動デプロイ
├── .gitignore
├── pyproject.toml                                 ... Ruff設定
└── README.md
```

## [Deploy Procedure](./doc/deploy.md)

## [Game Server](./doc/game.md)

## [Game Console](./doc/console.md)

## [Game Site](./doc/site.md)

main ブランチへのマージ時に `.github/workflows/deploy.yml` がゲーム用スタックを自動デプロイする。設定手順は [Game Server](./doc/game.md#自動デプロイgithub-actions) を参照。
