import csv
import json
import random
from pathlib import Path

from bhashakit.languages import LANGUAGES

OUT_DIR = Path(__file__).resolve().parent / "out"
SHEET_PATH = Path(__file__).resolve().parent / "data" / "eval" / "human_ab.csv"


def main() -> None:
    a_path = OUT_DIR / "naive__qwen3.5-397b.jsonl"
    b_path = OUT_DIR / "bhashakit+fewshot__deepseek-v4-flash.jsonl"
    if not a_path.exists() or not b_path.exists():
        raise SystemExit("Run eval_hosted.py first so ml/out/*.jsonl exist.")

    a_rows = [json.loads(l) for l in a_path.read_text(encoding="utf-8").splitlines() if l.strip()]
    b_rows = [json.loads(l) for l in b_path.read_text(encoding="utf-8").splitlines() if l.strip()]

    rng = random.Random(13)
    picked = []
    for lang in LANGUAGES:
        idxs = [i for i, r in enumerate(a_rows) if r["lang"] == lang and len(r["en"]) <= 120]
        rng.shuffle(idxs)
        for i in idxs[:5]:
            flip = rng.choice([True, False])
            opt_a = b_rows[i]["pred"] if flip else a_rows[i]["pred"]
            opt_b = a_rows[i]["pred"] if flip else b_rows[i]["pred"]
            picked.append({
                "id": f"{lang}_{i}",
                "lang": lang,
                "en": a_rows[i]["en"],
                "ref": a_rows[i]["ref"],
                "option_a": opt_a,
                "option_b": opt_b,
                "a_is": "bhashakit+fewshot" if flip else "naive",
                "winner_a_b_tie": "",
            })

    with SHEET_PATH.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(
            f,
            fieldnames=["id", "lang", "en", "ref", "option_a", "option_b", "a_is", "winner_a_b_tie"],
        )
        writer.writeheader()
        writer.writerows(picked)
    print(f"Wrote blind 30-row A/B evaluation sheet to {SHEET_PATH}")


if __name__ == "__main__":
    main()
