import json
import re
from datetime import datetime, timezone
from pathlib import Path

from bhashakit.languages import LANGUAGES
from score import score_predictions

ROOT = Path(__file__).resolve().parent.parent
ML_DATA = Path(__file__).resolve().parent / "data"
OUT_DIR = Path(__file__).resolve().parent / "out"
WEB_EVAL = ROOT / "web" / "src" / "data" / "eval.json"


def _load_json(path: Path, default):
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    return default


def _parse_sources_md() -> list[dict]:
    md_path = ML_DATA / "SOURCES.md"
    if not md_path.exists():
        return []
    sources: list[dict] = []
    for line in md_path.read_text(encoding="utf-8").splitlines():
        if not line.startswith("| https://github.com/"):
            continue
        parts = [p.strip() for p in line.strip("|").split("|")]
        if len(parts) < 5:
            continue
        url, licence, _branch, _sha, rows_str = parts[:5]
        name = url.replace("https://github.com/", "")
        rows = int(re.sub(r"[^\d]", "", rows_str) or 0)
        sources.append({"name": name, "licence": licence, "rows": rows, "url": url})
    return sources


def _collect_examples(system_preds: dict[str, list[dict]]) -> list[dict]:
    if not system_preds:
        return []
    first_sys = next(iter(system_preds.values()))
    examples: list[dict] = []
    for lang in LANGUAGES:
        idx = next((i for i, p in enumerate(first_sys) if p["lang"] == lang and len(p["en"]) <= 80), None)
        if idx is None:
            continue
        row = first_sys[idx]
        outputs = {}
        for sys_id, preds in system_preds.items():
            if idx < len(preds):
                outputs[sys_id] = preds[idx]["pred"]
        examples.append({
            "lang": lang,
            "en": row["en"],
            "ref": row["ref"],
            "outputs": outputs,
        })
    return examples


def main() -> None:
    clean_stats = _load_json(ML_DATA / "clean" / "stats.json", {"raw": 0, "kept": 0, "dropped": {}})
    sft_stats = _load_json(ML_DATA / "sft" / "stats.json", {"total": 0, "per_language": {}})
    runs = _load_json(ML_DATA / "runs.json", {})

    systems = []
    system_preds: dict[str, list[dict]] = {}
    for jsonl in sorted(OUT_DIR.glob("*.jsonl")):
        sys_id = jsonl.stem.replace("__", ":")
        preds = [json.loads(l) for l in jsonl.read_text(encoding="utf-8").splitlines() if l.strip()]
        if not preds:
            continue
        system_preds[sys_id] = preds
        if sys_id.startswith("naive:"):
            kind = "naive"
        elif sys_id.startswith("base:"):
            kind = "base"
        elif sys_id.startswith("finetuned"):
            kind = "finetuned"
        else:
            kind = "hosted_fewshot"
        scored = score_predictions(preds)
        systems.append({
            "id": sys_id,
            "label": sys_id,
            "kind": kind,
            **scored,
        })
    systems.sort(key=lambda s: s["overall"]["chrf"], reverse=True)

    out = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "eval_set": {
            "size": 300,
            "per_language": 50,
            "note": "held-out human translations from open-source apps; zero overlap with training",
        },
        "dataset": {
            "rows_train": clean_stats.get("kept", 0),
            "rows_sft": sft_stats.get("total", 0),
            "rows_per_language": sft_stats.get("per_language", {}),
            "sources": _parse_sources_md(),
            "cleaning": clean_stats,
        },
        "adaption": {
            "dataset_id": runs.get("dataset_id", ""),
            "run_id": runs.get("run_id", ""),
            "base_model": runs.get("base_model", ""),
            "status": runs.get("run_status", "pending"),
            "best_win_rate": runs.get("best_win_rate"),
            "iterations_completed": runs.get("iterations_completed", 0),
            "adaptive_data_eval": runs.get("adaptive_data_eval"),
            "leaderboard_url": "https://adaptionlabs.ai/auto-scientist-leaderboard",
        },
        "systems": systems,
        "examples": _collect_examples(system_preds),
    }
    WEB_EVAL.write_text(json.dumps(out, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Exported {WEB_EVAL} with {len(systems)} systems, {len(out['dataset']['sources'])} sources, {len(out['examples'])} examples")


if __name__ == "__main__":
    main()
