import json
import statistics
from pathlib import Path

from sacrebleu.metrics import CHRF

from bhashakit.checks import run_checks
from bhashakit.context import compute_max_len, context_from_key
from bhashakit.languages import LANGUAGES, get_language
from bhashakit.mask import mask

EVAL_PATH = Path(__file__).resolve().parent / "data" / "eval" / "eval.jsonl"

PRICING = {
    "qwen3.5-397b": (0.55, 3.50),
    "deepseek-v4-flash": (0.045, 0.14),
    "gemma-4-26b-a4b-it": (0.077, 0.26),
}


def _eval_key_lookup() -> dict[tuple[str, str], str]:
    if not EVAL_PATH.exists():
        return {}
    lookup: dict[tuple[str, str], str] = {}
    for line in EVAL_PATH.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        r = json.loads(line)
        lookup[(r["lang"], r["en"])] = r.get("key", "")
    return lookup


def score_predictions(preds: list[dict]) -> dict:
    chrf_metric = CHRF(word_order=2)
    key_lookup = _eval_key_lookup()
    by_lang: dict[str, dict] = {}
    all_refs: list[str] = []
    all_hyps: list[str] = []
    ph_safe_total = 0
    script_ok_total = 0
    length_checked_total = 0
    too_long_total = 0
    latencies: list[float] = []
    total_credits = 0.0

    for lang in LANGUAGES:
        sub = [p for p in preds if p["lang"] == lang]
        if not sub:
            continue
        lang_meta = get_language(lang)
        refs = [p["ref"] for p in sub]
        hyps = [p["pred"] for p in sub]
        all_refs.extend(refs)
        all_hyps.extend(hyps)

        ph_ok = 0
        sc_ok = 0
        for p in sub:
            m_src = mask(p["en"])
            m_hyp = mask(p["pred"])
            ph_pass = sorted(m_src.tokens) == sorted(m_hyp.tokens)
            if ph_pass:
                ph_ok += 1
                ph_safe_total += 1
            key = p.get("key") or key_lookup.get((lang, p["en"]), "")
            ctx = context_from_key(key)
            max_len = compute_max_len(ctx, p["en"], lang_meta.length_factor)
            chks = run_checks(m_src.masked, m_hyp.masked, m_src.tokens, m_src.prefix, lang, [], max_len=max_len)
            sc_chk = next((c for c in chks if c["name"] == "script_ok"), None)
            if sc_chk and sc_chk["ok"]:
                sc_ok += 1
                script_ok_total += 1
            len_chk = next((c for c in chks if c["name"] == "too_long"), None)
            if len_chk is not None:
                length_checked_total += 1
                if not len_chk["ok"]:
                    too_long_total += 1
            latencies.append(float(p.get("latency_ms", 0)))
            usage = p.get("usage", {})
            pin, pout = PRICING.get(p.get("model", ""), (0.0, 0.0))
            total_credits += (usage.get("prompt_tokens", 0) * pin + usage.get("completion_tokens", 0) * pout) / 1_000_000

        by_lang[lang] = {
            "chrf": round(chrf_metric.corpus_score(hyps, [refs]).score, 2),
            "placeholder_safe": round(100.0 * ph_ok / len(sub), 1),
            "script_ok": round(100.0 * sc_ok / len(sub), 1),
        }

    n = len(preds) or 1
    too_long_pct = round(100.0 * too_long_total / length_checked_total, 1) if length_checked_total else 0.0
    overall = {
        "chrf": round(chrf_metric.corpus_score(all_hyps, [all_refs]).score, 2) if all_hyps else 0.0,
        "placeholder_safe": round(100.0 * ph_safe_total / n, 1),
        "script_ok": round(100.0 * script_ok_total / n, 1),
        "too_long": too_long_pct,
        "latency_ms_p50": round(statistics.median(latencies), 1) if latencies else 0.0,
        "credits_per_1k": round((total_credits / n) * 1000, 4),
    }
    return {"overall": overall, "by_language": by_lang}
