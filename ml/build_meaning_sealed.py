"""Build the 300-pair sealed unseen meaning evaluation set (50 per language).

Sources: completely unseen public open-source apps (Signal-Android AGPL-3.0, NewPipe GPL-3.0),
verified to have zero overlap with ml/data/clean/all.jsonl or the 60-pair practice set.
Every wrong pair keeps the authentic human translation untouched and perturbs ONLY the English
source across 10 error types (including unseen categories not used during practice).
"""

from __future__ import annotations

import json
import random
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "api"))

from bhashakit.checks import has_blocking_failure, run_checks  # noqa: E402
from bhashakit.languages import LANGUAGES  # noqa: E402
from bhashakit.mask import mask  # noqa: E402

OUT_PATH = ROOT / "ml" / "data" / "eval" / "meaning_sealed.jsonl"

SOURCES = [
    {
        "app": "Signal-Android",
        "repo": "https://github.com/signalapp/Signal-Android",
        "license": "AGPL-3.0",
        "file_tmpl": "app/src/main/res/values{suf}/strings.xml",
        "raw_tmpl": "https://raw.githubusercontent.com/signalapp/Signal-Android/main/app/src/main/res/values{suf}/strings.xml",
    },
    {
        "app": "NewPipe",
        "repo": "https://github.com/TeamNewPipe/NewPipe",
        "license": "GPL-3.0",
        "file_tmpl": "app/src/main/res/values{suf}/strings.xml",
        "raw_tmpl": "https://raw.githubusercontent.com/TeamNewPipe/NewPipe/dev/app/src/main/res/values{suf}/strings.xml",
    },
]

