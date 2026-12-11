import re
from typing import Any

ICU_START_RE = re.compile(r"\{\s*(\w+)\s*,\s*(plural|select|selectordinal)\s*,")


def has_icu_complex(text: str) -> bool:
    return bool(ICU_START_RE.search(text))


def _find_matching_brace(s: str, open_idx: int) -> int:
    depth = 0
    for i in range(open_idx, len(s)):
        if s[i] == "{":
            depth += 1
        elif s[i] == "}":
            depth -= 1
            if depth == 0:
                return i
    return -1


def parse_icu(text: str) -> tuple[dict[str, Any] | None, bool]:
    """Parse a top-level one-level ICU plural/select string.

    Returns (parsed_dict, is_nested).
    """
    m = ICU_START_RE.search(text)
    if not m:
        return None, False

    outer_start = m.start()
    outer_end = _find_matching_brace(text, outer_start)
    if outer_end == -1 or outer_start != 0 or outer_end != len(text) - 1:
        # Embedded or malformed ICU; treat as nested/opaque
        return None, True

    var = m.group(1)
    icu_type = m.group(2)
    pos = m.end()
    body = text[pos:outer_end]

    offset_text = ""
    i = 0
    n = len(body)
    while i < n and body[i].isspace():
        i += 1
    if body[i:].startswith("offset:"):
        j = i + len("offset:")
        while j < n and (body[j].isspace() or body[j].isdigit()):
            j += 1
        offset_text = body[i:j].strip()
        i = j

    branches: list[tuple[str, str]] = []
    while i < n:
        while i < n and body[i].isspace():
            i += 1
        if i >= n:
            break
        key_start = i
        while i < n and not body[i].isspace() and body[i] != "{":
            i += 1
        cat = body[key_start:i].strip()
        while i < n and body[i].isspace():
            i += 1
        if i >= n or body[i] != "{":
            return None, True
        val_end = _find_matching_brace(body, i)
        if val_end == -1:
            return None, True
        val = body[i + 1 : val_end]
        if ICU_START_RE.search(val):
            return None, True
        branches.append((cat, val))
        i = val_end + 1

    if not branches:
        return None, True

    return {
        "var": var,
        "type": icu_type,
        "offset_text": offset_text,
        "branches": branches,
    }, False


def rebuild_icu(icu_meta: dict[str, Any], translated_branches: dict[str, str]) -> str:
    var = icu_meta["var"]
    icu_type = icu_meta["type"]
    offset_text = icu_meta.get("offset_text", "")
    parts = [f"{{{var}, {icu_type},"]
    if offset_text:
        parts.append(f" {offset_text}")
    for cat, orig in icu_meta["branches"]:
        val = translated_branches.get(cat, orig)
        parts.append(f" {cat} {{{val}}}")
    parts.append("}")
    return "".join(parts)
