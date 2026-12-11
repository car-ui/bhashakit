import math
import re

_CONTEXT_RULES: list[tuple[str, tuple[str, ...], bool]] = [
    ("button", ("button", "btn", "cta", "action", "submit", "save", "cancel", "confirm"), True),
    ("title", ("title", "heading", "header", "tab", "menu", "nav"), True),
    ("error", ("error", "err", "invalid", "failed", "failure", "warning"), False),
    ("hint", ("placeholder", "hint"), False),
    ("label", ("label", "field"), True),
    ("notification", ("toast", "snackbar", "notification", "alert"), False),
]

_TOKEN_SPLIT_RE = re.compile(r"(?<=[a-z0-9])(?=[A-Z])|[._\-\[\]]+")


def _key_tokens(segment: str) -> list[str]:
    parts = [p.lower() for p in _TOKEN_SPLIT_RE.split(segment) if p]
    return parts


def context_from_key(key: str) -> str:
    clean = key.split("#", 1)[0]
    clean = re.sub(r"\[\d+\]$", "", clean)
    segments = [s for s in clean.split(".") if s]
    target_segments = segments[-2:] if len(segments) >= 2 else segments
    joined = ".".join(target_segments).lower()
    tokens: set[str] = set()
    for seg in target_segments:
        tokens.update(_key_tokens(seg))

    for ctx, keywords, _ in _CONTEXT_RULES:
        for kw in keywords:
            if kw in tokens or kw in joined:
                return ctx
    return "text"


def compute_max_len(context: str, src_text: str, factor: float = 1.6) -> int | None:
    for ctx, _, has_limit in _CONTEXT_RULES:
        if ctx == context:
            return math.ceil(len(src_text) * factor) if has_limit else None
    return None
