import json
import re
from datetime import datetime, timezone
from pathlib import Path

from bhashakit.languages import LANGUAGES
from bhashakit.mask import mask
from score import PRICING, score_predictions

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
    by_sys_key = {
        sys_id: {(p["lang"], p["en"]): p["pred"] for p in preds}
        for sys_id, preds in system_preds.items()
    }
    naive_map = by_sys_key.get("naive:qwen3.5-397b", {})
    base_map = by_sys_key.get("base:qwen3.5-4b", {})
    best_map = by_sys_key.get("bhashakit+fewshot:deepseek-v4.1-flash-1017", {})

    def _is_failure(en: str, pred: str | None) -> bool:
        if not pred:
            return False
        if pred.strip().casefold() == en.strip().casefold():
            return True
        if sorted(mask(en).tokens) != sorted(mask(pred).tokens):
            return True
        return False

    examples: list[dict] = []
    for lang in LANGUAGES:
        cands = [p for p in first_sys if p["lang"] == lang and len(p["en"]) <= 95]
        picked = next(
            (
                p for p in cands
                if (_is_failure(p["en"], base_map.get((lang, p["en"]))) or _is_failure(p["en"], naive_map.get((lang, p["en"]))))
                and not _is_failure(p["en"], best_map.get((lang, p["en"])))
            ),
            None,
        )
        if picked is None:
            picked = next(
                (
                    p for p in cands
                    if best_map.get((lang, p["en"]), "") != naive_map.get((lang, p["en"]), "")
                ),
                cands[0] if cands else None,
            )
        if picked is None:
            continue
        outputs = {
            sys_id: mapping[(lang, picked["en"])]
            for sys_id, mapping in by_sys_key.items()
            if (lang, picked["en"]) in mapping
        }
        examples.append({
            "lang": lang,
            "en": picked["en"],
            "ref": picked["ref"],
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
        model_key = sys_id.split(":", 1)[-1]
        if kind in ("base", "finetuned") or (model_key not in PRICING and scored["overall"].get("credits_per_1k", 0) == 0.0):
            scored["overall"]["credits_per_1k"] = None
        systems.append({
            "id": sys_id,
            "label": sys_id,
            "kind": kind,
            **scored,
        })
    systems.sort(key=lambda s: s["overall"]["chrf"], reverse=True)

    fewshot_count = 0
    fewshot_dir = ROOT / "api" / "bhashakit" / "data" / "fewshot"
    for fpath in fewshot_dir.glob("*.jsonl"):
        fewshot_count += sum(1 for l in fpath.read_text(encoding="utf-8").splitlines() if l.strip())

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
            "rows_sft_v2": runs.get("v2_dataset_rows", 29265),
            "rows_fewshot": fewshot_count,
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
            "v2_dataset_id": runs.get("v2_dataset_id", ""),
            "v2_dataset_rows": runs.get("v2_dataset_rows", 0),
            "v2_run_id": runs.get("v2_run_id", ""),
            "v2_base_model": runs.get("v2_base_model", ""),
            "v2_status": runs.get("v2_run_status", ""),
            "v3_run_id": runs.get("v3_run_id", ""),
            "v3_base_model": runs.get("v3_base_model", ""),
            "v3_status": runs.get("v3_run_status", ""),
            "v2_retrieval_index": runs.get("v2_retrieval_index"),
            "custom_eval": runs.get("custom_eval"),
            "stack_id": runs.get("stack_id", ""),
            "stack_model_id": runs.get("stack_model_id", ""),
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
