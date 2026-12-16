"""Run or print the sealed 300-pair unseen meaning evaluation (50 per language).

Compares 3 systems on the exact same frozen ml/data/eval/meaning_sealed.jsonl:
  1. Old technical checks only (placeholder, script, glossary, not-English)
  2. Plain prompt baseline ("Is this translation correct?" on deepseek-v4.1-flash-1017)
  3. BhashaKit Meaning Guard (cross-family glm-5.2 back-translation + deterministic digits/time)

Usage:
  python ml/eval_meaning_sealed.py           # Run live evaluation once & save results JSON
  python ml/eval_meaning_sealed.py --report  # Print reproducible table from saved results JSON
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "api"))
load_dotenv(ROOT / "api" / ".env")

from bhashakit.checks import has_blocking_failure, run_checks  # noqa: E402
from bhashakit.languages import LANGUAGES  # noqa: E402
from bhashakit.llm import call_chat  # noqa: E402
from bhashakit.mask import mask  # noqa: E402
from bhashakit.meaning import check_meaning_batch  # noqa: E402

DATASET_PATH = ROOT / "ml" / "data" / "eval" / "meaning_sealed.jsonl"
RESULTS_PATH = ROOT / "ml" / "data" / "eval" / "meaning_sealed_results.json"
NAIVE_MODEL = "deepseek-v4.1-flash-1017"


def _parse_naive_reply(raw: str) -> dict[str, bool]:
    text = raw.strip()
    if text.startswith("```"):
        lines = text.splitlines()
        if lines and lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip().startswith("```"):
            lines = lines[:-1]
        text = "\n".join(lines).strip()
    s, e = text.find("{"), text.rfind("}")
    if s == -1 or e == -1 or e < s:
        return {}
    try:
        data = json.loads(text[s : e + 1])
    except json.JSONDecodeError:
        return {}
    out: dict[str, bool] = {}
    for entry in data.get("items", []):
        if isinstance(entry, dict) and "id" in entry and "correct" in entry:
            out[str(entry["id"])] = bool(entry["correct"])
    return out


def _run_naive_baseline(rows: list[dict[str, Any]], lang: str) -> dict[str, str]:
    """Plain 'is this translation correct?' baseline in batches of 20."""
    preds: dict[str, str] = {}
    lang_name = LANGUAGES[lang].name
    for start in range(0, len(rows), 20):
        chunk = rows[start : start + 20]
        payload = json.dumps([{"id": r["id"], "en": r["en"], "t": r["t"]} for r in chunk], ensure_ascii=False)
        msgs = [
            {
                "role": "system",
                "content": (
                    f"Is each {lang_name} translation correct for the English UI string? "
                    'Reply JSON only: {"items":[{"id":"...","correct":true|false}]}'
                ),
            },
            {"role": "user", "content": payload},
        ]
        try:
            raw, _ = call_chat(msgs, model=NAIVE_MODEL, n_items=len(chunk), json_mode=True, temperature=0.0, max_tokens=256 + 40 * len(chunk))
            parsed = _parse_naive_reply(raw)
        except Exception:
            parsed = {}
        for r in chunk:
            if r["id"] in parsed:
                preds[r["id"]] = "same" if parsed[r["id"]] else "different"
            else:
                preds[r["id"]] = "unchecked"
    return preds


def _score_predictions(rows: list[dict[str, Any]], pred_fn) -> dict[str, Any]:
    tp = fn = fp = tn = unsure_bad = unsure_ok = unchecked = 0
    for r in rows:
        p = pred_fn(r)
        if p == "unchecked":
            unchecked += 1
        if r["expected"] == "different":
            if p == "different":
                tp += 1
            else:
                fn += 1
                if p == "unsure":
                    unsure_bad += 1
        else:
            if p == "different":
                fp += 1
            else:
                tn += 1
                if p == "unsure":
                    unsure_ok += 1
    total_bad = tp + fn
    total_ok = tn + fp
    return {
        "tp": tp,
        "fn": fn,
        "fp": fp,
        "tn": tn,
        "unsure_on_bad": unsure_bad,
        "unsure_on_ok": unsure_ok,
        "unchecked": unchecked,
        "catch_rate": round(100.0 * tp / total_bad, 1) if total_bad else 0.0,
        "false_alarm_rate": round(100.0 * fp / total_ok, 1) if total_ok else 0.0,
        "accuracy": round(100.0 * (tp + tn) / (total_bad + total_ok), 1) if (total_bad + total_ok) else 0.0,
    }


def _eval_lang(lang: str, rows: list[dict[str, Any]]) -> dict[str, Any]:
    # 1. Old technical checks
    old_preds: dict[str, str] = {}
    for r in rows:
        m = mask(r["en"])
        tgt_m = r["t"]
        for ti, tok in enumerate(m.tokens):
            tgt_m = tgt_m.replace(tok, f"{{PH{ti}}}", 1)
        checks = run_checks(m.masked, tgt_m, m.tokens, m.prefix, lang, [])
        old_preds[r["id"]] = "different" if has_blocking_failure(checks) else "same"

    # 2. Naive plain prompt baseline
    naive_preds = _run_naive_baseline(rows, lang)

    # 3. Frozen BhashaKit Meaning Guard
    meaning_map, _ = check_meaning_batch(
        [{"id": r["id"], "en": r["en"], "t": r["t"]} for r in rows],
        lang,
    )
    bhashakit_preds = {r["id"]: meaning_map[r["id"]]["verdict"] for r in rows}

    per_row = []
    for r in rows:
        m = meaning_map[r["id"]]
        per_row.append({
            "id": r["id"],
            "lang": lang,
            "expected": r["expected"],
            "error_type": r["error_type"],
            "unseen_category": r.get("unseen_category", False),
            "source_app": r["source_app"],
            "old_checks": old_preds[r["id"]],
            "naive_prompt": naive_preds[r["id"]],
            "bhashakit": bhashakit_preds[r["id"]],
            "reads_as": m.get("reads_as", ""),
            "reason": m.get("reason", ""),
        })

    return {
        "lang": lang,
        "old_checks": _score_predictions(rows, lambda r: old_preds[r["id"]]),
        "naive_prompt": _score_predictions(rows, lambda r: naive_preds[r["id"]]),
        "bhashakit": _score_predictions(rows, lambda r: bhashakit_preds[r["id"]]),
        "rows": per_row,
    }


def print_report(report: dict[str, Any]) -> None:
    print(f"\n=== SEALED UNSEEN MEANING EVAL ({report['total_pairs']} pairs across 6 languages) ===")
    print(f"Sources: {', '.join(f'{k} ({v})' for k, v in report['sources'].items())}")
    print(f"Meaning model: {report['meaning_model']} | Naive baseline model: {report['naive_model']}\n")

    print("## System Comparison (All 300 Sealed Pairs: 150 wrong + 150 correct)")
    print("| System | Wrong Caught (Recall) | False Alarms (FPR) | Accuracy |")
    print("|---|---:|---:|---:|")
    for label, key in [
        ("Old technical checks (`run_checks` only)", "old_checks"),
        (f"Plain 'is this correct?' prompt (`{report['naive_model']}`)", "naive_prompt"),
        (f"BhashaKit Meaning Guard (`{report['meaning_model']}` + digits/time)", "bhashakit"),
    ]:
        s = report["overall"][key]
        print(f"| {label} | {s['tp']}/{s['tp']+s['fn']} (**{s['catch_rate']:.1f}%**) | {s['fp']}/{s['fp']+s['tn']} (**{s['false_alarm_rate']:.1f}%**) | {s['accuracy']:.1f}% |")

    print("\n## BhashaKit Meaning Guard — Per-Language Breakdown (25 wrong + 25 correct each)")
    print("| Language | Caught | False Alarms | Unsure (on ok / on bad) | Accuracy |")
    print("|---|---:|---:|---:|---:|")
    for lc in LANGUAGES:
        s = report["by_language"][lc]["bhashakit"]
        print(
            f"| {LANGUAGES[lc].name} (`{lc}`) | {s['tp']}/{s['tp']+s['fn']} ({s['catch_rate']:.1f}%) "
            f"| {s['fp']}/{s['fp']+s['tn']} ({s['false_alarm_rate']:.1f}%) "
            f"| {s['unsure_on_ok']} / {s['unsure_on_bad']} | {s['accuracy']:.1f}% |"
        )

    print("\n## Catch Rate by Error Category (Unseen categories marked *)")
    print("| Error Category | Caught | Rate |")
    print("|---|---:|---:|")
    for et, st in sorted(report["by_error_type"].items()):
        star = " *" if st["unseen_category"] else ""
        print(f"| `{et}`{star} | {st['caught']}/{st['total']} | {st['catch_rate']:.1f}% |")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--report", action="store_true", help="Print saved sealed results without re-running API calls")
    args = parser.parse_args()

    if args.report:
        report = json.loads(RESULTS_PATH.read_text(encoding="utf-8"))
        print_report(report)
        return

    os.environ["FAKE_LLM"] = "0"
    rows = [json.loads(line) for line in DATASET_PATH.read_text(encoding="utf-8").splitlines() if line.strip()]
    by_lang: dict[str, list[dict[str, Any]]] = {}
    sources: dict[str, str] = {}
    for r in rows:
        by_lang.setdefault(r["lang"], []).append(r)
        sources[r["source_app"]] = r["license"]

    t0 = time.time()
    # Run 2 languages concurrently to stay well inside Adaption latency/rate limits
    with ThreadPoolExecutor(max_workers=2) as pool:
        lang_results = list(pool.map(lambda lc: _eval_lang(lc, by_lang[lc]), LANGUAGES.keys()))
    elapsed = round(time.time() - t0, 1)

    all_rows_out = [row for lr in lang_results for row in lr["rows"]]
    by_lang_summary = {
        lr["lang"]: {
            "old_checks": lr["old_checks"],
            "naive_prompt": lr["naive_prompt"],
            "bhashakit": lr["bhashakit"],
        }
        for lr in lang_results
    }
    overall = {
        key: _score_predictions(all_rows_out, lambda r, k=key: r[k])
        for key in ("old_checks", "naive_prompt", "bhashakit")
    }

    by_err: dict[str, dict[str, Any]] = {}
    for r in all_rows_out:
        if r["expected"] != "different":
            continue
        et = r["error_type"]
        bucket = by_err.setdefault(et, {"caught": 0, "total": 0, "unseen_category": r["unseen_category"]})
        bucket["total"] += 1
        if r["bhashakit"] == "different":
            bucket["caught"] += 1
    for et, st in by_err.items():
        st["catch_rate"] = round(100.0 * st["caught"] / st["total"], 1) if st["total"] else 0.0

    # Collect false alarms and missed catches for transparent error analysis
    false_alarms = [r for r in all_rows_out if r["expected"] == "same" and r["bhashakit"] == "different"]
    missed = [r for r in all_rows_out if r["expected"] == "different" and r["bhashakit"] != "different"]

    report = {
        "dataset": "ml/data/eval/meaning_sealed.jsonl",
        "total_pairs": len(rows),
        "sources": sources,
        "meaning_model": os.getenv("MEANING_MODEL", "glm-5.2"),
        "naive_model": NAIVE_MODEL,
        "elapsed_seconds": elapsed,
        "overall": overall,
        "by_language": by_lang_summary,
        "by_error_type": by_err,
        "false_alarm_examples": false_alarms[:10],
        "missed_examples": missed[:10],
    }
    RESULTS_PATH.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print_report(report)
    print(f"\nSaved full sealed results to {RESULTS_PATH} ({elapsed}s)")


if __name__ == "__main__":
    main()
