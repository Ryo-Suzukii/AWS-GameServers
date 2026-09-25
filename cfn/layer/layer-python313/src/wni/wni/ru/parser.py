def get_ru_header(header: bytes) -> dict[str, str]:
    ret: dict[str, str] = {}
    for el in header.decode("utf-8").splitlines():
        if "=" not in el:
            continue

        [key, val] = el.split("=", 1)
        ret[key] = val

    return ret
