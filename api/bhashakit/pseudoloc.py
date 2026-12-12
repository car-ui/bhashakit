"""Placeholder-safe Pseudo-Localization (+35% Indic expansion simulator) for UI overflow testing."""

import re

from .mask import mask, unmask

_TOKEN_RE = re.compile(r"(\{(?:PH|QX)\d+\})")
_ACCENT_MAP = str.maketrans(
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz",
    "ÀßÇÐÉƑĜĦÎĴĶŁMÑÔṔQŔŠŤÛVWXÝŽàßçðéƒĝħîĵķłmñôṕqŕšťûvwxýž",
)


def pseudolocalize(text: str, expansion: float = 0.35, glossary: list[str] | None = None) -> str:
    """Return a placeholder-safe accented string padded by ~expansion to expose UI truncation bugs."""
    if not text.strip():
        return text
    m = mask(text)
    gset = set(glossary or [])
    parts = _TOKEN_RE.split(m.masked)
    out: list[str] = []
    prose_len = 0
    for part in parts:
        if _TOKEN_RE.fullmatch(part):
            out.append(part)
            continue
        words = re.split(r"(\b[A-Za-z0-9_]+\b)", part)
        for w in words:
            if w in gset:
                out.append(w)
            else:
                out.append(w.translate(_ACCENT_MAP))
                prose_len += sum(1 for ch in w if ch.isalpha())

    pad_len = max(1, int(round(prose_len * expansion)))
    body = "".join(out)
    pseudo_masked = f"[!! {body} {'~' * pad_len} !!]"
    return unmask(pseudo_masked, m.tokens, prefix=m.prefix)
