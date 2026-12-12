import json
import os
import time
from concurrent.futures import ThreadPoolExecutor
from typing import Any

from .checks import compute_confidence, has_blocking_failure, has_too_long, run_checks
from .consensus import select_mbr_candidate
from .fewshot import retrieve_fewshot
from .glossary import normalize_glossary
from .languages import get_language
from .llm import LLMUnavailable, _parse_json_reply, call_chat, get_fake_llm, is_fake_mode
from .mask import mask, unmask
from .prompts import build_batch_user_message, build_retry_message, build_system_prompt
from .tm import lookup_tm, lookup_tm_fuzzy, save_tm
from .units import Unit


def _add_usage(total: dict[str, int], delta: dict[str, int]) -> None:
    total["prompt_tokens"] += int(delta.get("prompt_tokens", 0) or 0)
    total["completion_tokens"] += int(delta.get("completion_tokens", 0) or 0)


def _call_model_batch(
    messages: list[dict[str, str]],
    model: str,
    items: list[dict[str, str]],
    lang: str,
    glossary: list[str],
) -> tuple[dict[str, str], dict[str, int]]:
    if is_fake_mode():
        res = get_fake_llm().translate_items(items, lang, glossary, model=model)
        return res.items, res.usage
    raw, usage = call_chat(messages, model=model, n_items=len(items))
    return _parse_json_reply(raw), usage


