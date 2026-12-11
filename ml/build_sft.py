import csv
import json
import random
from pathlib import Path

from bhashakit.context import context_from_key
from bhashakit.languages import LANGUAGES
from bhashakit.mask import mask
from bhashakit.prompts import build_single_prompt

CLEAN_DIR = Path(__file__).resolve().parent / "data" / "clean"
SFT_DIR = Path(__file__).resolve().parent / "data" / "sft"


def mask_target_aligned(tgt: str, src_tokens: list[str], prefix: str) -> str:
    m_tgt = mask(tgt)
    if sorted(m_tgt.tokens) != sorted(src_tokens):
        return m_tgt.masked
    out = m_tgt.masked
    used = [False] * len(src_tokens)
    for t_idx, tok_val in enumerate(m_tgt.tokens):
        for s_idx, s_val in enumerate(src_tokens):
            if not used[s_idx] and s_val == tok_val:
                used[s_idx] = True
                out = out.replace(f"{{{m_tgt.prefix}{t_idx}}}", f"__ALIGN_{s_idx}__", 1)
                break
    for s_idx in range(len(src_tokens)):
        out = out.replace(f"__ALIGN_{s_idx}__", f"{{{prefix}{s_idx}}}")
    return out


def build_sft_row(row: dict) -> tuple[str, str]:
    m_en = mask(row["en"])
    ctx = context_from_key(row.get("key", ""))
    prompt = build_single_prompt(m_en.masked, row["lang"], ctx)
    completion = mask_target_aligned(row["tgt"], m_en.tokens, m_en.prefix)
    return prompt, completion


def main() -> None:
    SFT_DIR.mkdir(parents=True, exist_ok=True)
    rows = [
        json.loads(line)
        for line in (CLEAN_DIR / "train.jsonl").read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]

    rng = random.Random(13)
    selected: list[dict] = []
    per_lang_counts: dict[str, int] = {}
    for lang in LANGUAGES:
        pool = [r for r in rows if r["lang"] == lang]
        rng.shuffle(pool)
        cap = pool[:2500]
        selected.extend(cap)
        per_lang_counts[lang] = len(cap)

    rng.shuffle(selected)
    out_csv = SFT_DIR / "train.csv"
    with out_csv.open("w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f, quoting=csv.QUOTE_ALL)
        writer.writerow(["prompt", "completion"])
        for r in selected:
            prompt, completion = build_sft_row(r)
            writer.writerow([prompt, completion])

    stats = {"total": len(selected), "per_language": per_lang_counts}
    (SFT_DIR / "stats.json").write_text(json.dumps(stats, indent=2), encoding="utf-8")
    print("SFT stats:", json.dumps(stats))


if __name__ == "__main__":
    main()
