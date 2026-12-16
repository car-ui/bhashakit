"""Upload the zero-leakage Semantic Meaning Guard SFT dataset to Adaption Labs,
register a Semantic Meaning Custom Eval judge, and launch AutoScientist v4.
"""

from __future__ import annotations

import json
import os
import time
from pathlib import Path

from adaption import Adaption
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / "api" / ".env")
RUNS_PATH = ROOT / "ml" / "data" / "runs.json"
MEANING_CSV = ROOT / "ml" / "data" / "sft" / "meaning_guard_train.csv"

CUSTOM_EVAL_JUDGE_PROMPT = (
    "You are evaluating an Indian-language localization Semantic Meaning Guard model. "
    "The user prompt contains an English source UI string and an Indian-language translation. "
    "Score the candidate JSON response using a whole number (integer) from 0 to 10 based on: "
    "(1) Valid JSON with keys 'reads_as', 'verdict', and 'reason'; "
    "(2) Accurate literal English back-translation in 'reads_as'; "
    "(3) Exact agreement with the reference 'verdict' ('same' vs 'different') — catching polarity flips, "
    "dropped negations, action reversals, number swaps, and time-unit swaps without false alarms."
)


def _load_runs() -> dict:
    return json.loads(RUNS_PATH.read_text(encoding="utf-8")) if RUNS_PATH.exists() else {}


def _save_runs(data: dict) -> None:
    RUNS_PATH.parent.mkdir(parents=True, exist_ok=True)
    RUNS_PATH.write_text(json.dumps(data, indent=2), encoding="utf-8")


def main() -> None:
    if not os.getenv("ADAPTION_API_KEY"):
        raise SystemExit("Set ADAPTION_API_KEY in api/.env first")
    if not MEANING_CSV.exists():
        raise SystemExit(f"Run python ml/build_meaning_sft.py first ({MEANING_CSV} missing)")

    client = Adaption()
    runs = _load_runs()

    # 1. Upload dataset to Adaption Adaptive Data
    ds_id = runs.get("meaning_dataset_id")
    if not ds_id:
        up = client.datasets.upload_file(
            str(MEANING_CSV),
            name="bhashakit-meaning-guard-sft-v1",
            processing_mode="raw",
            column_mapping={"prompt": "prompt", "completion": "completion"},
        )
        ds_id = up.dataset_id
        runs["meaning_dataset_id"] = ds_id
        _save_runs(runs)
        print(f"Uploaded meaning dataset_id={ds_id}")
    else:
        print(f"Reusing existing meaning_dataset_id={ds_id}")

    # Poll until dataset is ready (usually a few seconds for raw 2,400 rows)
    for _ in range(30):
        st = client.datasets.get_status(ds_id)
        status = getattr(st, "status", "unknown")
        rows = getattr(st, "row_count", None)
        print(f"  dataset status={status} rows={rows}")
        runs["meaning_dataset_status"] = status
        runs["meaning_dataset_rows"] = rows
        _save_runs(runs)
        if status in ("succeeded", "ready", "completed"):
            break
        if status == "failed":
            raise SystemExit(f"Dataset processing failed: {getattr(st, 'error_data', None)}")
        time.sleep(3)

    # 2. Register Semantic Meaning Custom Eval Judge on this dataset
    if not runs.get("meaning_custom_eval_id"):
        try:
            ce = client.datasets.custom_evals.create(
                ds_id,
                name="bhashakit-semantic-meaning-guard-eval",
                judge_prompt=CUSTOM_EVAL_JUDGE_PROMPT,
            )
            runs["meaning_custom_eval_id"] = getattr(ce, "id", None)
            _save_runs(runs)
            print(f"Registered custom eval id={runs['meaning_custom_eval_id']}")
        except Exception as exc:
            print(f"Custom eval registration note: {exc}")

    # 3. Launch AutoScientist v4 (compact Qwen3.5-4B Semantic Meaning Guard)
    if not runs.get("meaning_run_id"):
        run = client.autoscientist.create(
            dataset_id=ds_id,
            model="Qwen/Qwen3.5-4B",
            training_method="instruction",
            max_iterations=3,
            idempotency_key="bhashakit-meaning-guard-v4",
        )
        runs["meaning_run_id"] = run.id
        runs["meaning_base_model"] = "Qwen/Qwen3.5-4B"
        runs["meaning_run_status"] = run.status
        _save_runs(runs)
        print(f"Launched AutoScientist v4 run_id={run.id} status={run.status}")
    else:
        r = client.autoscientist.get(runs["meaning_run_id"])
        runs["meaning_run_status"] = r.status
        runs["meaning_best_win_rate"] = getattr(r, "best_win_rate", None)
        _save_runs(runs)
        print(f"Existing AutoScientist v4 run_id={r.id} status={r.status} win_rate={runs['meaning_best_win_rate']}")


if __name__ == "__main__":
    main()
