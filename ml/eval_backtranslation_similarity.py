"""Benchmark a LocaleCI-style Back-Translation + chrF Similarity baseline on the sealed 300 pairs.

Uses the exact same model (glm-5.2) to translate each Indic string back into English
literally (no verdict/classification), then scores string similarity via sacrebleu chrF(w=2)
against the original English source across standard thresholds (<50, <60, <70).

Writes results to ml/data/eval/meaning_bt_similarity_results.json.
"""
from __future__ import annotations

import json
import sys
from collections import defaultdict
from pathlib import Path

from sacrebleu.metrics import CHRF

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "api"))
sys.path.insert(0, str(ROOT / "ml"))

from dotenv import load_dotenv

load_dotenv(ROOT / "api" / ".env")

import eval_meaning_sealed as E  # noqa: E402
from bhashakit.languages import LANGUAGES  # noqa: E402
from bhashakit.llm import call_chat  # noqa: E402

MODEL = "glm-5.2"
OUT_PATH = ROOT / "ml" / "data" / "eval" / "meaning_bt_similarity_results.json"


def _backtranslate_batch(rows: list[dict], lang: str) -> dict[str, str]:
    lang_name = LANGUAGES[lang].name
    out: dict[str, str] = {}
    for start in range(0, len(rows), 20):
        chunk = rows[start : start + 20]
        payload = json.dumps([{"id": r["id"], "t": r["t"]} for r in chunk], ensure_ascii=False)
        msgs = [
            {
                "role": "system",
                "content": (
                    f"Translate each {lang_name} UI string literally into concise English. "
                    'Preserve numbers and polarity faithfully. Reply JSON only: {"items":[{"id":"...","bt":"..."}]}'
                ),
            },
            {"role": "user", "content": payload},
        ]
        raw, _ = call_chat(msgs, model=MODEL, n_items=len(chunk), json_mode=True, temperature=0.0, max_tokens=256 + 60 * len(chunk))
        text = raw.strip()
        s, e = text.find("{"), text.rfind("}")
        if s != -1 and e >= s:
            try:
                data = json.loads(text[s : e + 1])
                for item in data.get("items", []):
                    if isinstance(item, dict) and "id" in item and "bt" in item:
                        out[str(item["id"])] = str(item["bt"]).strip()
            except json.JSONDecodeError:
                pass
    return out


def main() -> None:
    rows = [json.loads(line) for line in E.DATASET_PATH.read_text(encoding="utf-8").splitlines() if line.strip()]
    by_lang = defaultdict(list)
    for r in rows:
        by_lang[r["lang"]].append(r)

    bt_map: dict[str, str] = {}
    for lang, rs in by_lang.items():
        bt_map.update(_backtranslate_batch(rs, lang))

    chrf = CHRF(word_order=2)
    scores = {r["id"]: chrf.sentence_score(bt_map.get(r["id"], ""), [r["en"]]).score for r in rows}

    thresholds = {}
    for thr in (45, 50, 55, 60, 65, 70):
        res = E._score_predictions(rows, lambda r, t=thr: "different" if scores[r["id"]] < t else "same")
        thresholds[str(thr)] = res

    # Pick highest accuracy threshold (balanced typical commercial cutoff)
    best_thr, best_res = max(thresholds.items(), key=lambda kv: kv[1]["accuracy"])
    out = {
        "method": "back_translation_chrf_similarity",
        "model": MODEL,
        "total_pairs": len(rows),
        "best_threshold": int(best_thr),
        "best": best_res,
        "by_threshold": thresholds,
    }
    OUT_PATH.write_text(json.dumps(out, indent=2), encoding="utf-8")
    print(json.dumps(out, indent=2))


if __name__ == "__main__":
    main()
