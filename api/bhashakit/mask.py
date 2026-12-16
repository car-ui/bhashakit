import re
from dataclasses import dataclass

_COMBINED_PATTERN = re.compile(
    r"<!--.*?-->"
    r"|<xliff:g\b[^>]*>.*?</xliff:g>"
    r"|\{\{[^{}]+\}\}"
    r"|\$\{[^}]+\}"
    r"|\$t\([^)]*\)"
    r"|</?[A-Za-z0-9][^<>]*?/?>"
    r"|%(?:\d+\$)?[-#+ 0,(]*\d*(?:\.\d+)?[sdifuxXoeEgGcb@]|%%"
    r"|\{\s*[A-Za-z0-9_]+\s*\}"
    r"|https?://[^\s<>\"]+"
    r"|[\w.+-]+@[\w-]+\.[\w.]+"
    r"|&(?:[A-Za-z]+|#\d+|#x[0-9A-Fa-f]+);"
    r"|\n",
    re.DOTALL,
)

_ICU_HASH_RE = re.compile(r"#")
_TOKEN_ID_RE = re.compile(r"\{(?:PH|QX)\d+\}")
_LATIN_WORD_RE = re.compile(r"[A-Za-z]{2,}")


def needs_translation(masked_text: str) -> bool:
    """Return False for strings with no translatable English words outside code/tokens (e.g. '₹499', '%s', '{{count}}')."""
    plain = _TOKEN_ID_RE.sub(" ", masked_text)
    return bool(_LATIN_WORD_RE.search(plain))


@dataclass
class MaskedText:
    masked: str
    tokens: list[str]
    prefix: str = "PH"


def mask(text: str, extra_tokens: tuple[str, ...] = (), icu_branch: bool = False) -> MaskedText:
    prefix = "QX" if "{PH" in text else "PH"
    tokens: list[str] = []

    def _replace(match: re.Match[str]) -> str:
        idx = len(tokens)
        tokens.append(match.group(0))
        return f"{{{prefix}{idx}}}"

    masked = _COMBINED_PATTERN.sub(_replace, text)
    if icu_branch:
        def _replace_hash(match: re.Match[str]) -> str:
            idx = len(tokens)
            tokens.append("#")
            return f"{{{prefix}{idx}}}"
        # Only replace literal '#' that are not inside existing {PHn}/{QXn}
        parts = re.split(r"(\{(?:PH|QX)\d+\})", masked)
        out_parts: list[str] = []
        for p in parts:
            if re.fullmatch(r"\{(?:PH|QX)\d+\}", p):
                out_parts.append(p)
            else:
                out_parts.append(_ICU_HASH_RE.sub(_replace_hash, p))
        masked = "".join(out_parts)

    for extra in extra_tokens:
        if extra and extra in masked:
            idx = len(tokens)
            tokens.append(extra)
            masked = masked.replace(extra, f"{{{prefix}{idx}}}", 1)

    return MaskedText(masked=masked, tokens=tokens, prefix=prefix)


def extract_token_ids(masked_text: str, prefix: str = "PH") -> list[str]:
    return re.findall(rf"\{{{prefix}\d+\}}", masked_text)


def unmask(masked_text: str, tokens: list[str], prefix: str = "PH") -> str:
    expected = [f"{{{prefix}{i}}}" for i in range(len(tokens))]
    found = extract_token_ids(masked_text, prefix=prefix)
    if sorted(found) != sorted(expected):
        raise ValueError(f"Token mismatch: expected {expected}, got {found}")

    result = masked_text
    for i, val in enumerate(tokens):
        result = result.replace(f"{{{prefix}{i}}}", val)
    return result