def translate_batch(
    units: list[Unit],
    lang: str,
    glossary: list[str] | None = None,
    use_tm: bool = True,
    model_override: str | None = None,
) -> dict[str, Any]:
    get_language(lang)
    if not (1 <= len(units) <= 25):
        raise ValueError("Batch size must be between 1 and 25 units")
    for u in units:
        if len(u.text) > 1000:
            raise ValueError(f"Unit {u.key} exceeds 1000 characters")

    clean_glossary = normalize_glossary(glossary)
    model_primary = model_override or os.getenv("MODEL_PRIMARY", "deepseek-v4.1-flash-1017")
    model_fallback = os.getenv("MODEL_FALLBACK", "deepseek-v4-flash")
    total_usage = {"prompt_tokens": 0, "completion_tokens": 0}

    masked_units = []
    results: list[dict[str, Any] | None] = [None] * len(units)
    misses: list[tuple[int, Unit, Any]] = []

    for idx, unit in enumerate(units):
        m = mask(unit.text, icu_branch=unit.icu is not None)
        masked_units.append(m)
        if use_tm:
            hit = lookup_tm(lang, unit.context, m.masked)
            if hit is not None:
                tgt_masked, tm_model = hit
                checks = run_checks(
                    m.masked,
                    tgt_masked,
                    m.tokens,
                    m.prefix,
                    lang,
                    clean_glossary,
                    unit.max_len,
                    unit.icu,
                )
                if not has_blocking_failure(checks):
                    unmasked = unmask(tgt_masked, m.tokens, prefix=m.prefix)
                    results[idx] = {
                        "key": unit.key,
                        "translation": unmasked,
                        "status": "cached",
                        "checks": checks,
                        "source": "tm",
                        "model": tm_model,
                        "attempts": 0,
                        "confidence": compute_confidence(checks, 0, "tm", "cached"),
                    }
                    continue
        misses.append((idx, unit, m))

    used_model = model_primary
    if misses:
        t_start = time.monotonic()
        miss_units = [u for _, u, _ in misses]
        fewshot_pairs = retrieve_fewshot(miss_units, lang)
        if use_tm:
            fuzzy_hits = lookup_tm_fuzzy(lang, [m.masked for _, _, m in misses], limit=4)
            if fuzzy_hits:
                seen_en = {p["en"].casefold() for p in fuzzy_hits}
                fewshot_pairs = fuzzy_hits + [p for p in fewshot_pairs if p["en"].casefold() not in seen_en]
        sys_prompt = build_system_prompt(lang, clean_glossary)
        batch_items = [
            {"id": f"u{i}", "ctx": u.context, "text": m.masked}
            for i, (_, u, m) in enumerate(misses)
        ]
        user_msg = build_batch_user_message(batch_items, fewshot_pairs)
        base_messages = [
            {"role": "system", "content": sys_prompt},
            {"role": "user", "content": user_msg},
        ]

        parsed_map: dict[str, str] = {}
        active_model = model_primary
        source_tag = "model"
        try:
            parsed_map, usage = _call_model_batch(base_messages, active_model, batch_items, lang, clean_glossary)
            _add_usage(total_usage, usage)
        except LLMUnavailable:
            active_model = model_fallback
            source_tag = "fallback"
            parsed_map, usage = _call_model_batch(base_messages, active_model, batch_items, lang, clean_glossary)
            _add_usage(total_usage, usage)
        used_model = active_model

        states: list[dict[str, Any]] = []
        for i, (orig_idx, unit, m) in enumerate(misses):
            uid = f"u{i}"
            candidate = parsed_map.get(uid, "")
            checks = run_checks(m.masked, candidate, m.tokens, m.prefix, lang, clean_glossary, unit.max_len, unit.icu)
            states.append({
                "orig_idx": orig_idx,
                "uid": uid,
                "unit": unit,
                "m": m,
                "candidate": candidate,
                "attempts": 1,
                "checks": checks,
                "blocked": has_blocking_failure(checks),
                "cur_source": source_tag,
                "cur_model": active_model,
            })

        # Batched retries (up to 2 rounds) for all blocked strings together, bounded by 28s budget
        retry_history = list(base_messages)
        for _ in range(2):
            blocked_states = [s for s in states if s["blocked"]]
            if not blocked_states or (time.monotonic() - t_start) >= 28.0:
                break
            prev_payload = json.dumps(
                {"items": [{"id": s["uid"], "t": s["candidate"]} for s in blocked_states]},
                ensure_ascii=False,
            )
            details = "; ".join(
                f'{s["uid"]} ({"; ".join(c["detail"] for c in s["checks"] if not c["ok"] and c["severity"] == "block")})'
                for s in blocked_states
            )
            retry_items = [{"id": s["uid"], "ctx": s["unit"].context, "text": s["m"].masked} for s in blocked_states]
            retry_history.append({"role": "assistant", "content": prev_payload})
            retry_history.append({
                "role": "user",
                "content": (
                    f"These items failed checks: {details}. "
                    f"Fix all of them and return JSON only: {json.dumps({'items': retry_items}, ensure_ascii=False)}"
                ),
            })
            try:
                retry_map, r_usage = _call_model_batch(
                    retry_history, active_model, retry_items, lang, clean_glossary
                )
                _add_usage(total_usage, r_usage)
                for s in blocked_states:
                    if s["uid"] in retry_map:
                        s["candidate"] = retry_map[s["uid"]]
                    s["attempts"] += 1
                    s["checks"] = run_checks(
                        s["m"].masked, s["candidate"], s["m"].tokens, s["m"].prefix,
                        lang, clean_glossary, s["unit"].max_len, s["unit"].icu,
                    )
                    s["blocked"] = has_blocking_failure(s["checks"])
            except LLMUnavailable:
                break

        # Batched fallback model call for any items still blocked
        still_blocked = [s for s in states if s["blocked"] and s["cur_model"] != model_fallback]
        if still_blocked and (time.monotonic() - t_start) < 28.0:
            fb_items = [{"id": s["uid"], "ctx": s["unit"].context, "text": s["m"].masked} for s in still_blocked]
            fb_msgs = [
                {"role": "system", "content": sys_prompt},
                {"role": "user", "content": build_batch_user_message(fb_items, fewshot_pairs)},
            ]
            try:
                fb_map, fb_usage = _call_model_batch(fb_msgs, model_fallback, fb_items, lang, clean_glossary)
                _add_usage(total_usage, fb_usage)
                for s in still_blocked:
                    if s["uid"] in fb_map:
                        s["candidate"] = fb_map[s["uid"]]
                    s["attempts"] += 1
                    s["cur_model"] = model_fallback
                    s["cur_source"] = "fallback"
                    s["checks"] = run_checks(
                        s["m"].masked, s["candidate"], s["m"].tokens, s["m"].prefix,
                        lang, clean_glossary, s["unit"].max_len, s["unit"].icu,
                    )
                    s["blocked"] = has_blocking_failure(s["checks"])
            except LLMUnavailable:
                pass

        # One batched shorten retry for unblocked items exceeding max_len
        too_long_states = [
            s for s in states if not s["blocked"] and has_too_long(s["checks"]) and s["unit"].max_len is not None
        ]
        if too_long_states and (time.monotonic() - t_start) < 28.0:
            shorten_items = [
                {"id": s["uid"], "ctx": s["unit"].context, "max_len": str(s["unit"].max_len), "text": s["m"].masked}
                for s in too_long_states
            ]
            shorten_prev = json.dumps(
                {"items": [{"id": s["uid"], "t": s["candidate"]} for s in too_long_states]},
                ensure_ascii=False,
            )
            shorten_msgs = list(base_messages) + [
                {"role": "assistant", "content": shorten_prev},
                {
                    "role": "user",
                    "content": (
                        "These translations are too long for the UI slot. Shorten each within its max_len while keeping placeholders unchanged. "
                        f"Return JSON only: {json.dumps({'items': shorten_items}, ensure_ascii=False)}"
                    ),
                },
            ]
            try:
                s_map, s_usage = _call_model_batch(shorten_msgs, active_model, shorten_items, lang, clean_glossary)
                _add_usage(total_usage, s_usage)
                for s in too_long_states:
                    s_cand = s_map.get(s["uid"], "")
                    if not s_cand:
                        continue
                    s_checks = run_checks(
                        s["m"].masked, s_cand, s["m"].tokens, s["m"].prefix,
                        lang, clean_glossary, s["unit"].max_len, s["unit"].icu,
                    )
                    if not has_blocking_failure(s_checks):
                        s["candidate"] = s_cand
                        s["checks"] = s_checks
                        s["attempts"] += 1
            except LLMUnavailable:
                pass

        for s in states:
            orig_idx = s["orig_idx"]
            unit = s["unit"]
            m = s["m"]
            if s["blocked"]:
                results[orig_idx] = {
                    "key": unit.key,
                    "translation": "",
                    "status": "flagged",
                    "checks": s["checks"],
                    "source": "source_copy",
                    "model": s["cur_model"],
                    "attempts": s["attempts"],
                    "confidence": 0,
                }
            else:
                unmasked = unmask(s["candidate"], m.tokens, prefix=m.prefix)
                status = "ok" if s["attempts"] == 1 else "fixed"
                if use_tm:
                    save_tm(lang, unit.context, m.masked, s["candidate"], s["cur_model"])
                results[orig_idx] = {
                    "key": unit.key,
                    "translation": unmasked,
                    "status": status,
                    "checks": s["checks"],
                    "source": s["cur_source"],
                    "model": s["cur_model"],
                    "attempts": s["attempts"],
                    "confidence": compute_confidence(s["checks"], s["attempts"], s["cur_source"], status),
                }

    return {
        "lang": lang,
        "results": [r for r in results if r is not None],
        "usage": total_usage,
        "model": used_model,
    }


