import re
import unicodedata

from .glossary import contains_glossary_term, find_glossary_terms, glossary_pattern
from .languages import get_language
from .mask import extract_token_ids, unmask

_TOKEN_STRIP_RE = re.compile(r"\{(?:PH|QX)\d+\}")
_ACRONYM_RE = re.compile(r"(?<![A-Za-z0-9_])[A-Z][A-Z0-9]{1,}(?![A-Za-z0-9_])")
_PREAMBLE_RE = re.compile(
    r"^\s*(?:here(?:'s| is)\b|sure[,!:]|translation\s*:|translated\s*:|in\s+(?:hindi|bengali|marathi|telugu|tamil|kannada)\s*:)",
    re.IGNORECASE,
)


def compute_confidence(
    checks: list[dict],
    attempts: int,
    source: str,
    status: str,
    meaning: dict | None = None,
) -> int:
    if status == "flagged":
        return 0
    if status == "cached" and not checks:
        return 75
    score = 100
    if attempts > 1:
        score -= min(20, 8 * (attempts - 1))
    if source == "fallback":
        score -= 10
    meaning_unchecked = False
    for c in checks:
        if c.get("name") == "meaning_ok" and not c.get("ok") and "not checked" in str(c.get("detail", "")).lower():
            meaning_unchecked = True
        if not c.get("ok"):
            score -= 10 if c.get("severity") == "warn" else 50
    if meaning is not None:
        verdict = str(meaning.get("verdict", "unchecked"))
        if verdict == "unchecked" or not meaning.get("checked", False):
            meaning_unchecked = True
        elif verdict == "unsure":
            score = min(score, 85)
    if meaning_unchecked:
        score = min(score, 75)
    return max(0, min(100, score))


def check_icu_plurals(icu_meta: dict | None, translated_branches: dict[str, str], lang_code: str) -> dict:
    lang = get_language(lang_code)
    if not icu_meta:
        return {"name": "plurals_ok", "ok": True, "severity": "block", "detail": ""}
    required = set(lang.plural_cats)
    present = set(translated_branches.keys())
    missing = sorted(required - present)
    if missing:
        return {
            "name": "plurals_ok",
            "ok": False,
            "severity": "block",
            "detail": f"missing CLDR plural categories for {lang.name}: {', '.join(missing)}",
        }
    return {"name": "plurals_ok", "ok": True, "severity": "block", "detail": ""}


