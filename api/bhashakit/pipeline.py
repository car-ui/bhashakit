import json
import os
import time
from concurrent.futures import ThreadPoolExecutor
from typing import Any

from .checks import compute_confidence, has_blocking_failure, has_too_long, run_checks
from .consensus import rank_mbr_candidates
from .fewshot import retrieve_fewshot
from .glossary import normalize_glossary
from .languages import get_language
from .llm import LLMUnavailable, _parse_json_reply, call_chat, get_fake_llm, is_fake_mode
from .mask import mask, needs_translation, unmask
from .meaning import check_meaning_batch, meaning_to_check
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


def _attach_meaning_check(checks: list[dict[str, Any]], meaning: dict[str, Any]) -> list[dict[str, Any]]:
    filtered = [c for c in checks if c.get("name") != "meaning_ok"]
    filtered.append(meaning_to_check(meaning))
    return filtered


def _apply_meaning_to_states(
    states: list[dict[str, Any]],
    lang: str,
) -> dict[str, int]:
    """Run batched cross-family meaning checks on technically-valid states."""
    to_check: list[tuple[dict[str, Any], str]] = []
    for s in states:
        if s["blocked"] or not s["candidate"].strip():
            continue
        try:
            unmasked = unmask(s["candidate"], s["m"].tokens, prefix=s["m"].prefix)
        except ValueError:
            continue
        to_check.append((s, unmasked))

    if not to_check:
        return {"prompt_tokens": 0, "completion_tokens": 0}

    payload = [{"id": s["uid"], "en": s["unit"].text, "t": unmasked} for s, unmasked in to_check]
    meaning_map, usage = check_meaning_batch(payload, lang)
    for s, _ in to_check:
        m_res = meaning_map.get(
            s["uid"],
            {"reads_as": "", "verdict": "unchecked", "reason": "Meaning not checked", "checked": False, "model": ""},
        )
        s["meaning"] = m_res
        s["checks"] = _attach_meaning_check(s["checks"], m_res)
        s["blocked"] = has_blocking_failure(s["checks"])
    return usage


