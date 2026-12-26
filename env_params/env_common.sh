#!/bin/bash

####################################################################################################
# Deploy
####################################################################################################
function check_and_set_env() {
    check_params "$@"

    GENVS='{}'

    local _JSON
    _JSON=$(jq . -c "$INFRA_BASE"/env_params/env.json)

    local _PROJECT
    _PROJECT=$(jq -nr --argjson json "$_JSON" '$json | .Exports.Project')
    _JSON=$(jq -cn --argjson json "$_JSON" --arg project "$_PROJECT" '$json | .Exports.Infra=$project')
    _JSON=$(jq -c --argjson json "$_JSON" '$json * .' "$PROJECT_BASE"/env_params/env.json)

    if [ -f "$ParamPathPrefix"/param_common.json ]; then
        _JSON=$(jq -c --argjson json "$_JSON" '$json * .' "$ParamPathPrefix"/param_common.json)
    fi
    set_env "$(jq -c --argjson json "$_JSON" '$json * .' "$ParamPathPrefix"/param_"$ParamEnvironment".json)"

    if [ -z "$(jq -nr --argjson env "$GENVS" '$env | .Exports.Planning // empty')" ]; then
        echo undefined Planning
        exit 1
    fi

    if [ -z "$(jq -nr --argjson env "$GENVS" '$env | .Exports.Project // empty')" ]; then
        echo undefined Project
        exit 1
    fi

    local _BASE
    _BASE='{
        "Exports": {"Profile": "'${ProfilePrefix:?}$ParamSuffixEnvironment'"},
        "Parameters": {
            "EnvironmentPrefix": "'$ParamPrefixEnvironment${Planning:?}'",
            "EnvironmentName": "'$ParamPrefixEnvironment${Project:?}'",
            "InfraName": "'$ParamPrefixEnvironment${Infra:?}'",
            "CategoryName": "'$(get_category_name)'",
            "AppName": "'$(get_app_name)'"
        }
    }'
    set_env "$(echo "$_BASE" | jq -c --argjson env "$GENVS" '. * $env')"
}

function deploy() {
    if [ "$ParamForceDeploy" == true ]; then
        add_env '{"Parameters":{"Version":"'"$(get_random_str)"'"}}'
    fi

    echo "$GENVS" | jq

    local _PARAMS
    _PARAMS=$(convert_env_str "$GENVS" Parameters)
    local _TAGS
    _TAGS=$(convert_env_str "$GENVS" Tags)

    # Lambda のコード（src）を持つスタックは、SAM が管理する S3 バケット経由でアップロードする
    local _S3_ARGS=()
    if [ -d src ]; then
        _S3_ARGS=(--resolve-s3)
    fi

    sam deploy \
        --stack-name "${EnvironmentName:?}"-"${AppName:?}" \
        --capabilities CAPABILITY_NAMED_IAM \
        --no-fail-on-empty-changeset \
        "${_S3_ARGS[@]}" \
        --parameter-overrides "$_PARAMS" \
        --region "${DeployRegion:?}" \
        --profile "${Profile:?}" \
        --tags "$_TAGS"
}

####################################################################################################
# Utility
####################################################################################################
function get_cfn_export() {
    local _EXPORT
    _EXPORT=$(aws cloudformation list-exports \
        --region "${DeployRegion:?}" \
        --profile "${Profile:?}" \
        --query "Exports[?Name=='$1'].Value" \
        --output text)
    if [ -z "$_EXPORT" ]; then
        echo "$1" is not exist.
        exit 1
    fi
    echo "$_EXPORT"
}