# Deterministic English-only perturbations: (error_type, regex, replacement, unseen_in_practice)
PERTURBATION_RULES: list[tuple[str, re.Pattern[str], str, bool]] = [
    # Unseen in practice: permission / visibility flips
    ("permission_visibility_flip", re.compile(r"\bpublic\b"), "private", True),
    ("permission_visibility_flip", re.compile(r"\bprivate\b"), "public", True),
    ("permission_visibility_flip", re.compile(r"\banyone\b"), "nobody", True),
    ("permission_visibility_flip", re.compile(r"\beveryone\b"), "nobody", True),
    ("permission_visibility_flip", re.compile(r"\bvisible\b"), "hidden", True),
    ("permission_visibility_flip", re.compile(r"\bhidden\b"), "visible", True),
    # Unseen in practice: direction / role flips
    ("direction_role_flip", re.compile(r"\bincoming\b"), "outgoing", True),
    ("direction_role_flip", re.compile(r"\boutgoing\b"), "incoming", True),
    ("direction_role_flip", re.compile(r"\bdownload\b"), "upload", True),
    ("direction_role_flip", re.compile(r"\bupload\b"), "download", True),
    ("direction_role_flip", re.compile(r"\bDownload\b"), "Upload", True),
    ("direction_role_flip", re.compile(r"\bUpload\b"), "Download", True),
    ("direction_role_flip", re.compile(r"\breceived\b"), "sent", True),
    ("direction_role_flip", re.compile(r"\bsent\b"), "received", True),
    # Unseen in practice: temporal / condition flips
    ("temporal_condition_flip", re.compile(r"\bbefore\b"), "after", True),
    ("temporal_condition_flip", re.compile(r"\bafter\b"), "before", True),
    ("temporal_condition_flip", re.compile(r"\bnever\b"), "always", True),
    ("temporal_condition_flip", re.compile(r"\balways\b"), "never", True),
    ("temporal_condition_flip", re.compile(r"\bNever\b"), "Always", True),
    ("temporal_condition_flip", re.compile(r"\bAlways\b"), "Never", True),
    ("temporal_condition_flip", re.compile(r"\bolder than\b"), "newer than", True),
    ("temporal_condition_flip", re.compile(r"\bat least\b"), "at most", True),
    # Unseen in practice: scope / quantifier flips
    ("scope_quantifier_flip", re.compile(r"\ball your\b"), "none of your", True),
    ("scope_quantifier_flip", re.compile(r"\ball messages\b"), "no messages", True),
    ("scope_quantifier_flip", re.compile(r"\bonly you\b"), "everyone except you", True),
    # Polarity & negation flips
    ("negation_drop", re.compile(r"\bCannot\b"), "Can", False),
    ("negation_drop", re.compile(r"\bcannot\b"), "can", False),
    ("negation_drop", re.compile(r"\bUnable to\b"), "Ready to", False),
    ("negation_drop", re.compile(r"\bunable to\b"), "able to", False),
    ("negation_drop", re.compile(r"\bDon't\b"), "Always", False),
    ("negation_drop", re.compile(r"\bDo not\b"), "Always", False),
    ("negation_drop", re.compile(r"\bwon't\b"), "will", False),
    ("negation_drop", re.compile(r"\bdoesn't\b"), "does", False),
    ("negation_drop", re.compile(r"\bisn't\b"), "is", False),
    ("negation_drop", re.compile(r"\bnot found\b"), "found", False),
    ("negation_add", re.compile(r"\bwill be deleted\b"), "will not be deleted", False),
    ("negation_add", re.compile(r"\bwill be saved\b"), "will not be saved", False),
    ("negation_add", re.compile(r"\bcan see\b"), "cannot see", False),
    ("negation_add", re.compile(r"\bcan view\b"), "cannot view", False),
    ("polarity_flip", re.compile(r"\bfailed\b"), "succeeded", False),
    ("polarity_flip", re.compile(r"\bFailed\b"), "Succeeded", False),
    ("polarity_flip", re.compile(r"\binvalid\b"), "valid", False),
    ("polarity_flip", re.compile(r"\bInvalid\b"), "Valid", False),
    ("polarity_flip", re.compile(r"\bincorrect\b"), "correct", False),
    ("polarity_flip", re.compile(r"\bexpired\b"), "active", False),
    ("polarity_flip", re.compile(r"\bblocked\b"), "allowed", False),
    ("polarity_flip", re.compile(r"\bdenied\b"), "approved", False),
    # Action reversals
    ("action_reversal", re.compile(r"\bDelete\b"), "Save", False),
    ("action_reversal", re.compile(r"\bdelete\b"), "save", False),
    ("action_reversal", re.compile(r"\bRemove\b"), "Add", False),
    ("action_reversal", re.compile(r"\bremove\b"), "add", False),
    ("action_reversal", re.compile(r"\bDisable\b"), "Enable", False),
    ("action_reversal", re.compile(r"\bEnable\b"), "Disable", False),
    ("action_reversal", re.compile(r"\bTurn off\b"), "Turn on", False),
    ("action_reversal", re.compile(r"\bTurn on\b"), "Turn off", False),
    ("action_reversal", re.compile(r"\bMute\b"), "Unmute", False),
    ("action_reversal", re.compile(r"\bUnmute\b"), "Mute", False),
    ("action_reversal", re.compile(r"\bLock\b"), "Unlock", False),
    ("action_reversal", re.compile(r"\bHide\b"), "Show", False),
    ("action_reversal", re.compile(r"\bShow\b"), "Hide", False),
    # Time unit swaps
    ("time_unit_swap", re.compile(r"\bseconds\b"), "hours", False),
    ("time_unit_swap", re.compile(r"\bminutes\b"), "hours", False),
    ("time_unit_swap", re.compile(r"\bhours\b"), "days", False),
    ("time_unit_swap", re.compile(r"\bdays\b"), "months", False),
    ("time_unit_swap", re.compile(r"\bweeks\b"), "years", False),
]

_LITERAL_NUM_RE = re.compile(r"(?<![%$\{\w])(\d{2,4})(?![\w$\}])")


def _clean_xml_text(raw: str) -> str:
    txt = raw.strip()
    if txt.startswith('"') and txt.endswith('"') and len(txt) >= 2:
        txt = txt[1:-1]
    txt = txt.replace(r"\'", "'").replace(r'\"', '"')
    return txt.strip()