def translate_batch(
    units: list[Unit],
    lang: str,
    glossary: list[str] | None = None,
    use_tm: bool = True,
    model_override: str | None = None,
    check_meaning: bool = True,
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
        if not needs_translation(m.masked):
            pt_meaning = {
                "reads_as": unit.text,
                "verdict": "same",
                "reason": "No translatable English words outside placeholders/symbols",
                "checked": True,
                "model": "deterministic",
            }
            pt_checks = [
                {"name": "not_empty", "ok": bool(unit.text.strip()), "severity": "block", "detail": ""},
                {"name": "placeholders_ok", "ok": True, "severity": "block", "detail": ""},
                {"name": "meaning_ok", "ok": True, "severity": "block", "detail": ""},
            ]
            results[idx] = {
                "key": unit.key,
                "translation": unit.text,
                "status": "ok",
                "checks": pt_checks,
                "meaning": pt_meaning,
                "source": "source_copy",
                "model": "deterministic",
                "attempts": 0,
                "confidence": 100,
            }
            continue
        if use_tm:
            hit = lookup_tm(lang, unit.context, m.masked, require_meaning_checked=True)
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
                    tm_meaning = {
                        "reads_as": unit.text,
                        "verdict": "same",
                        "reason": "Verified in translation memory",
                        "checked": True,
                        "model": tm_model,
                    }
                    checks = _attach_meaning_check(checks, tm_meaning)
                    results[idx] = {
                        "key": unit.key,
                        "translation": unmasked,
                        "status": "cached",
                        "checks": checks,
                        "meaning": tm_meaning,
                        "source": "tm",
                        "model": tm_model,
                        "attempts": 0,
                        "confidence": compute_confidence(checks, 0, "tm", "cached", meaning=tm_meaning),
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
                "meaning": None,
                "blocked": has_blocking_failure(checks),
                "cur_source": source_tag,
                "cur_model": active_model,
            })

        if check_meaning:
            _apply_meaning_to_states(states, lang)

        # Batched retries (up to 2 rounds) for all blocked strings (technical or meaning), bounded by 28s budget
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
                    s["meaning"] = None
                    s["checks"] = run_checks(
                        s["m"].masked, s["candidate"], s["m"].tokens, s["m"].prefix,
                        lang, clean_glossary, s["unit"].max_len, s["unit"].icu,
                    )
                    s["blocked"] = has_blocking_failure(s["checks"])
                if check_meaning:
                    _apply_meaning_to_states(blocked_states, lang)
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
                    s["meaning"] = None
                    s["checks"] = run_checks(
                        s["m"].masked, s["candidate"], s["m"].tokens, s["m"].prefix,
                        lang, clean_glossary, s["unit"].max_len, s["unit"].icu,
                    )
                    s["blocked"] = has_blocking_failure(s["checks"])
                if check_meaning:
                    _apply_meaning_to_states(still_blocked, lang)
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
                shorten_candidates: list[dict[str, Any]] = []
                for s in too_long_states:
                    s_cand = s_map.get(s["uid"], "")
                    if not s_cand:
                        continue
                    s_checks = run_checks(
                        s["m"].masked, s_cand, s["m"].tokens, s["m"].prefix,
                        lang, clean_glossary, s["unit"].max_len, s["unit"].icu,
                    )
                    if not has_blocking_failure(s_checks):
                        shorten_candidates.append({
                            "orig_state": s,
                            "uid": s["uid"],
                            "unit": s["unit"],
                            "m": s["m"],
                            "candidate": s_cand,
                            "checks": s_checks,
                            "meaning": None,
                            "blocked": False,
                        })
                if check_meaning and shorten_candidates:
                    _apply_meaning_to_states(shorten_candidates, lang)
                for sc in shorten_candidates:
                    if not sc["blocked"]:
                        s = sc["orig_state"]
                        s["candidate"] = sc["candidate"]
                        s["checks"] = sc["checks"]
                        s["meaning"] = sc["meaning"]
                        s["attempts"] += 1
            except LLMUnavailable:
                pass

        for s in states:
            orig_idx = s["orig_idx"]
            unit = s["unit"]
            m = s["m"]
            meaning_obj = s["meaning"]
            if meaning_obj is None and check_meaning:
                meaning_obj = {
                    "reads_as": "",
                    "verdict": "unchecked",
                    "reason": "Meaning not checked",
                    "checked": False,
                    "model": "",
                }
            if s["blocked"]:
                results[orig_idx] = {
                    "key": unit.key,
                    "translation": "",
                    "status": "flagged",
                    "checks": s["checks"],
                    "meaning": meaning_obj,
                    "source": "source_copy",
                    "model": s["cur_model"],
                    "attempts": s["attempts"],
                    "confidence": 0,
                }
            else:
                unmasked = unmask(s["candidate"], m.tokens, prefix=m.prefix)
                status = "ok" if s["attempts"] == 1 else "fixed"
                meaning_passed = bool(
                    meaning_obj
                    and meaning_obj.get("checked")
                    and meaning_obj.get("verdict") == "same"
                )
                # Save to TM ONLY after semantic meaning verification passes
                if use_tm and meaning_passed:
                    save_tm(lang, unit.context, m.masked, s["candidate"], s["cur_model"], meaning_checked=True)
                results[orig_idx] = {
                    "key": unit.key,
                    "translation": unmasked,
                    "status": status,
                    "checks": s["checks"],
                    "meaning": meaning_obj,
                    "source": s["cur_source"],
                    "model": s["cur_model"],
                    "attempts": s["attempts"],
                    "confidence": compute_confidence(s["checks"], s["attempts"], s["cur_source"], status, meaning=meaning_obj),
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
    check_meaning: bool = True,
) -> dict[str, Any]:
    """Run multiple Adaption models in parallel, pick per-string chrF MBR consensus,
    and verify meaning on the final winner only (falling back to the next candidate if it fails).
    """
    model_list = list(models)
    clean_glossary = normalize_glossary(glossary)
    final_results: list[dict[str, Any] | None] = [None] * len(units)
    miss_indices: list[int] = []
    miss_units: list[Unit] = []
    masked_by_idx: dict[int, Any] = {}

    for idx, unit in enumerate(units):
        m = mask(unit.text, icu_branch=unit.icu is not None)
        masked_by_idx[idx] = m
        if use_tm:
            hit = lookup_tm(lang, unit.context, m.masked, require_meaning_checked=True)
            if hit is not None:
                tgt_masked, tm_model = hit
                checks = run_checks(
                    m.masked, tgt_masked, m.tokens, m.prefix, lang, clean_glossary, unit.max_len, unit.icu
                )
                if not has_blocking_failure(checks):
                    tm_meaning = {
                        "reads_as": unit.text,
                        "verdict": "same",
                        "reason": "Verified in translation memory",
                        "checked": True,
                        "model": tm_model,
                    }
                    checks = _attach_meaning_check(checks, tm_meaning)
                    final_results[idx] = {
                        "key": unit.key,
                        "translation": unmask(tgt_masked, m.tokens, prefix=m.prefix),
                        "status": "cached",
                        "checks": checks,
                        "meaning": tm_meaning,
                        "source": "tm",
                        "model": tm_model,
                        "attempts": 0,
                        "confidence": compute_confidence(checks, 0, "tm", "cached", meaning=tm_meaning),
                    }
                    continue
        miss_indices.append(idx)
        miss_units.append(unit)

    total_usage = {"prompt_tokens": 0, "completion_tokens": 0}
    if miss_units:
        with ThreadPoolExecutor(max_workers=len(model_list)) as pool:
            runs = list(
                pool.map(
                    lambda m: translate_batch(
                        miss_units,
                        lang,
                        glossary=glossary,
                        use_tm=False,
                        model_override=m,
                        check_meaning=False,
                    ),
                    model_list,
                )
            )
        total_usage = {
            "prompt_tokens": sum(r["usage"]["prompt_tokens"] for r in runs),
            "completion_tokens": sum(r["usage"]["completion_tokens"] for r in runs),
        }

        # Build ranked candidate lists per miss unit
        ranked_per_pos: list[list[dict[str, Any]]] = []
        fallback_flagged: list[dict[str, Any]] = []
        for pos in range(len(miss_units)):
            per_model_items = [r["results"][pos] for r in runs]
            valid = [it for it in per_model_items if it["status"] != "flagged" and it["translation"].strip()]
            fallback_flagged.append(per_model_items[0])
            if not valid:
                ranked_per_pos.append([])
            else:
                order = rank_mbr_candidates([it["translation"] for it in valid])
                ranked_per_pos.append([valid[i] for i in order])

        # Check meaning on the #1 MBR winner first; if any fails, try next candidate in rank order
        chosen: dict[int, dict[str, Any]] = {}
        pending_positions = [pos for pos, cands in enumerate(ranked_per_pos) if cands]
        attempt_rank: dict[int, int] = {pos: 0 for pos in pending_positions}

        if not check_meaning:
            for pos in pending_positions:
                winner = dict(ranked_per_pos[pos][0])
                winner["model"] = f"mbr:{winner['model']}"
                chosen[pos] = winner
        else:
            while pending_positions:
                batch_payload = []
                for pos in pending_positions:
                    cand = ranked_per_pos[pos][attempt_rank[pos]]
                    batch_payload.append({"id": f"p{pos}", "en": miss_units[pos].text, "t": cand["translation"]})
                meaning_map, _ = check_meaning_batch(batch_payload, lang)

                next_pending: list[int] = []
                for pos in pending_positions:
                    r_idx = attempt_rank[pos]
                    cand = dict(ranked_per_pos[pos][r_idx])
                    m_res = meaning_map.get(
                        f"p{pos}",
                        {"reads_as": "", "verdict": "unchecked", "reason": "Meaning not checked", "checked": False, "model": ""},
                    )
                    cand["meaning"] = m_res
                    cand["checks"] = _attach_meaning_check(list(cand["checks"]), m_res)
                    if has_blocking_failure(cand["checks"]):
                        if r_idx + 1 < len(ranked_per_pos[pos]):
                            attempt_rank[pos] = r_idx + 1
                            next_pending.append(pos)
                        else:
                            cand["translation"] = ""
                            cand["status"] = "flagged"
                            cand["source"] = "source_copy"
                            cand["confidence"] = 0
                            cand["model"] = f"mbr:{cand['model']}"
                            chosen[pos] = cand
                    else:
                        cand["model"] = f"mbr:{cand['model']}"
                        cand["confidence"] = compute_confidence(
                            cand["checks"], cand["attempts"], cand["source"], cand["status"], meaning=m_res
                        )
                        chosen[pos] = cand
                pending_positions = next_pending

        for pos, orig_idx in enumerate(miss_indices):
            unit = units[orig_idx]
            m = masked_by_idx[orig_idx]
            winner = chosen.get(pos)
            if winner is None:
                winner = dict(fallback_flagged[pos])
            elif use_tm and winner["status"] != "flagged":
                m_obj = winner.get("meaning")
                if m_obj and m_obj.get("checked") and m_obj.get("verdict") == "same":
                    # Re-mask winner translation for TM storage
                    tgt_masked = winner["translation"]
                    if m.prefix and tgt_masked.startswith(m.prefix):
                        tgt_masked = tgt_masked[len(m.prefix) :]
                    for ti, tok in enumerate(m.tokens):
                        tgt_masked = tgt_masked.replace(tok, f"{{PH{ti}}}", 1)
                    save_tm(lang, unit.context, m.masked, tgt_masked, winner["model"], meaning_checked=True)
            final_results[orig_idx] = winner

    return {
        "lang": lang,
        "results": [r for r in final_results if r is not None],
        "usage": total_usage,
        "model": f"mbr:{'+'.join(model_list)}",
    }
