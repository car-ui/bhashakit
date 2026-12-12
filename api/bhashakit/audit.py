import re
from collections import Counter
from typing import Any

from .units import Unit

_ACRONYM_RE = re.compile(r"\b[A-Z][A-Z0-9]{1,7}\b")
_PASCAL_BRAND_RE = re.compile(r"\b[A-Z][a-z]{2,}(?:[A-Z][a-z0-9]+)+\b")
_MUSTACHE_RE = re.compile(r"\{\{[^{}]+\}\}")
_ICU_ARG_RE = re.compile(r"(?<!\{)\{\s*[A-Za-z0-9_]+\s*\}(?!\})")
_PRINTF_RE = re.compile(r"%(?:\d+\$)?[-#+ 0,(]*\d*(?:\.\d+)?[sdifuxXoeEgGcb@]")

_SKIP_ACRONYMS = {"OK", "ID", "AM", "PM", "NO", "OR", "TO", "IN", "ON", "OF", "AT", "BY", "IS", "IT", "WE", "US", "UK", "EU"}


def suggest_glossary_terms(units: list[Unit], limit: int = 12) -> list[str]:
    counts: Counter[str] = Counter()
    for u in units:
        for tok in _ACRONYM_RE.findall(u.text):
            if tok not in _SKIP_ACRONYMS:
                counts[tok] += 1
        for brand in _PASCAL_BRAND_RE.findall(u.text):
            counts[brand] += 1
    ranked = [term for term, _ in counts.most_common(limit)]
    return ranked


def audit_units(units: list[Unit]) -> dict[str, Any]:
    issues: list[dict[str, str]] = []
    if not units:
        return {"score": 100, "suggested_glossary": [], "issues": []}

    ph_styles: set[str] = set()
    text_keys: dict[str, list[str]] = {}
    whitespace_keys: list[str] = []
    long_ui_keys: list[str] = []

    for u in units:
        if _MUSTACHE_RE.search(u.text):
            ph_styles.add("i18next {{var}}")
        if _ICU_ARG_RE.search(u.text):
            ph_styles.add("ICU {var}")
        if _PRINTF_RE.search(u.text):
            ph_styles.add("printf %s/%d")

        norm = u.text.strip()
        text_keys.setdefault(norm, []).append(u.key)
        if u.text != u.text.strip():
            whitespace_keys.append(u.key)
        if u.context == "button" and len(u.text) > 32:
            long_ui_keys.append(u.key)
        elif u.context == "title" and len(u.text) > 50:
            long_ui_keys.append(u.key)

    if len(ph_styles) > 1:
        issues.append({
            "kind": "mixed_placeholders",
            "severity": "warn",
            "message": f"Mixed placeholder formats detected ({', '.join(sorted(ph_styles))}); masking handles all of them safely.",
        })

    dup_groups = [keys for keys in text_keys.values() if len(keys) > 1]
    if dup_groups:
        sample = ", ".join(dup_groups[0][:2])
        issues.append({
            "kind": "duplicate_strings",
            "severity": "info",
            "message": f"{len(dup_groups)} duplicate source string(s) (e.g. {sample}); TM will reuse translations automatically.",
        })

    if whitespace_keys:
        issues.append({
            "kind": "trailing_whitespace",
            "severity": "warn",
            "message": f"{len(whitespace_keys)} key(s) have leading/trailing spaces (e.g. {whitespace_keys[0]}).",
        })

    if long_ui_keys:
        issues.append({
            "kind": "long_ui_source",
            "severity": "warn",
            "message": f"{len(long_ui_keys)} button/title source string(s) are already long (e.g. {long_ui_keys[0]}); Indic text may expand 1.6x–2.0x.",
        })

    deductions = sum(10 if i["severity"] == "warn" else 3 for i in issues)
    score = max(50, 100 - deductions)
    return {
        "score": score,
        "suggested_glossary": suggest_glossary_terms(units),
        "issues": issues,
    }