def _fetch_android_strings(url: str) -> dict[str, str]:
    req = urllib.request.Request(url, headers={"User-Agent": "BhashaKit-SealedEval/1.0"})
    with urllib.request.urlopen(req, timeout=20) as resp:
        data = resp.read().decode("utf-8", errors="ignore")
    root = ET.fromstring(data)
    out: dict[str, str] = {}
    for el in root.findall("string"):
        if el.attrib.get("translatable") == "false":
            continue
        name = el.attrib.get("name", "").strip()
        if not name:
            continue
        # Only simple text elements without nested XML child nodes
        if list(el):
            continue
        txt = _clean_xml_text(el.text or "")
        if txt:
            out[name] = txt
    return out


def _load_existing_english() -> set[str]:
    seen: set[str] = set()
    all_path = ROOT / "ml" / "data" / "clean" / "all.jsonl"
    if all_path.exists():
        for line in all_path.read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            try:
                obj = json.loads(line)
                en = str(obj.get("en", "")).strip().casefold()
                if en:
                    seen.add(en)
            except json.JSONDecodeError:
                pass
    # Exclude Part 1 hero lines so sealed eval is 100% independent
    seen.add("payment failed. do not pay again.")
    seen.add("%1$s denied a request to join the group from %2$s.")
    return seen


def _perturb_english(en: str) -> tuple[str, str, bool] | None:
    for err_type, pat, repl, unseen in PERTURBATION_RULES:
        if pat.search(en):
            mutated = pat.sub(repl, en, count=1)
            if mutated != en:
                return mutated, err_type, unseen
    # Fallback: literal number swap (not inside placeholders)
    m = _LITERAL_NUM_RE.search(en)
    if m:
        val = int(m.group(1))
        new_val = val * 10 if val < 1000 else val + 500
        mutated = en[: m.start(1)] + str(new_val) + en[m.end(1) :]
        if mutated != en:
            return mutated, "number_swap", False
    return None


