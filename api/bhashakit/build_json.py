import copy
import json
import re
from pathlib import PurePosixPath
from typing import Any

from .extract_json import extract_json
from .icu import parse_icu, rebuild_icu


def _detect_indent(content: str) -> int:
    for line in content.splitlines():
        stripped = line.lstrip(" ")
        if stripped and len(line) > len(stripped):
            return len(line) - len(stripped)
    return 2


def _set_at_path(root: Any, path: list[Any], value: str) -> None:
    cur = root
    for seg in path[:-1]:
        cur = cur[seg]
    cur[path[-1]] = value


def _delete_at_path(root: Any, path: list[Any]) -> None:
    cur = root
    for seg in path[:-1]:
        cur = cur[seg]
    if isinstance(cur, dict) and path[-1] in cur:
        del cur[path[-1]]


def _get_at_path(root: Any, path: list[Any]) -> Any:
    cur = root
    for seg in path:
        cur = cur[seg]
    return cur


def output_json_path(file_path: str, lang: str) -> str:
    p = PurePosixPath(file_path.replace("\\", "/"))
    parts = list(p.parts)
    name = p.name
    lower_name = name.lower()

    if lower_name in ("en-us.json", "en_us.json", "en-gb.json", "en_gb.json"):
        new_name = f"{lang}-IN.json"
        return str(p.with_name(new_name))

    for i, seg in enumerate(parts[:-1]):
        if seg.lower() in ("en", "en-us", "en_us", "en-gb", "en_gb"):
            parts[i] = lang
            return "/".join(parts)

    if p.stem.lower() == "en":
        return str(p.with_name(f"{lang}.json"))

    return str(p.with_name(f"{p.stem}.{lang}.json"))


def build_json(original_content: str, translations: dict[str, str], omit_keys: set[str] | None = None) -> str:
    data = json.loads(original_content.lstrip("\ufeff"))
    out = copy.deepcopy(data)
    units, _ = extract_json(original_content)
    omitted = omit_keys or set()

    icu_groups: dict[str, tuple[list[Any], dict[str, Any], dict[str, str]]] = {}

    for u in units:
        if u.key in omitted:
            _delete_at_path(out, u.path)
            continue
        if u.icu is not None:
            base_key = u.key.split("#plural.", 1)[0]
            if base_key in omitted:
                _delete_at_path(out, u.path)
                continue
            if base_key not in icu_groups:
                orig_str = _get_at_path(data, u.path)
                parsed, _ = parse_icu(orig_str)
                if parsed is not None:
                    icu_groups[base_key] = (u.path, parsed, {})
            if base_key in icu_groups and u.key in translations:
                icu_groups[base_key][2][u.icu["branch"]] = translations[u.key]
        else:
            if u.key in translations:
                _set_at_path(out, u.path, translations[u.key])

    for path, icu_meta, branch_trans in icu_groups.values():
        _set_at_path(out, path, rebuild_icu(icu_meta, branch_trans))

    indent = _detect_indent(original_content)
    return json.dumps(out, ensure_ascii=False, indent=indent) + "\n"