def run_checks(
    masked_source: str,
    masked_output: str,
    tokens: list[str],
    prefix: str,
    lang_code: str,
    glossary: list[str],
    max_len: int | None = None,
    icu_meta: dict | None = None,
) -> list[dict]:
    lang = get_language(lang_code)
    results: list[dict] = []

    # 1. not_empty
    non_empty = bool(masked_output.strip())
    results.append({
        "name": "not_empty",
        "ok": non_empty,
        "severity": "block",
        "detail": "" if non_empty else "translation is empty",
    })

    # 2. placeholders_ok
    src_tokens = extract_token_ids(masked_source, prefix=prefix)
    out_tokens = extract_token_ids(masked_output, prefix=prefix)
    ph_ok = sorted(src_tokens) == sorted(out_tokens)
    results.append({
        "name": "placeholders_ok",
        "ok": ph_ok,
        "severity": "block",
        "detail": "" if ph_ok else f"expected tokens {src_tokens}, got {out_tokens}",
    })

    # 3. newlines_ok (no raw '\n' that isn't from a token)
    nl_ok = "\n" not in masked_output
    results.append({
        "name": "newlines_ok",
        "ok": nl_ok,
        "severity": "block",
        "detail": "" if nl_ok else "unexpected raw newline in output",
    })

    # Strip tokens and glossary terms for script_ok and not_english
    stripped_out = _TOKEN_STRIP_RE.sub("", masked_output)
    stripped_src = _TOKEN_STRIP_RE.sub("", masked_source)
    for term in glossary:
        pat = glossary_pattern(term)
        stripped_out = pat.sub("", stripped_out)
        stripped_src = pat.sub("", stripped_src)

    # 4. script_ok (ignore uppercase tech acronyms, UPI handles like name@upi, and capitalized source brands)
    src_brands = {w for w in re.findall(r"\b[A-Za-z][A-Za-z0-9]{1,}\b", stripped_src) if not w.islower()}
    script_out = _ACRONYM_RE.sub("", stripped_out)
    script_out = re.sub(r"\b[\w.+-]+@[\w.-]+\b", "", script_out)
    if src_brands:
        script_out = re.sub(
            r"\b[A-Za-z][A-Za-z0-9]{1,}\b",
            lambda m: "" if m.group(0) in src_brands else m.group(0),
            script_out,
        )
    letters = [ch for ch in script_out if unicodedata.category(ch).startswith(("L", "M"))]
    if not letters:
        script_ok = True
        script_detail = ""
    else:
        in_range = sum(1 for ch in letters if lang.range_start <= ord(ch) <= lang.range_end)
        ratio = in_range / len(letters)
        script_ok = ratio >= 0.60
        script_detail = "" if script_ok else f"only {ratio:.0%} characters in {lang.script} script"
    results.append({
        "name": "script_ok",
        "ok": script_ok,
        "severity": "block",
        "detail": script_detail,
    })

    # 5. not_english
    src_has_letters = any(ch.isalpha() for ch in stripped_src)
    if not src_has_letters:
        not_en = True
    else:
        not_en = masked_output.strip().casefold() != masked_source.strip().casefold()
    results.append({
        "name": "not_english",
        "ok": not_en,
        "severity": "block",
        "detail": "" if not_en else "output is identical to English source",
    })

    # 6. glossary_kept
    required_terms = find_glossary_terms(masked_source, glossary)
    missing_terms = [t for t in required_terms if not contains_glossary_term(masked_output, t)]
    glossary_ok = len(missing_terms) == 0
    results.append({
        "name": "glossary_kept",
        "ok": glossary_ok,
        "severity": "block",
        "detail": "" if glossary_ok else f"missing protected terms: {', '.join(missing_terms)}",
    })

    # 7. plurals_ok (for ICU plural units: ensure branch category is valid for target CLDR rules)
    if icu_meta is not None:
        branch = str(icu_meta.get("branch", ""))
        valid_cats = set(lang.plural_cats) | {"=0", "=1", "=2"}
        plural_ok = branch in valid_cats or icu_meta.get("type") == "select"
        results.append({
            "name": "plurals_ok",
            "ok": plural_ok,
            "severity": "block",
            "detail": "" if plural_ok else f"plural category '{branch}' not valid for {lang.name}",
        })

    # 7b. no_preamble (block chatty LLM wrapper text like "Here is the translation:")
    has_preamble = bool(_PREAMBLE_RE.match(masked_output)) and not bool(_PREAMBLE_RE.match(masked_source))
    results.append({
        "name": "no_preamble",
        "ok": not has_preamble,
        "severity": "block",
        "detail": "" if not has_preamble else "output contains chatty LLM preamble instead of pure UI text",
    })

    # 8. too_long (warn only)
    if max_len is not None and ph_ok:
        try:
            unmasked = unmask(masked_output, tokens, prefix=prefix)
            len_ok = len(unmasked) <= max_len
            results.append({
                "name": "too_long",
                "ok": len_ok,
                "severity": "warn",
                "detail": "" if len_ok else f"length {len(unmasked)} exceeds max_len {max_len}",
            })
        except ValueError:
            pass

    return results


def has_blocking_failure(checks: list[dict]) -> bool:
    return any(not c["ok"] and c["severity"] == "block" for c in checks)


def has_too_long(checks: list[dict]) -> bool:
    return any(not c["ok"] and c["name"] == "too_long" for c in checks)
