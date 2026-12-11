import json
import re
from pathlib import Path

from bhashakit.checks import run_checks
from bhashakit.mask import mask

RAW_DIR = Path(__file__).resolve().parent / "data" / "raw"
CLEAN_DIR = Path(__file__).resolve().parent / "data" / "clean"
_WS_RE = re.compile(r"[ \t]+")


def normalize_ws(text: str) -> str:
    lines = [_WS_RE.sub(" ", line).strip() for line in text.split("\n")]
    return "\n".join(lines).strip()


def filter_row(row: dict, seen: set[tuple[str, str]]) -> tuple[bool, str | None, dict | None]:
    en = normalize_ws(str(row.get("en", "")))
    tgt = normalize_ws(str(row.get("tgt", "")))
    lang = str(row.get("lang", ""))

    if not en or not tgt:
        return False, "empty", None
    if not any(ch.isalpha() for ch in en):
        return False, "no_letters", None
    if len(en) > 300:
        return False, "too_long_en", None
    if "TODO" in en or "DO NOT TRANSLATE" in en:
        return False, "marker_text", None
    if tgt.casefold() == en.casefold():
        return False, "same_as_en", None

    m_en = mask(en)
    m_tgt = mask(tgt)
    if sorted(m_en.tokens) != sorted(m_tgt.tokens):
        return False, "placeholder_mismatch", None

    checks = run_checks(m_en.masked, m_tgt.masked, m_en.tokens, m_en.prefix, lang, [])
    script_chk = next((c for c in checks if c["name"] == "script_ok"), None)
    if script_chk and not script_chk["ok"]:
        return False, "script_fail", None

    pair = (en, lang)
    if pair in seen:
        return False, "duplicate", None
    seen.add(pair)

    return True, None, {
        "source": row.get("source", ""),
        "key": row.get("key", ""),
        "en": en,
        "tgt": tgt,
        "lang": lang,
    }


def main() -> None:
    CLEAN_DIR.mkdir(parents=True, exist_ok=True)
    seen: set[tuple[str, str]] = set()
    kept: list[dict] = []
    dropped: dict[str, int] = {}
    raw_count = 0

    for jsonl in sorted(RAW_DIR.glob("*/*.jsonl")):
        with jsonl.open("r", encoding="utf-8") as f:
            for line in f:
                if not line.strip():
                    continue
                raw_count += 1
                row = json.loads(line)
                ok, reason, cleaned = filter_row(row, seen)
                if ok and cleaned is not None:
                    kept.append(cleaned)
                elif reason:
                    dropped[reason] = dropped.get(reason, 0) + 1

    out_all = CLEAN_DIR / "all.jsonl"
    with out_all.open("w", encoding="utf-8") as f:
        for r in kept:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")

    stats = {"raw": raw_count, "kept": len(kept), "dropped": dropped}
    (CLEAN_DIR / "stats.json").write_text(json.dumps(stats, indent=2), encoding="utf-8")
    print("Clean stats:", json.dumps(stats))


if __name__ == "__main__":
    main()
