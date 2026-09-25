from collections.abc import Callable
from typing import Any

from aws_lambda_powertools.logging import Logger
from aws_lambda_powertools.middleware_factory import lambda_handler_decorator
from aws_lambda_powertools.utilities.typing import LambdaContext

logger = Logger(child=True)


@lambda_handler_decorator
def basic_handler[T](
    handler: Callable[[T, LambdaContext], Any],
    event: T,
    context: LambdaContext,
    error_handler: Callable[[Exception], Any] | None = None,
) -> Any:
    try:
        return handler(event, context)
    except Exception as e:
        if error_handler is not None:
            return error_handler(e)

        logger.exception("Internal Server Error")
        raise
