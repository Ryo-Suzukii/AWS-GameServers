# NCPD-Template

[NCPD 標準 AWS テンプレート群](https://github.com/weathernews/NCPD-Gallery)に含まれる、必要最小限なテンプレート。

## Directory Structure

```txt
.
├── cfn
│   ├── account
│   │   └── account-config                         ... アカウント共通設定
│   ├── alert
│   │   ├── alert-chatbot                          ... Chatbot
│   │   ├── alert-slack                            ... Slack通知(CloudWatch Logs)
│   │   └── alert-topic                            ... Slack通知(CloudWatch Alarm)
│   ├── game
│   │   ├── game-dns                               ... ゲーム用ホストゾーン/DNS問い合わせによる自動起動(us-east-1)
│   │   ├── game-minecraft                         ... ゲームサーバー(Minecraft)
│   │   └── game-network                           ... ゲーム用VPC
│   ├── infra
│   │   ├── infra-buckup                           ... バックアップ
│   │   ├── infra-cicd                             ... CI-CD
│   │   ├── infra-resource                         ... 外部認証情報
│   │   └── infra-security                         ... 共通IAM/セキュリティグループ
│   ├── layer
│   │   └── layer-python313                        ... Lambda Layer(Python 3.13)
│   ├── store
│   │   └── store-data                             ... データDB
│   └── tmpl                                       ... サンプル
├── doc
│   ├── deploy.md                                  ... デプロイ手順書
│   └── game.md                                    ... ゲームサーバーの構成・デプロイ手順
├── env_params
│   ├── env.json                                   ... 共通パラメータ
│   └── env_common.sh                              ... 共通シェル
├── template
│   ├── game
│   │   └── game-server.yaml                       ... ゲームサーバー共通テンプレート
│   ├── architectures
│   │   └── arm64
│   │       ├── lambda
│   │       │   └── pipeline_python3.13.yaml       ... Lambda(Python 3.13)用CodePipelineテンプレート
│   │       └── std3.0
│   │           ├── pipeline_html.yaml             ... HTML用CodePipelineテンプレート
│   │           ├── pipeline_lambda_container.yaml ... Lambda(Container)用CodePipelineテンプレート
│   │           └── pipeline_lambda.yaml           ... Lambda用CodePipelineテンプレート
│   └── runtimes
│       ├── html
│       │   └── buildspec_html.yaml                ... HTML用CodeBuildテンプレート
│       ├── lambda
│       │   └── buildspec_lambda.yaml              ... Lambda用CodeBuildテンプレート
│       └── python3.13
│           ├── buildspec_lambda_container.yaml    ... Lambda(Container)用CodeBuildテンプレート
│           └── buildspec_lambda.yaml              ... Lambda(Python 3.13)用CodeBuildテンプレート
├── .gitignore
├── biome.json                                     ... Biome設定ファイル
├── pyproject.toml                                 ... Pythonプロジェクト設定ファイル
└── README.md
```

## [Deploy Procedure](./doc/deploy.md)

## [Game Server](./doc/game.md)

## Reference

.github/workflows にある GitHub Actions を利用するには追加の設定が必要なので、利用する場合は下記を参照。
利用しない場合は workflow のファイルを削除するように。

- [NCPD-GitHub-Actions](https://github.com/weathernews/NCPD-GitHub-Actions)
- [NCPD-GitHub-Actions-Close-Issues](https://github.com/weathernews/NCPD-GitHub-Actions-Close-Issues)
- [NCPD-GitHub-Actions-Make-Release](https://github.com/weathernews/NCPD-GitHub-Actions-Make-Release)
- [NCPD-GitHub-Actions-Update-Develop-Branches](https://github.com/weathernews/NCPD-GitHub-Actions-Update-Develop-Branches)

NCPD-Template の概要については NCPD の[研修資料](https://github.com/weathernews/NCPD-PW-Training/tree/main/PW40/post-assignment/ncpd-template)も参照。

また、最新のリリースをウォッチしたい場合は [#ncpd-github-release](https://weathernews.slack.com/archives/C08T35V5TGF) へ。
