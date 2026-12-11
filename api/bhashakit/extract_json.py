import json
from typing import Any

from .context import compute_max_len, context_from_key
from .detect import strip_bom
from .icu import has_icu_complex, parse_icu
from .mask import mask
from .units import Unit


def _has_letters(text: str) -> bool:
    masked = mask(text).masked
    stripped = masked
    # Remove tokens before checking if any letters remain
    import re
    stripped = re.sub(r"\{(?:PH|QX)\d+\}", "", stripped)
    return any(ch.isalpha() for ch in stripped)


def _format_key(path: list[Any]) -> str:
    parts: list[str] = []
    for seg in path:
        if isinstance(seg, int):
            if parts:
                parts[-1] = f"{parts[-1]}[{seg}]"
            else:
                parts.append(f"[{seg}]")
        else:
            parts.append(str(seg))
    return ".".join(parts)


def extract_json(content: str, factor: float = 1.6) -> tuple[list[Unit], list[str]]:
    data = json.loads(strip_bom(content))
    units: list[Unit] = []
    warnings: list[str] = []

    def _walk(node: Any, path: list[Any]) -> None:
        if isinstance(node, dict):
            for k, v in node.items():
                _walk(v, [*path, k])
        elif isinstance(node, list):
            for idx, v in enumerate(node):
                _walk(v, [*path, idx])
        elif isinstance(node, str):
            if not node.strip() or not _has_letters(node):
                return
            base_key = _format_key(path)
            ctx = context_from_key(base_key)
            if has_icu_complex(node):
                parsed, is_nested = parse_icu(node)
                if is_nested or parsed is None:
                    warnings.append(f"Nested or complex ICU kept as single unit: {base_key}")
                    units.append(
                        Unit(
                            key=base_key,
                            path=list(path),
                            text=node,
                            context=ctx,
                            max_len=compute_max_len(ctx, node, factor),
                            icu=None,
                        )
                    )
                    return
                for cat, branch_text in parsed["branches"]:
                    if not branch_text.strip() or not _has_letters(branch_text):
                        continue
                    branch_key = f"{base_key}#plural.{cat}"
                    units.append(
                        Unit(
                            key=branch_key,
                            path=list(path),
                            text=branch_text,
                            context=ctx,
                            max_len=compute_max_len(ctx, branch_text, factor),
                            icu={
                                "var": parsed["var"],
                                "type": parsed["type"],
                                "offset_text": parsed["offset_text"],
                                "branch": cat,
                                "branches": parsed["branches"],
                            },
                        )
                    )
                return

            units.append(
                Unit(
                    key=base_key,
                    path=list(path),
                    text=node,
                    context=ctx,
                    max_len=compute_max_len(ctx, node, factor),
                    icu=None,
                )
            )

    _walk(data, [])
    return units, warnings