function put_ssm() {
    local _ARGS
    _ARGS=$(jq -cn '$ARGS.positional' --args -- "$@")

    local _REGION
    _REGION=$(jq -nr --argjson args "$_ARGS" '$args | .[2] // empty | select(. | startswith("--") | not) // empty')
    if [ -z "$_REGION" ]; then
        _REGION=$DeployRegion
    fi

    local _TYPE="String"
    if [ "$(has_flag "$_ARGS" '"--secure"')" == true ]; then
        _TYPE="SecureString"
    fi

    local _TAGS
    _TAGS=$(convert_env_key_value_str "$GENVS" Tags)

    if [ "$(has_flag "$_ARGS" '"--overwrite"')" == true ]; then
        # shellcheck disable=SC2086
        aws ssm put-parameter \
            --name /"${EnvironmentName:?}"/"${AppName:?}"/"$1" \
            --value "$2" \
            --type "$_TYPE" \
            --region "$_REGION" \
            --profile "${Profile:?}" \
            --overwrite
    else
        # shellcheck disable=SC2086
        aws ssm put-parameter \
            --name /"${EnvironmentName:?}"/"${AppName:?}"/"$1" \
            --value "$2" \
            --type "$_TYPE" \
            --region "$_REGION" \
            --profile "${Profile:?}" \
            --tags $_TAGS
    fi
}

####################################################################################################
# Private
####################################################################################################
function set_env() {
    local _EXPS
    _EXPS=$(convert_env_str "$1" Exports)
    for el in ${_EXPS}; do
        # shellcheck disable=SC2163
        export "$el"
    done

    local _ENVS
    _ENVS=$(convert_env_str "$1" Parameters)
    for el in ${_ENVS}; do
        # shellcheck disable=SC2163
        export "$el"
    done

    add_env "$1"
}

function check_params() {
    if [ $# -lt 1 ]; then
        echo "need EnvironmentName[dev|stg|prd]"
        exit 1
    fi
    ParamEnvironment=$1

    ParamPrefixEnvironment=""
    ParamSuffixEnvironment=""
    if [ "$ParamEnvironment" = "prd" ]; then
        ParamPrefixEnvironment=""
        ParamSuffixEnvironment="_prd"
    elif [ "$ParamEnvironment" = "stg" ]; then
        ParamPrefixEnvironment="stg-"
        ParamSuffixEnvironment="_stg"
    elif [ "$ParamEnvironment" = "dev" ]; then
        ParamPrefixEnvironment="dev-"
        ParamSuffixEnvironment="_dev"
    else
        echo "need EnvironmentName[dev|stg|prd]"
        exit 1
    fi

    local _ARGS
    _ARGS=$(jq -cn '$ARGS.positional' --args -- "$@")

    ParamDirectory=$(jq -nr --argjson args "$_ARGS" '$args | .[1] // empty | select(. | startswith("--") | not) // empty')

    ParamPathPrefix="cfn_params"
    if [ -n "$ParamDirectory" ]; then
        ParamPathPrefix=cfn_params/"$ParamDirectory"
    fi

    if [ ! -f "$ParamPathPrefix"/param_"$ParamEnvironment".json ]; then
        echo no file: "$ParamPathPrefix"/param_"$ParamEnvironment".json
        exit 1
    fi

    ParamForceDeploy=$(has_flag "$_ARGS" '"--force"')
    export ParamForceDeploy
}

function get_category_name() {
    basename "$(dirname "$(
        cd "$(dirname "$0")" || return
        pwd
    )")"
}

function get_app_name() {
    basename "$(
        cd "$(dirname "$0")" || return
        pwd
    )" | sed s/"$Project"-//
}

function convert_env_str() {
    jq -cn --argjson json "$1" '$json | if .'"$2"' then .'"$2"' else {} end' | jq -r 'to_entries | map("\(.key)=\(.value)") | join(" ")'
}

function convert_env_key_value_str() {
    jq -cn --argjson json "$1" '$json | if .'"$2"' then .'"$2"' else {} end' | jq -r 'to_entries | map("Key=\(.key),Value=\(.value)") | join(" ")'
}

function add_env() {
    GENVS=$(jq -cn --argjson env "$GENVS" --argjson json "$1" '$env * $json')
}

function has_flag() {
    jq -nr --argjson args "$1" '$args | if index('"$2"') != null then true else false end'
}

function get_random_str() {
    LC_ALL=C tr -dc 'a-zA-Z0-9' </dev/urandom | fold -w 10 | head -n 1
}
