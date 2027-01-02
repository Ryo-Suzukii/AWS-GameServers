# Deploy Procedure

各スタックの具体的な手順は [game.md](./game.md) を参照。ここでは共通の設定をまとめる。

## Preparation

```shell
brew install awscli aws-sam-cli jq
```

> [!NOTE]
> デプロイだけであれば、Docker は不要。

## CLI 設定

### SSO 設定

`~/.aws/config` に下記内容を追加する。プロファイル名は `<ProfilePrefix>_<dev|stg|prd>` の形にする（root アカウントだけは `root` 固定）。

```ini
[sso-session <セッション名>]
sso_start_url = <IAM Identity Center の開始 URL>
sso_region = <IAM Identity Center のリージョン>
sso_registration_scopes = sso:account:access

[profile games_dev]
sso_session = <セッション名>
sso_account_id = <games アカウントの ID>
sso_role_name = <Role Name>
region = ap-northeast-1
output = json

[profile games_prd]
sso_session = <セッション名>
sso_account_id = <games アカウントの ID>
sso_role_name = <Role Name>
region = ap-northeast-1
output = json

[profile root]
sso_session = <セッション名>
sso_account_id = <root アカウントの ID>
sso_role_name = <Role Name>
region = ap-northeast-1
output = json
```

## パラメータ定義

`env_params/env.json` に全スタック共通の値を設定する。

```jsonc
{
  "Exports": {
    "Planning": "ryo-suzuki",     // EnvironmentPrefix に使われる
    "Project": "gameservers",     // スタック名の接頭辞（<env>-gameservers-<AppName>。prd は接頭辞なし）
    "ProfilePrefix": "games",     // AWS プロファイル名の接頭辞
    "DeployRegion": "ap-northeast-1"
  },
  "Parameters": {
    "Region": "ane1"
  },
  "Tags": {
    "Cost": "gameservers"
  }
}
```

スタックごとの値は各ディレクトリの `cfn_params/param_common.json` と `cfn_params/param_<env>.json` に書く（後者が優先）。

```shell
cd /path/to/cfn/<category>/<name>
./deploy.sh (dev|stg|prd)
./deploy.sh (dev|stg|prd) --force   # 変更がなくても Version パラメータを変えて再デプロイ
```

## CloudFormation のデプロイ先

| Category | Name                | Account | Region |
| -------- | ------------------- | ------- | ------ |
| game     | game-network        | games   | ane1   |
| game     | game-dns            | games   | use1   |
| game     | game-console        | games   | use1   |
| game     | game-site           | games   | use1   |
| game     | game-terraria       | games   | ane1   |
| infra    | infra-github        | games   | ane1   |
| root     | root-dns-delegation | root    | ane1   |
| root     | root-apex-redirect  | root    | use1   |
