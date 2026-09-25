from __future__ import annotations

from functools import lru_cache
from typing import TYPE_CHECKING, Any

import boto3
from botocore.config import Config

from ..value import get_env  # noqa: TID252

if TYPE_CHECKING:
    from mypy_boto3_s3 import S3ServiceResource
    from mypy_boto3_sqs import SQSServiceResource

config = Config(retries={"mode": "standard"})
region = get_env("AWS_REGION", str, "ap-northeast-1")


@lru_cache
def get_s3_resource(region_name: str = region) -> S3ServiceResource:
    return boto3.resource("s3", region_name=region_name, config=config)  # type: ignore[reportReturnType]


@lru_cache
def get_dynamodb_resource(region_name: str = region) -> Any:
    return boto3.resource("dynamodb", region_name=region_name, config=config)


@lru_cache
def get_sqs_resource(region_name: str = region) -> SQSServiceResource:
    return boto3.resource("sqs", region_name=region_name, config=config)  # type: ignore[reportReturnType]


@lru_cache
def get_sns_resource(region_name: str = region) -> Any:
    return boto3.resource("sns", region_name=region_name, config=config)


@lru_cache
def get_events_client(region_name: str = region) -> Any:
    return boto3.client("events", region_name=region_name, config=config)


@lru_cache
def get_quicksight_client(region_name: str = region) -> Any:
    return boto3.client("quicksight", region_name=region_name, config=config)
