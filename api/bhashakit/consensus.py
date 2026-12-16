from collections import Counter


def _char_ngrams(text: str, n: int = 4) -> Counter[str]:
    clean = " ".join(text.split())
    if not clean:
        return Counter()
    grams: Counter[str] = Counter()
    for order in range(1, n + 1):
        if len(clean) < order:
            continue
        for i in range(len(clean) - order + 1):
            grams[f"{order}:{clean[i : i + order]}"] += 1
    return grams


def _chrf_like_score(hyp: str, ref: str, beta: float = 2.0) -> float:
    """Fast pure-Python character 1..4-gram F-beta similarity (chrF proxy, 0..100)."""
    if hyp == ref:
        return 100.0
    h_grams = _char_ngrams(hyp)
    r_grams = _char_ngrams(ref)
    if not h_grams or not r_grams:
        return 0.0
    overlap = sum((h_grams & r_grams).values())
    if overlap == 0:
        return 0.0
    prec = overlap / sum(h_grams.values())
    rec = overlap / sum(r_grams.values())
    b2 = beta * beta
    return 100.0 * (1.0 + b2) * prec * rec / (b2 * prec + rec)


def rank_mbr_candidates(candidates: list[str]) -> list[int]:
    """Return candidate indices ordered from highest to lowest expected chrF consensus."""
    if len(candidates) <= 1:
        return list(range(len(candidates)))
    scored: list[tuple[float, int]] = []
    for i, hyp in enumerate(candidates):
        total = 0.0
        for j, ref in enumerate(candidates):
            if i != j:
                total += _chrf_like_score(hyp, ref)
        scored.append((total / (len(candidates) - 1), i))
    scored.sort(key=lambda pair: (-pair[0], pair[1]))
    return [idx for _, idx in scored]


def select_mbr_candidate(candidates: list[str]) -> int:
    """Return index of candidate maximizing expected chrF consensus against peers."""
    if len(candidates) <= 1:
        return 0
    return rank_mbr_candidates(candidates)[0]
