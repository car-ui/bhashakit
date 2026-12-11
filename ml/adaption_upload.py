import json
import os
from pathlib import Path

from adaption import Adaption
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / "api" / ".env")
RUNS_PATH = Path(__file__).resolve().parent / "data" / "runs.json"
TRAIN_CSV = Path(__file__).resolve().parent / "data" / "sft" / "train.csv"


def _load_runs() -> dict:
    if RUNS_PATH.exists():
        return json.loads(RUNS_PATH.read_text(encoding="utf-8"))
    return {}


def _save_runs(data: dict) -> None:
    RUNS_PATH.parent.mkdir(parents=True, exist_ok=True)
    RUNS_PATH.write_text(json.dumps(data, indent=2), encoding="utf-8")


def main() -> None:
    if not os.getenv("ADAPTION_API_KEY"):
        raise SystemExit("Set ADAPTION_API_KEY in api/.env first")
    client = Adaption()
    up = client.datasets.upload_file(
        str(TRAIN_CSV),
        name="bhashakit-ui-sft-v1",
        processing_mode="raw",
        column_mapping={"prompt": "prompt", "completion": "completion"},
    )
    ds_id = up.dataset_id
    runs = _load_runs()
    runs["dataset_id"] = ds_id
    _save_runs(runs)
    st = client.datasets.get_status(ds_id)
    runs["dataset_status"] = st.status
    runs["dataset_row_count"] = getattr(st, "row_count", None)
    _save_runs(runs)
    print(f"Uploaded dataset_id={ds_id} status={st.status} rows={runs['dataset_row_count']}")
    if st.status == "failed":
        print("Error data:", getattr(st, "error_data", None))


if __name__ == "__main__":
    main()
