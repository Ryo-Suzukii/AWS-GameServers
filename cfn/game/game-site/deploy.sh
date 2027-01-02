#!/bin/bash

PROJECT_BASE=$(git rev-parse --show-toplevel)

if [ -z "$INFRA_BASE" ]; then
    INFRA_BASE=$PROJECT_BASE
fi

# shellcheck source=/dev/null
. "$INFRA_BASE"/env_params/env_common.sh

check_and_set_env "$@"

# サイトのファイルを dist/ に組み立てる。失敗したら、スタックにもバケットにも触らない。
# ホスト名は、スタックに渡すもの（環境ごとのパラメータを重ねた結果）と同じものを使う
python3 build.py --domain "${DomainName:?}" || exit 1

deploy || exit 1
publish_site dist
