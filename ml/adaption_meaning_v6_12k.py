"""Build a 12,000-row zero-leakage Meaning Guard v2 SFT dataset, upload to Adaption,
and launch AutoScientist v6 on nvidia/NVIDIA-Nemotron-3-Super-120B-A12B-BF16.
"""

from __future__ import annotations

import csv
import json
import random
import sys
import time
from pathlib import Path

from adaption import Adaption
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / "api" / ".env")
sys.path.insert(0, str(ROOT / "ml"))

import build_meaning_sft as bms  # noqa: E402

RUNS_PATH = ROOT / "ml" / "data" / "runs.json"


def main() -> None:
    forbidden: set[str] = set()
    for p in (bms.SEALED_EVAL, bms.HELD_OUT_EVAL):
        if p.exists():
            for line in p.read_text(encoding="utf-8").splitlines():
                if not line.strip():
                    continue
                obj = json.loads(line)
                for k in ("en", "orig_en", "english"):
                    if obj.get(k):
                        forbidden.add(str(obj[k]).strip().lower())

    raw = [
        json.loads(line)
        for line in bms.CLEAN_TRAIN.read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]
    rng = random.Random(202612)
    sft_rows: list[dict[str, str]] = []
    per_lang: dict[str, dict[str, int]] = {}

    for lc in bms.LANGUAGES:
        pool = [
            r
            for r in raw
            if r["lang"] == lc
            and 10 <= len(r["en"]) <= 220
            and r["en"].strip().lower() not in forbidden
        ]
        rng.shuffle(pool)
        negs: list[dict[str, str]] = []
        used: set[str] = set()

        # 1) Subtle English-perturbed negatives (authentic human Indic strings untouched)
        for r in pool:
            if len(negs) >= 1000:
                break
            en_orig = r["en"].strip()
            tgt = r["tgt"].strip()
            if en_orig.lower() in used:
                continue
            pert = bms._perturb_english(en_orig)
            if not pert:
                continue
            en_mut, _cat, reason = pert
            if en_mut.strip().lower() in forbidden:
                continue
            used.add(en_orig.lower())
            comp = json.dumps({"reads_as": en_orig, "verdict": "different", "reason": reason}, ensure_ascii=False)
            negs.append({"prompt": bms._format_prompt(lc, en_mut, tgt), "completion": comp})

        # 2) Top up to 1,000 negatives/lang with wrong-key mismatches (exact ground-truth reads_as)
        unused_pool = [r for r in pool if r["en"].strip().lower() not in used]
        idx = 0
        while len(negs) < 1000 and idx + 1 < len(unused_pool):
            r_src = unused_pool[idx]
            r_tgt = unused_pool[idx + 1]
            idx += 2
            en_src = r_src["en"].strip()
            en_tgt_true = r_tgt["en"].strip()
            tgt = r_tgt["tgt"].strip()
            if en_src.lower() == en_tgt_true.lower():
                continue
            used.add(en_src.lower())
            used.add(en_tgt_true.lower())
            comp = json.dumps(
                {
                    "reads_as": en_tgt_true,
                    "verdict": "different",
                    "reason": "Mismatched translation key: target translates a completely different UI string.",
                },
                ensure_ascii=False,
            )
            negs.append({"prompt": bms._format_prompt(lc, en_src, tgt), "completion": comp})

        # 3) 1,000 untouched human positive pairs/lang
        pos: list[dict[str, str]] = []
        for r in pool:
            if len(pos) >= 1000:
                break
            en_orig = r["en"].strip()
            tgt = r["tgt"].strip()
            if en_orig.lower() in used:
                continue
            used.add(en_orig.lower())
            comp = json.dumps(
                {
                    "reads_as": en_orig,
                    "verdict": "same",
                    "reason": "Translation preserves the English meaning, polarity, and values.",
                },
                ensure_ascii=False,
            )
            pos.append({"prompt": bms._format_prompt(lc, en_orig, tgt), "completion": comp})

        per_lang[lc] = {"same": len(pos), "different": len(negs)}
        sft_rows.extend(pos)
        sft_rows.extend(negs)

    rng.shuffle(sft_rows)
    bms.OUT_DIR.mkdir(parents=True, exist_ok=True)
    out_csv = bms.OUT_DIR / "meaning_guard_v2_12k.csv"
    with out_csv.open("w", encoding="utf-8", newline="") as f:
        w = csv.writer(f, quoting=csv.QUOTE_ALL)
        w.writerow(["prompt", "completion"])
        for row in sft_rows:
            w.writerow([row["prompt"], row["completion"]])
    print(f"Wrote {out_csv} ({len(sft_rows)} rows): {per_lang}")

    client = Adaption()
    runs = json.loads(RUNS_PATH.read_text(encoding="utf-8")) if RUNS_PATH.exists() else {}

    ds_id = runs.get("v6_dataset_id")
    if not ds_id:
        up = client.datasets.upload_file(
            str(out_csv),
            name="bhashakit-meaning-guard-sft-v2-12k",
            processing_mode="raw",
            column_mapping={"prompt": "prompt", "completion": "completion"},
        )
        ds_id = up.dataset_id
        runs["v6_dataset_id"] = ds_id
        runs["v6_dataset_rows"] = len(sft_rows)
        RUNS_PATH.write_text(json.dumps(runs, indent=2), encoding="utf-8")
        print(f"Uploaded ds_id={ds_id}")

    for _ in range(40):
        st = client.datasets.get_status(ds_id)
        print(f"  dataset status={st.status} rows={getattr(st, 'row_count', None)}")
        if st.status in ("succeeded", "ready", "completed"):
            break
        if st.status == "failed":
            raise SystemExit(f"Dataset failed: {getattr(st, 'error_data', None)}")
        time.sleep(3)

    run = client.autoscientist.create(
        dataset_id=ds_id,
        model="nvidia/NVIDIA-Nemotron-3-Super-120B-A12B-BF16",
        training_method="instruction",
        max_iterations=2,
        idempotency_key="bhashakit-meaning-guard-nemotron-120b-v6-12k",
    )
    runs["v6_run_id"] = run.id
    runs["v6_base_model"] = "nvidia/NVIDIA-Nemotron-3-Super-120B-A12B-BF16"
    runs["v6_run_status"] = run.status
    RUNS_PATH.write_text(json.dumps(runs, indent=2), encoding="utf-8")
    print(f"LAUNCHED AutoScientist v6 run_id={run.id} status={run.status}")


if __name__ == "__main__":
    main()
