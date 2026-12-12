import copy
import json
import re
from pathlib import PurePosixPath
from typing import Any

from .build_json import _detect_indent
from .detect import strip_bom
from .icu import parse_icu, rebuild_icu


def output_arb_path(file_path: str, lang: str) -> str:
    p = PurePosixPath(file_path.replace("\\", "/"))
    stem = p.stem
    if re.search(r"[_-]en([_-](us|gb|in))?$", stem, re.I):
        new_stem = re.sub(r"([_-])en([_-](us|gb|in))?$", rf"\g<1>{lang}", stem, flags=re.I)
        return str(p.with_name(f"{new_stem}.arb"))
    if stem.lower() == "en":
        return str(p.with_name(f"{lang}.arb"))
    return str(p.with_name(f"{stem}_{lang}.arb"))


def build_arb(
    original_content: str,
    translations: dict[str, str],
    lang: str,
    omit_keys: set[str] | None = None,
) -> str:
    """Rebuild a Flutter .arb file with updated @@locale and preserved @key metadata."""
    omit = omit_keys or set()
    cleaned = strip_bom(original_content)
    indent = _detect_indent(cleaned)
    root: dict[str, Any] = copy.deepcopy(json.loads(cleaned))
    root["@@locale"] = lang

    # Group ICU branches by parent key
    icu_updates: dict[str, dict[str, str]] = {}
    for k, v in translations.items():
        if "::" in k:
            parent, branch = k.split("::", 1)
            if k not in omit and parent not in omit:
                icu_updates.setdefault(parent, {})[branch] = v

    for key in list(root.keys()):
        if key.startswith("@"):
            continue
        if key in omit:
            del root[key]
            root.pop(f"@{key}", None)
            continue
        if key in icu_updates and isinstance(root[key], str):
            parsed, _ = parse_icu(root[key])
            if parsed is not None:
                root[key] = rebuild_icu(parsed, icu_updates[key])
                continue
        if key in translations:
            root[key] = translations[key]

    return json.dumps(root, indent=indent, ensure_ascii=False) + "\n"
