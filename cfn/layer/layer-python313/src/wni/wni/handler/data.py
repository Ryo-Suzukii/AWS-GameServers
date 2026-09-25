from collections.abc import Callable
from functools import wraps
from typing import Any

from aws_lambda_powertools.logging import Logger
from aws_lambda_powertools.utilities.data_classes.event_bridge_event import (
    EventBridgeEvent,
)
from aws_lambda_powertools.utilities.data_classes.s3_event import (
    S3EventBridgeNotificationEvent,
)
from aws_lambda_powertools.utilities.data_classes.sqs_event import SQSRecord
from pandas import Timedelta, Timestamp

logger = Logger(child=True)
delta = Timedelta(1, "h")


def stock_handler(
    delta: Timedelta | None = delta,
    bucket_name: str = "wni-wfc-stock-ane1",
    error_handler: Callable[[Exception], Any] | None = None,
) -> Callable[[Callable[[str], Any]], Callable[[SQSRecord], Any]]:
    def _parse_date(message: str) -> Timestamp:
        try:
            [_, name] = message.rsplit("/", 1)
            return Timestamp(name.split(".")[0], tz="UTC")
        except Exception:
            return Timestamp(0, tz="UTC")

    def decorator(func: Callable[[str], Any]) -> Callable[[SQSRecord], Any]:
        @wraps(func)
        def wrapper(record: SQSRecord) -> Any:
            try:
                sns = record.decoded_nested_sns_event
                message = f"s3://{bucket_name}/{sns.message}"
                if delta is None:
                    func(message)
                    return None

                date = _parse_date(message)
                timestamp = Timestamp(sns.timestamp)

                if date >= timestamp - delta:
                    return func(message)

            except Exception as e:
                if error_handler is not None:
                    return error_handler(e)

                logger.exception("Internal Server Error")
                raise

            else:
                logger.info({"skip": message})
                return None

        return wrapper

    return decorator


def s3_handler(
    tz: str = "Asia/Tokyo",
    round_fn: Callable[[Timestamp], Timestamp] = lambda x: x,
    error_handler: Callable[[Exception], Any] | None = None,
) -> Callable[[Callable[[str, Timestamp], Any]], Callable[[SQSRecord], Any]]:
    def decorator(func: Callable[[str, Timestamp], Any]) -> Callable[[SQSRecord], Any]:
        @wraps(func)
        def wrapper(record: SQSRecord) -> Any:
            try:
                event = S3EventBridgeNotificationEvent(record.json_body)
                uri = f"s3://{event.detail.bucket.name}/{event.detail.object['key']}"
                time = round_fn(Timestamp(event.time).tz_convert(tz))
                return func(uri, time)
            except Exception as e:
                if error_handler is not None:
                    return error_handler(e)

                logger.exception("Internal Server Error")
                raise

        return wrapper

    return decorator


def schedule_handler(
    tz: str = "Asia/Tokyo",
    round_fn: Callable[[Timestamp], Timestamp] = lambda x: x,
    error_handler: Callable[[Exception], Any] | None = None,
) -> Callable[[Callable[[Timestamp, dict[str, Any]], Any]], Callable[[SQSRecord], Any]]:
    def decorator(func: Callable[[Timestamp, dict[str, Any]], Any]) -> Callable[[SQSRecord], Any]:
        @wraps(func)
        def wrapper(record: SQSRecord) -> Any:
            try:
                event = EventBridgeEvent(record.json_body)
                return func(round_fn(Timestamp(event.time).tz_convert(tz)), event.detail)
            except Exception as e:
                if error_handler is not None:
                    return error_handler(e)

                logger.exception("Internal Server Error")
                raise

        return wrapper

    return decorator
