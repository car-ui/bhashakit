import csv
import json
import os
import sys
from pathlib import Path

from adaption import Adaption
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / "api" / ".env")
RUNS_PATH = Path(__file__).resolve().parent / "data" / "runs.json"
TRAIN_CSV = Path(__file__).resolve().parent / "data" / "sft" / "train.csv"
SAMPLE_CSV = Path(__file__).resolve().parent / "data" / "sft" / "adapt_sample.csv"


def main() -> None:
    if not os.getenv("ADAPTION_API_KEY"):
        raise SystemExit("Set ADAPTION_API_KEY in api/.env first")

    # Build a 1,000-row sample CSV
    with TRAIN_CSV.open("r", encoding="utf-8", newline="") as fin:
        reader = list(csv.reader(fin))
    header, rows = reader[0], reader[1:1001]
    with SAMPLE_CSV.open("w", encoding="utf-8", newline="") as fout:
        writer = csv.writer(fout, quoting=csv.QUOTE_ALL)
        writer.writerow(header)
        writer.writerows(rows)

    client = Adaption()
    runs = json.loads(RUNS_PATH.read_text(encoding="utf-8")) if RUNS_PATH.exists() else {}

    ds2_id = runs.get("adapt_dataset_id")
    if not ds2_id:
        up = client.datasets.upload_file(
            str(SAMPLE_CSV),
            name="bhashakit-ui-adapt-1k",
            processing_mode="adapt",
            column_mapping={"prompt": "prompt", "completion": "completion"},
        )
        ds2_id = up.dataset_id
        runs["adapt_dataset_id"] = ds2_id
        RUNS_PATH.write_text(json.dumps(runs, indent=2), encoding="utf-8")
        print(f"Uploaded adapt sample dataset_id={ds2_id}")

    if "--status" in sys.argv:
        ev = client.datasets.get_evaluation(ds2_id)
        ev_dict = ev.model_dump() if hasattr(ev, "model_dump") else {"status": getattr(ev, "status", None), "quality": str(getattr(ev, "quality", None))}
        runs["adaptive_data_eval"] = ev_dict
        RUNS_PATH.write_text(json.dumps(runs, indent=2, default=str), encoding="utf-8")
        print("Evaluation:", json.dumps(ev_dict, indent=2, default=str))
        return

    if "--run" in sys.argv:
        res = client.datasets.run(
            ds2_id,
            column_mapping={"prompt": "prompt", "completion": "completion"},
            estimate=False,
        )
        runs["adapt_run_id"] = getattr(res, "run_id", None)
        RUNS_PATH.write_text(json.dumps(runs, indent=2), encoding="utf-8")
        print("Started Adaptive Data run:", res)
        return

    est = client.datasets.run(
        ds2_id,
        column_mapping={"prompt": "prompt", "completion": "completion"},
        estimate=True,
    )
    print("Estimate response:", est)


if __name__ == "__main__":
    main()
