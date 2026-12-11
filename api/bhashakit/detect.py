import json


class UnsupportedFormat(Exception):
    pass


MAX_CONTENT_BYTES = 1_000_000


def strip_bom(content: str) -> str:
    return content.lstrip("\ufeff")


def detect_format(filename: str, content: str) -> str:
    cleaned = strip_bom(content)
    if len(cleaned.encode("utf-8")) > MAX_CONTENT_BYTES:
        raise UnsupportedFormat("File exceeds 1,000,000 bytes limit")

    stripped = cleaned.lstrip()
    if filename.lower().endswith(".xml") or stripped.startswith("<?xml") or stripped.startswith("<resources"):
        return "android"

    try:
        parsed = json.loads(cleaned)
    except json.JSONDecodeError as exc:
        raise UnsupportedFormat("Only JSON locale files and Android strings.xml are supported") from exc

    if isinstance(parsed, dict):
        return "json"
    raise UnsupportedFormat("Only JSON locale files and Android strings.xml are supported")
