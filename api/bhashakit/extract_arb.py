import json
from typing import Any

from .context import compute_max_len, context_from_key
from .detect import strip_bom
from .icu import parse_icu
from .units import Unit


def _has_letters(text: str) -> bool:
    return any(ch.isalpha() for ch in text)


def extract_arb(content: str) -> tuple[list[Unit], list[str]]:
    """Extract translatable units from a Flutter .arb file, preserving @key descriptions as context."""
    data = json.loads(strip_bom(content))
    if not isinstance(data, dict):
        return [], ["ARB root must be a JSON object"]

    units: list[Unit] = []
    warnings: list[str] = []

    for key, val in data.items():
        if key.startswith("@"):
            continue
        if not isinstance(val, str) or not val.strip() or not _has_letters(val):
            continue

        meta = data.get(f"@{key}")
        base_ctx = context_from_key(key)
        ctx = base_ctx
        if isinstance(meta, dict):
            desc = str(meta.get("description", "") or "").strip()
            if desc:
                ctx = f"{base_ctx} ({desc[:80]})"
        mlen = compute_max_len(base_ctx, val)

        parsed_icu, is_nested = parse_icu(val)
        if is_nested:
            warnings.append(f"Skipped nested/complex ICU expression at key '{key}'")
            continue
        if parsed_icu is not None:
            for branch_name, branch_text in parsed_icu["branches"]:
                if not branch_text.strip() or not _has_letters(branch_text):
                    continue
                units.append(
                    Unit(
                        key=f"{key}::{branch_name}",
                        path=[key],
                        text=branch_text,
                        context=ctx,
                        max_len=mlen,
                        icu={
                            "var": parsed_icu["var"],
                            "type": parsed_icu["type"],
                            "branch": branch_name,
                        },
                    )
                )
        else:
            units.append(
                Unit(
                    key=key,
                    path=[key],
                    text=val,
                    context=ctx,
                    max_len=mlen,
                    icu=None,
                )
            )

    return units, warnings
