import json
import random
import re
import shutil
from pathlib import Path

from bhashakit.languages import LANGUAGES

ROOT = Path(__file__).resolve().parent.parent
CLEAN_DIR = Path(__file__).resolve().parent / "data" / "clean"
EVAL_DIR = Path(__file__).resolve().parent / "data" / "eval"
FEWSHOT_DIR = ROOT / "api" / "bhashakit" / "data" / "fewshot"
SOURCES_MD = Path(__file__).resolve().parent / "data" / "SOURCES.md"

_NORM_RE = re.compile(r"[^a-z0-9]+")


def norm_en(text: str) -> str:
    return _NORM_RE.sub("", text.lower())


def _word_count(text: str) -> int:
    return len(text.split())


def split_dataset(rows: list[dict], seed: int = 13) -> tuple[list[dict], list[dict]]:
    rng = random.Random(seed)
    eval_rows: list[dict] = []
    eval_norms: set[str] = set()

    for lang in LANGUAGES:
        pool = [r for r in rows if r["lang"] == lang and 3 <= _word_count(r["en"]) <= 30]
        aosp = [r for r in pool if "aosp-mirror" in r["source"]]
        non_aosp = [r for r in pool if "aosp-mirror" not in r["source"]]
        rng.shuffle(aosp)
        rng.shuffle(non_aosp)

        picked = non_aosp[:25]
        need = 50 - len(picked)
        picked.extend(aosp[:need])
        if len(picked) < 50:
            picked.extend(non_aosp[25 : 25 + (50 - len(picked))])

        for r in picked:
            eval_rows.append(r)
            eval_norms.add(norm_en(r["en"]))

    train_rows = [r for r in rows if norm_en(r["en"]) not in eval_norms]
    return eval_rows, train_rows


def main() -> None:
    EVAL_DIR.mkdir(parents=True, exist_ok=True)
    FEWSHOT_DIR.mkdir(parents=True, exist_ok=True)

    rows = [
        json.loads(line)
        for line in (CLEAN_DIR / "all.jsonl").read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]
    eval_rows, train_rows = split_dataset(rows, seed=13)

    with (EVAL_DIR / "eval.jsonl").open("w", encoding="utf-8") as f:
        for r in eval_rows:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")

    with (CLEAN_DIR / "train.jsonl").open("w", encoding="utf-8") as f:
        for r in train_rows:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")

    for lang in LANGUAGES:
        lang_rows = [r for r in train_rows if r["lang"] == lang and len(r["en"]) <= 120]
        non_aosp = [r for r in lang_rows if "aosp-mirror" not in r["source"]]
        aosp = [r for r in lang_rows if "aosp-mirror" in r["source"]]
        selected = (non_aosp + aosp)[:3000]
        with (FEWSHOT_DIR / f"{lang}.jsonl").open("w", encoding="utf-8") as f:
            for r in selected:
                f.write(json.dumps({"en": r["en"], "t": r["tgt"]}, ensure_ascii=False) + "\n")
        print(f"Fewshot {lang}: {len(selected)} rows")

    if SOURCES_MD.exists():
        shutil.copyfile(SOURCES_MD, FEWSHOT_DIR / "SOURCES.md")

    print(f"Eval: {len(eval_rows)} rows | Train: {len(train_rows)} rows")


if __name__ == "__main__":
    main()