def json_single(uid: str, t: str) -> str:
    return json.dumps({"items": [{"id": uid, "t": t}]}, ensure_ascii=False)


DEFAULT_CONSENSUS_MODELS = (
    "deepseek-v4-flash",
    "glm-5.2",
    "glm-5.3-flash",
    "deepseek-v4.1-flash-1017",
    "qwen-SEA-LION-v5-397b-a17b-plus",
)


def translate_batch_consensus(
    units: list[Unit],
    lang: str,
    glossary: list[str] | None = None,
    models: tuple[str, ...] | list[str] = DEFAULT_CONSENSUS_MODELS,
    use_tm: bool = True,
) -> dict[str, Any]:
    """Run multiple Adaption models in parallel and pick per-string chrF MBR consensus."""
    model_list = list(models)
    with ThreadPoolExecutor(max_workers=len(model_list)) as pool:
        runs = list(
            pool.map(
                lambda m: translate_batch(units, lang, glossary=glossary, use_tm=use_tm and m == model_list[0], model_override=m),
                model_list,
            )
        )

    total_usage = {
        "prompt_tokens": sum(r["usage"]["prompt_tokens"] for r in runs),
        "completion_tokens": sum(r["usage"]["completion_tokens"] for r in runs),
    }
    chosen_results: list[dict[str, Any]] = []
    for idx in range(len(units)):
        per_model_items = [r["results"][idx] for r in runs]
        valid = [it for it in per_model_items if it["status"] != "flagged" and it["translation"].strip()]
        if not valid:
            chosen_results.append(per_model_items[0])
            continue
        win_i = select_mbr_candidate([it["translation"] for it in valid])
        winner = dict(valid[win_i])
        winner["model"] = f"mbr:{winner['model']}"
        chosen_results.append(winner)

    return {
        "lang": lang,
        "results": chosen_results,
        "usage": total_usage,
        "model": f"mbr:{'+'.join(model_list)}",
    }
