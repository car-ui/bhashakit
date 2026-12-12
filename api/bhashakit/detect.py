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
    lower_name = filename.lower()
    if lower_name.endswith((".xlf", ".xliff")) or "<xliff" in stripped[:400].lower():
        return "xliff"
    if lower_name.endswith(".xml") or stripped.startswith("<?xml") or stripped.startswith("<resources"):
        return "android"

    try:
        parsed = json.loads(cleaned)
    except json.JSONDecodeError as exc:
        raise UnsupportedFormat("Only JSON, Flutter .arb, Android strings.xml, and XLIFF (.xlf/.xliff) are supported") from exc

    if isinstance(parsed, dict):
        if lower_name.endswith(".arb") or "@@locale" in parsed:
            return "arb"
        return "json"
    raise UnsupportedFormat("Only JSON, Flutter .arb, Android strings.xml, and XLIFF (.xlf/.xliff) are supported")
