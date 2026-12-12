import json
import re
from pathlib import Path
from typing import Any

from rank_bm25 import BM25Okapi

_WORD_RE = re.compile(r"[a-z0-9]+")
_PH_RE = re.compile(r"\{[^{}]+\}|%[0-9$]*[sdif]|%s|%d")
_CACHE: dict[str, tuple[list[dict[str, str]], list[int], BM25Okapi] | None] = {}
_DATA_DIR = Path(__file__).resolve().parent / "data" / "fewshot"


def _tokenize(text: str) -> tuple[list[str], int]:
    """Build hybrid word + bigram + stem-prefix + placeholder tokens for BM25 retrieval."""
    words = _WORD_RE.findall(text.lower())
    tokens = list(words)
    for i in range(len(words) - 1):
        tokens.append(f"b:{words[i]}_{words[i + 1]}")
    for w in words:
        if len(w) >= 5:
            tokens.append(f"p:{w[:4]}")
        if len(w) >= 7:
            tokens.append(f"s:{w[-4:]}")
    if _PH_RE.search(text):
        tokens.append("__ph__")
    return tokens, len(words)


def _load_index(lang: str) -> tuple[list[dict[str, str]], list[int], BM25Okapi] | None:
    if lang in _CACHE:
        return _CACHE[lang]
    path = _DATA_DIR / f"{lang}.jsonl"
    if not path.exists():
        _CACHE[lang] = None
        return None
    rows: list[dict[str, str]] = []
    word_counts: list[int] = []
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
                toks, wc = _tokenize(en)
                rows.append({"en": en, "t": t})
                word_counts.append(wc)
                corpus.append(toks)
    if not rows:
        _CACHE[lang] = None
        return None
    index = BM25Okapi(corpus)
    _CACHE[lang] = (rows, word_counts, index)
    return _CACHE[lang]


def retrieve_fewshot(units: list[Any], lang: str, limit: int = 24) -> list[dict[str, str]]:
    """Retrieve diverse, length-matched few-shot UI pairs across every unit in the batch."""
    loaded = _load_index(lang)
    if loaded is None:
        return []
    rows, word_counts, index = loaded
    unit_texts = {getattr(u, "text", "").strip().casefold() for u in units}
    per_unit_candidates: list[list[tuple[float, int]]] = []

    for u in units:
        text = getattr(u, "text", "")
        query_tokens, q_wc = _tokenize(text)
        if not query_tokens:
            continue
        scores = index.get_scores(query_tokens)
        top_indices = sorted(range(len(scores)), key=lambda i: scores[i], reverse=True)[:12]
        cands: list[tuple[float, int]] = []
        for idx in top_indices:
            if scores[idx] <= 0:
                break
            if rows[idx]["en"].strip().casefold() in unit_texts:
                continue
            adj = float(scores[idx]) / (1.0 + 0.12 * abs(q_wc - word_counts[idx]))
            cands.append((adj, idx))
        cands.sort(key=lambda pair: pair[0], reverse=True)
        if cands:
            per_unit_candidates.append(cands[:3])

    chosen: dict[int, float] = {}
    for rank in range(3):
        if len(chosen) >= limit:
            break
        round_picks: list[tuple[float, int]] = []
        for cands in per_unit_candidates:
            for sc, idx in cands[rank:]:
                if idx not in chosen:
                    round_picks.append((sc, idx))
                    break
        round_picks.sort(key=lambda pair: pair[0], reverse=True)
        for sc, idx in round_picks:
            if idx not in chosen:
                chosen[idx] = sc
                if len(chosen) >= limit:
                    break

    ranked = sorted(chosen.items(), key=lambda kv: kv[1], reverse=True)[:limit]
    return [rows[idx] for idx, _ in ranked]
