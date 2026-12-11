import json
import os
from pathlib import Path

from adaption import Adaption
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / "api" / ".env")
RUNS_PATH = Path(__file__).resolve().parent / "data" / "runs.json"


def main() -> None:
    if not os.getenv("ADAPTION_API_KEY"):
        raise SystemExit("Set ADAPTION_API_KEY in api/.env first")
    runs = json.loads(RUNS_PATH.read_text(encoding="utf-8"))
    run_id = runs["run_id"]
    client = Adaption()
    r = client.autoscientist.get(run_id)
    runs["run_status"] = r.status
    runs["iterations_completed"] = getattr(r, "iterations_completed", 0)
    runs["best_win_rate"] = getattr(r, "best_win_rate", None)
    RUNS_PATH.write_text(json.dumps(runs, indent=2), encoding="utf-8")
    print(json.dumps(runs, indent=2))


if __name__ == "__main__":
    main()
