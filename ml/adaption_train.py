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
    ds_id = runs["dataset_id"]

    client = Adaption()
    models = client.autoscientist.list_models().models
    for m in models:
        print(m.id, getattr(m, "display_name", ""), getattr(m, "methods", ""))

    qwen_4b = [m.id for m in models if "qwen" in m.id.lower() and "3.5" in m.id and "4b" in m.id.lower()]
    base = qwen_4b[0] if qwen_4b else models[0].id
    print("Selected base model:", base)

    run = client.autoscientist.create(
        dataset_id=ds_id,
        model=base,
        training_method="instruction",
        max_iterations=3,
        idempotency_key="bhashakit-v1",
    )
    runs["run_id"] = run.id
    runs["base_model"] = base
    runs["run_status"] = run.status
    RUNS_PATH.write_text(json.dumps(runs, indent=2), encoding="utf-8")
    print(f"Started AutoScientist run_id={run.id} status={run.status}")


if __name__ == "__main__":
    main()
