import re

DEFAULT_GLOSSARY: list[str] = ["UPI", "OTP", "Cartly", "GPay", "PhonePe", "Paytm"]


def normalize_glossary(terms: list[str] | None) -> list[str]:
    if not terms:
        return []
    seen: set[str] = set()
    out: list[str] = []
    for t in terms:
        clean = t.strip()
        if clean and clean not in seen:
            seen.add(clean)
            out.append(clean)
    return out


def glossary_pattern(term: str) -> re.Pattern[str]:
    # Use ASCII word boundaries so Indic combining vowel signs (e.g., "UPIக்கு") still match.
    return re.compile(rf"(?<![A-Za-z0-9_]){re.escape(term)}(?![A-Za-z0-9_])")


def contains_glossary_term(text: str, term: str) -> bool:
    return bool(glossary_pattern(term).search(text))


def find_glossary_terms(text: str, glossary: list[str]) -> list[str]:
    return [term for term in glossary if contains_glossary_term(text, term)]
