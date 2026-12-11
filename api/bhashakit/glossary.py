import re

DEFAULT_GLOSSARY: list[str] = ["UPI", "OTP", "Cartly"]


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


def find_glossary_terms(text: str, glossary: list[str]) -> list[str]:
    found: list[str] = []
    for term in glossary:
        if re.search(rf"\b{re.escape(term)}\b", text):
            found.append(term)
    return found
