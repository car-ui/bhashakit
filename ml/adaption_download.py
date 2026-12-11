import json
import os
import tarfile
from pathlib import Path

from adaption import Adaption
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / "api" / ".env")
RUNS_PATH = Path(__file__).resolve().parent / "data" / "runs.json"
OUT_TAR = Path(__file__).resolve().parent / "out" / "adapter.tar.zst"


def main() -> None:
    if not os.getenv("ADAPTION_API_KEY"):
        raise SystemExit("Set ADAPTION_API_KEY in api/.env first")
    runs = json.loads(RUNS_PATH.read_text(encoding="utf-8"))
    run_id = runs["run_id"]
    ds_id = runs["dataset_id"]

    client = Adaption()
    st = client.datasets.get_status(ds_id)
    runs["dataset_status"] = st.status
    runs["dataset_row_count"] = getattr(st, "row_count", 15000)

    OUT_TAR.parent.mkdir(parents=True, exist_ok=True)
    client.autoscientist.download(run_id).write_to_file(str(OUT_TAR))
    print(f"Downloaded adapter to {OUT_TAR} ({OUT_TAR.stat().st_size} bytes)")

    import io
    import zstandard

    with OUT_TAR.open("rb") as f:
        raw = zstandard.ZstdDecompressor().stream_reader(f).read()
    with tarfile.open(fileobj=io.BytesIO(raw), mode="r:") as tf:
        names = tf.getnames()
        print("Archive files:", names)
        cfg_member = next((n for n in names if n.endswith("adapter_config.json")), None)
        if cfg_member:
            cfg = json.loads(tf.extractfile(cfg_member).read().decode("utf-8"))
            print("base_model_name_or_path:", cfg.get("base_model_name_or_path"))
            runs["adapter_base_model"] = cfg.get("base_model_name_or_path")

    RUNS_PATH.write_text(json.dumps(runs, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
