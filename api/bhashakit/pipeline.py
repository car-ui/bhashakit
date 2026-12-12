import os
from typing import Any

from .checks import compute_confidence, has_blocking_failure, has_too_long, run_checks
from .fewshot import retrieve_fewshot
from .glossary import normalize_glossary
from .languages import get_language
from .llm import LLMUnavailable, _parse_json_reply, call_chat, get_fake_llm, is_fake_mode
from .mask import mask, unmask
from .prompts import build_batch_user_message, build_retry_message, build_system_prompt
from .tm import lookup_tm, save_tm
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
) -> dict[str, Any]:
    get_language(lang)
    if not (1 <= len(units) <= 25):
        raise ValueError("Batch size must be between 1 and 25 units")
    for u in units:
        if len(u.text) > 1000:
            raise ValueError(f"Unit {u.key} exceeds 1000 characters")

    clean_glossary = normalize_glossary(glossary)
    model_primary = os.getenv("MODEL_PRIMARY", "deepseek-v4.1-flash-1017")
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
        miss_units = [u for _, u, _ in misses]
        fewshot_pairs = retrieve_fewshot(miss_units, lang)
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

        for i, (orig_idx, unit, m) in enumerate(misses):
            uid = f"u{i}"
            candidate = parsed_map.get(uid, "")
            attempts = 1
            checks = run_checks(m.masked, candidate, m.tokens, m.prefix, lang, clean_glossary, unit.max_len, unit.icu)
            blocked = has_blocking_failure(checks)
            cur_source = source_tag
            cur_model = active_model

            # Up to 2 individual retries for blocking failures
            retry_messages = list(base_messages)
            for _ in range(2):
                if not blocked:
                    break
                fail_details = "; ".join(c["detail"] for c in checks if not c["ok"] and c["severity"] == "block")
                retry_messages.append({"role": "assistant", "content": json_single(uid, candidate)})
                retry_messages.append({"role": "user", "content": build_retry_message(uid, fail_details, m.masked)})
                try:
                    retry_map, r_usage = _call_model_batch(
                        retry_messages, cur_model, [{"id": uid, "ctx": unit.context, "text": m.masked}], lang, clean_glossary
                    )
                    _add_usage(total_usage, r_usage)
                    candidate = retry_map.get(uid, "")
                    attempts += 1
                    checks = run_checks(m.masked, candidate, m.tokens, m.prefix, lang, clean_glossary, unit.max_len, unit.icu)
                    blocked = has_blocking_failure(checks)
                except LLMUnavailable:
                    break

            # Fallback model once if still blocked
            if blocked and cur_model != model_fallback:
                try:
                    fb_items = [{"id": uid, "ctx": unit.context, "text": m.masked}]
                    fb_msgs = [
                        {"role": "system", "content": sys_prompt},
                        {"role": "user", "content": build_batch_user_message(fb_items, fewshot_pairs)},
                    ]
                    fb_map, fb_usage = _call_model_batch(fb_msgs, model_fallback, fb_items, lang, clean_glossary)
                    _add_usage(total_usage, fb_usage)
                    candidate = fb_map.get(uid, "")
                    attempts += 1
                    cur_model = model_fallback
                    cur_source = "fallback"
                    checks = run_checks(m.masked, candidate, m.tokens, m.prefix, lang, clean_glossary, unit.max_len, unit.icu)
                    blocked = has_blocking_failure(checks)
                except LLMUnavailable:
                    pass

            # One shorten retry if too_long (warn only)
            if not blocked and has_too_long(checks) and unit.max_len is not None:
                shorten_detail = f"too long for a {unit.context}; use at most {unit.max_len} characters"
                shorten_msgs = list(base_messages) + [
                    {"role": "assistant", "content": json_single(uid, candidate)},
                    {"role": "user", "content": build_retry_message(uid, shorten_detail, m.masked)},
                ]
                try:
                    s_map, s_usage = _call_model_batch(
                        shorten_msgs, cur_model, [{"id": uid, "ctx": unit.context, "text": m.masked}], lang, clean_glossary
                    )
                    _add_usage(total_usage, s_usage)
                    s_cand = s_map.get(uid, "")
                    s_checks = run_checks(m.masked, s_cand, m.tokens, m.prefix, lang, clean_glossary, unit.max_len, unit.icu)
                    if not has_blocking_failure(s_checks):
                        candidate = s_cand
                        checks = s_checks
                        attempts += 1
                except LLMUnavailable:
                    pass

            if blocked:
                results[orig_idx] = {
                    "key": unit.key,
                    "translation": "",
                    "status": "flagged",
                    "checks": checks,
                    "source": "source_copy",
                    "model": cur_model,
                    "attempts": attempts,
                    "confidence": 0,
                }
            else:
                unmasked = unmask(candidate, m.tokens, prefix=m.prefix)
                status = "ok" if attempts == 1 else "fixed"
                if use_tm:
                    save_tm(lang, unit.context, m.masked, candidate, cur_model)
                results[orig_idx] = {
                    "key": unit.key,
                    "translation": unmasked,
                    "status": status,
                    "checks": checks,
                    "source": cur_source,
                    "model": cur_model,
                    "attempts": attempts,
                    "confidence": compute_confidence(checks, attempts, cur_source, status),
                }

    return {
        "lang": lang,
        "results": [r for r in results if r is not None],
        "usage": total_usage,
        "model": used_model,
    }


def json_single(uid: str, t: str) -> str:
    import json
    return json.dumps({"items": [{"id": uid, "t": t}]}, ensure_ascii=False)