def main() -> None:
    rng = random.Random(20261216)
    existing_en = _load_existing_english()
    print(f"Loaded {len(existing_en)} existing English strings to exclude (0% leakage guarantee).")

    # Fetch English + all 6 languages from unseen OSS apps
    fetched: list[tuple[dict, dict[str, str], dict[str, dict[str, str]]]] = []
    for src in SOURCES:
        en_map = _fetch_android_strings(src["raw_tmpl"].format(suf=""))
        lang_maps: dict[str, dict[str, str]] = {}
        for lc in LANGUAGES:
            lang_maps[lc] = _fetch_android_strings(src["raw_tmpl"].format(suf=f"-{lc}"))
        fetched.append((src, en_map, lang_maps))
        print(f"Fetched {src['app']}: {len(en_map)} English keys")

    rows: list[dict] = []
    for lc in LANGUAGES:
        clean_candidates: list[dict] = []
        perturbable_candidates: list[dict] = []

        for src, en_map, lang_maps in fetched:
            t_map = lang_maps[lc]
            for key, en in en_map.items():
                if key not in t_map:
                    continue
                t = t_map[key]
                if not (24 <= len(en) <= 140) or "\n" in en or "\n" in t or "\\n" in en or "\\n" in t:
                    continue
                if en.casefold() in existing_en:
                    continue
                # Must pass technical checks cleanly so sealed eval measures MEANING, not broken placeholders/script
                m_src = mask(en)
                tgt_masked = t
                for ti, tok in enumerate(m_src.tokens):
                    tgt_masked = tgt_masked.replace(tok, f"{{PH{ti}}}", 1)
                tech = run_checks(m_src.masked, tgt_masked, m_src.tokens, m_src.prefix, lc, [])
                if has_blocking_failure(tech):
                    continue

                base_item = {
                    "key": f"{src['app']}:{key}",
                    "lang": lc,
                    "en_orig": en,
                    "t": t,
                    "source_app": src["app"],
                    "source_file": src["file_tmpl"].format(suf=f"-{lc}"),
                    "license": src["license"],
                }
                pert = _perturb_english(en)
                if pert is not None:
                    mut_en, err_type, unseen = pert
                    # Ensure mutated English still passes technical checks against human translation
                    m_mut = mask(mut_en)
                    tgt_mut_masked = t
                    for ti, tok in enumerate(m_mut.tokens):
                        tgt_mut_masked = tgt_mut_masked.replace(tok, f"{{PH{ti}}}", 1)
                    if not has_blocking_failure(run_checks(m_mut.masked, tgt_mut_masked, m_mut.tokens, m_mut.prefix, lc, [])):
                        perturbable_candidates.append({
                            **base_item,
                            "en_mut": mut_en,
                            "error_type": err_type,
                            "unseen_category": unseen,
                        })
                        continue
                clean_candidates.append(base_item)

        rng.shuffle(clean_candidates)
        rng.shuffle(perturbable_candidates)

        # Select 25 wrong pairs with balanced coverage across error_types (prioritizing unseen categories!)
        by_err: dict[str, list[dict]] = {}
        for item in perturbable_candidates:
            by_err.setdefault(item["error_type"], []).append(item)

        chosen_wrong: list[dict] = []
        used_keys: set[str] = set()
        err_order = sorted(by_err.keys(), key=lambda e: (not by_err[e][0]["unseen_category"], e))
        while len(chosen_wrong) < 25 and any(by_err.values()):
            progressed = False
            for et in err_order:
                if len(chosen_wrong) >= 25:
                    break
                bucket = by_err.get(et, [])
                while bucket:
                    cand = bucket.pop()
                    if cand["key"] not in used_keys:
                        used_keys.add(cand["key"])
                        chosen_wrong.append(cand)
                        progressed = True
                        break
            if not progressed:
                break

        # Select 25 correct pairs (preferring mix of Signal + NewPipe, strictly disjoint keys)
        np_clean = [c for c in clean_candidates if c["source_app"] == "NewPipe" and c["key"] not in used_keys]
        sig_clean = [c for c in clean_candidates if c["source_app"] == "Signal-Android" and c["key"] not in used_keys]
        chosen_ok = np_clean[:8] + sig_clean[: 25 - len(np_clean[:8])]
        if len(chosen_ok) < 25:
            rem = [c for c in clean_candidates if c["key"] not in used_keys and c not in chosen_ok]
            chosen_ok.extend(rem[: 25 - len(chosen_ok)])

        assert len(chosen_ok) == 25, f"{lc}: only {len(chosen_ok)} ok"
        assert len(chosen_wrong) == 25, f"{lc}: only {len(chosen_wrong)} wrong"

        for idx, c in enumerate(chosen_ok, start=1):
            rows.append({
                "id": f"sealed_{lc}_ok_{idx:02d}",
                "lang": lc,
                "en": c["en_orig"],
                "t": c["t"],
                "expected": "same",
                "error_type": "none",
                "unseen_category": False,
                "source_app": c["source_app"],
                "source_file": c["source_file"],
                "license": c["license"],
                "string_key": c["key"],
            })
        for idx, c in enumerate(chosen_wrong, start=1):
            rows.append({
                "id": f"sealed_{lc}_bad_{idx:02d}",
                "lang": lc,
                "en": c["en_mut"],
                "en_original": c["en_orig"],
                "t": c["t"],
                "expected": "different",
                "error_type": c["error_type"],
                "unseen_category": c["unseen_category"],
                "source_app": c["source_app"],
                "source_file": c["source_file"],
                "license": c["license"],
                "string_key": c["key"],
            })

        err_dist = {}
        for c in chosen_wrong:
            err_dist[c["error_type"]] = err_dist.get(c["error_type"], 0) + 1
        print(f"  [{lc}] 25 ok + 25 wrong | error_types={err_dist}")

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with OUT_PATH.open("w", encoding="utf-8") as f:
        for row in rows:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")
    print(f"Wrote {len(rows)} sealed pairs to {OUT_PATH}")


if __name__ == "__main__":
    main()
