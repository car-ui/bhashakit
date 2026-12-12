import json
import os
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from dotenv import load_dotenv

from bhashakit.context import context_from_key
from bhashakit.languages import LANGUAGES, get_language
from bhashakit.llm import LLMUnavailable, call_chat
from bhashakit.pipeline import translate_batch
from bhashakit.units import Unit

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / "api" / ".env")
EVAL_PATH = Path(__file__).resolve().parent / "data" / "eval" / "eval.jsonl"
OUT_DIR = Path(__file__).resolve().parent / "out"


def _load_eval() -> list[dict]:
    return [
        json.loads(line)
        for line in EVAL_PATH.read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]


def run_naive(rows: list[dict], model: str) -> list[dict]:
    def _one(r: dict) -> dict:
        lang = get_language(r["lang"])
        prompt = f"Translate to {lang.name}: {r['en']}"
        t0 = time.perf_counter()
        try:
            content, usage = call_chat([{"role": "user", "content": prompt}], model=model, n_items=1, json_mode=False)
        except LLMUnavailable:
            content, usage = r["en"], {"prompt_tokens": 0, "completion_tokens": 0}
        ms = (time.perf_counter() - t0) * 1000
        return {
            "lang": r["lang"],
            "en": r["en"],
            "ref": r["tgt"],
            "pred": content.strip(),
            "latency_ms": ms,
            "usage": usage,
            "model": model,
        }

    with ThreadPoolExecutor(max_workers=4) as pool:
        results = []
        for idx, item in enumerate(pool.map(_one, rows), 1):
            results.append(item)
            if idx % 30 == 0:
                print(f"  naive progress: {idx}/{len(rows)}")
        return results


def run_bhashakit(rows: list[dict], model: str, use_fewshot: bool) -> list[dict]:
    prev_primary = os.environ.get("MODEL_PRIMARY")
    os.environ["MODEL_PRIMARY"] = model
    out = []
    try:
        for lang in LANGUAGES:
            lang_rows = [r for r in rows if r["lang"] == lang]
            units = [
                Unit(key=r["key"], path=[r["key"]], text=r["en"], context=context_from_key(r["key"]))
                for r in lang_rows
            ]
            for i in range(0, len(units), 10):
                chunk = units[i : i + 10]
                chunk_rows = lang_rows[i : i + 10]
                t0 = time.perf_counter()
                res = translate_batch(chunk, lang, glossary=[], use_tm=False)
                ms = (time.perf_counter() - t0) * 1000
                per_item_ms = ms / max(1, len(chunk))
                per_item_usage = {
                    "prompt_tokens": res["usage"]["prompt_tokens"] / max(1, len(chunk)),
                    "completion_tokens": res["usage"]["completion_tokens"] / max(1, len(chunk)),
                }
                for row, item in zip(chunk_rows, res["results"]):
                    out.append({
                        "lang": lang,
                        "en": row["en"],
                        "ref": row["tgt"],
                        "pred": item["translation"],
                        "latency_ms": per_item_ms,
                        "usage": per_item_usage,
                        "model": item["model"],
                    })
    finally:
        if prev_primary is not None:
            os.environ["MODEL_PRIMARY"] = prev_primary
    return out


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    rows = _load_eval()
    primary = os.getenv("MODEL_PRIMARY", "deepseek-v4.1-flash-1017")
    fallback = os.getenv("MODEL_FALLBACK", "deepseek-v4-flash")

    systems = [
        (f"bhashakit+fewshot:{primary}", lambda: run_bhashakit(rows, primary, True)),
        (f"bhashakit+fewshot:{fallback}", lambda: run_bhashakit(rows, fallback, True)),
        (f"naive:{primary}", lambda: run_naive(rows, primary)),
    ]

    for sys_id, fn in systems:
        print(f"Running eval for {sys_id}...")
        preds = fn()
        safe_name = sys_id.replace(":", "__").replace("/", "_")
        (OUT_DIR / f"{safe_name}.jsonl").write_text(
            "\n".join(json.dumps(p, ensure_ascii=False) for p in preds) + "\n",
            encoding="utf-8",
        )
        print(f"Saved {len(preds)} predictions for {sys_id}")


if __name__ == "__main__":
    main()
