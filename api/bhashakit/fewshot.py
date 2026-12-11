import json
import re
from pathlib import Path
from typing import Any

from rank_bm25 import BM25Okapi

_WORD_RE = re.compile(r"[a-z0-9]+")
_CACHE: dict[str, tuple[list[dict[str, str]], BM25Okapi] | None] = {}
_DATA_DIR = Path(__file__).resolve().parent / "data" / "fewshot"


def _load_index(lang: str) -> tuple[list[dict[str, str]], BM25Okapi] | None:
    if lang in _CACHE:
        return _CACHE[lang]
    path = _DATA_DIR / f"{lang}.jsonl"
    if not path.exists():
        _CACHE[lang] = None
        return None
    rows: list[dict[str, str]] = []
    corpus: list[list[str]] = []
    with path.open("r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            try:
                obj = json.loads(line)
            except json.JSONDecodeError:
                continue
            en = str(obj.get("en", "")).strip()
            t = str(obj.get("t", "")).strip()
            if en and t:
                rows.append({"en": en, "t": t})
                corpus.append(_WORD_RE.findall(en.lower()))
    if not rows:
        _CACHE[lang] = None
        return None
    index = BM25Okapi(corpus)
    _CACHE[lang] = (rows, index)
    return _CACHE[lang]


def retrieve_fewshot(units: list[Any], lang: str, limit: int = 12) -> list[dict[str, str]]:
    loaded = _load_index(lang)
    if loaded is None:
        return []
    rows, index = loaded
    unit_texts = {getattr(u, "text", "").strip().casefold() for u in units}
    best_by_idx: dict[int, float] = {}

    for u in units:
        text = getattr(u, "text", "")
        query_tokens = _WORD_RE.findall(text.lower())
        if not query_tokens:
            continue
        scores = index.get_scores(query_tokens)
        top_indices = sorted(range(len(scores)), key=lambda i: scores[i], reverse=True)[:5]
        added = 0
        for idx in top_indices:
            if scores[idx] <= 0:
                break
            if rows[idx]["en"].strip().casefold() in unit_texts:
                continue
            prev = best_by_idx.get(idx, -1.0)
            if scores[idx] > prev:
                best_by_idx[idx] = float(scores[idx])
            added += 1
            if added >= 2:
                break

    ranked = sorted(best_by_idx.items(), key=lambda kv: kv[1], reverse=True)[:limit]
    return [rows[idx] for idx, _ in ranked]
