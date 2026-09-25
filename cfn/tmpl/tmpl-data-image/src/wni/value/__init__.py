from decouple import config


def get_env[T](key: str, cast: type[T], default: T | None = None) -> T:
    return config(key, cast=cast, default=default)  # type: ignore[reportReturnType]
