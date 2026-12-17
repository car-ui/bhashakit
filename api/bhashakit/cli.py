import argparse
import hashlib
import json
import os
import sys
from pathlib import Path

from dotenv import load_dotenv

from .audit import audit_units
from .build_android import build_android
from .build_arb import build_arb
from .build_json import build_json
from .build_xliff import build_xliff
from .checks import has_blocking_failure, run_checks
from .detect import UnsupportedFormat, detect_format
from .extract_android import extract_android
from .extract_arb import extract_arb
from .extract_json import extract_json
from .extract_xliff import extract_xliff
from .fewshot import _load_index
from .glossary import normalize_glossary
from .languages import LANGUAGES, get_language
from .mask import mask
from .meaning import check_meaning_batch, check_numbers_and_time_detailed, meaning_to_check
from .pipeline import translate_batch, translate_batch_consensus
from .pr_audit import _md_escape, build_sarif_report
from .pseudoloc import pseudolocalize
from .scan_jsx import scan_jsx_path
from .tm import get_tm_stats


def _extract_file(path: Path):
    content = path.read_text(encoding="utf-8")
    fmt = detect_format(path.name, content)
    if fmt == "json":
        units, warnings = extract_json(content)
    elif fmt == "arb":
        units, warnings = extract_arb(content)
    elif fmt == "android":
        units, warnings = extract_android(content)
    else:
        units, warnings = extract_xliff(content)
    return fmt, content, units, warnings


def _build_output(fmt: str, raw_src: str, tmap: dict[str, str], lang: str) -> str:
    if fmt == "json":
        return build_json(raw_src, tmap)
    if fmt == "arb":
        return build_arb(raw_src, tmap, lang=lang)
    if fmt == "android":
        return build_android(raw_src, tmap)
    return build_xliff(raw_src, tmap, target_lang=lang)


def cmd_audit(args: argparse.Namespace) -> int:
    path = Path(args.file)
    try:
        fmt, _raw, units, warnings = _extract_file(path)
    except (OSError, UnsupportedFormat) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 2
    report = audit_units(units)
    print(f"File: {path} ({fmt}, {len(units)} strings)")
    print(f"i18n Readiness Score: {report['score']}/100")
    if report["suggested_glossary"]:
        print(f"Suggested Glossary: {', '.join(report['suggested_glossary'])}")
    for w in warnings:
        print(f"  [warn] {w}")
    for iss in report["issues"]:
        print(f"  [{iss['severity']}] {iss['kind']}: {iss['message']}")
    if args.strict and any(iss["severity"] == "warn" for iss in report["issues"]):
        return 1
    return 0


def _flatten_json_values(node: object, prefix: str = "") -> dict[str, str]:
    out: dict[str, str] = {}
    if isinstance(node, str):
        out[prefix] = node
    elif isinstance(node, list):
        for idx, item in enumerate(node):
            out.update(_flatten_json_values(item, f"{prefix}[{idx}]"))
    elif isinstance(node, dict):
        for k, v in node.items():
            nxt = f"{prefix}.{k}" if prefix else str(k)
            out.update(_flatten_json_values(v, nxt))
    return out


def _source_hash(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:16]


def _load_target_map(tgt_path: Path) -> dict[str, str]:
    fmt_t, raw_t, tgt_units, _ = _extract_file(tgt_path)
    if fmt_t == "json":
        return _flatten_json_values(json.loads(raw_t))
    return {u.key: u.text for u in tgt_units}


def _find_key_line(raw_text: str, key: str) -> int:
    """Locate approximate 1-based line number of a translation key in JSON/ARB/XML/XLIFF."""
    leaf = key.split(".")[-1].split("[")[0]
    needles = [f'"{leaf}"', f'name="{key}"', f'name="{leaf}"', f'id="{key}"', f'id="{leaf}"']
    for lineno, line in enumerate(raw_text.splitlines(), start=1):
        if any(n in line for n in needles):
            return lineno
    return 1


def cmd_check(args: argparse.Namespace) -> int:
    get_language(args.lang)
    src_path = Path(args.source)
    tgt_path = Path(args.target)
    try:
        _fmt_s, _raw_s, src_units, _ = _extract_file(src_path)
        raw_tgt = tgt_path.read_text(encoding="utf-8")
        tgt_map = _load_target_map(tgt_path)
    except (OSError, UnsupportedFormat) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 2
    glossary = normalize_glossary([g.strip() for g in (args.glossary or "").split(",") if g.strip()])
    no_meaning = bool(getattr(args, "no_meaning", False))
    gh_annotations = bool(getattr(args, "github_annotations", False)) or os.getenv("GITHUB_ACTIONS") == "true"

    present_units = [(u, tgt_map[u.key]) for u in src_units if u.key in tgt_map]
    meaning_map: dict[str, dict] = {}
    if not no_meaning and present_units:
        meaning_map, _ = check_meaning_batch(
            [{"id": u.key, "en": u.text, "t": t_text} for u, t_text in present_units],
            args.lang,
        )
        if any(m.get("verdict") == "unchecked" for m in meaning_map.values()):
            print("  [note] Meaning not checked (set ADAPTION_API_KEY for semantic meaning verification); technical & number/time checks ran.")
    elif no_meaning and present_units:
        # Offline / --no-meaning still runs deterministic number, scale, currency, and time-unit guards
        for u, t_text in present_units:
            det_status, det_reason = check_numbers_and_time_detailed(u.text, t_text, args.lang)
            if det_status != "ok":
                meaning_map[u.key] = {
                    "reads_as": "",
                    "verdict": "different",
                    "reason": det_reason,
                    "checked": False,
                    "model": "deterministic",
                }
            else:
                meaning_map[u.key] = {
                    "reads_as": "",
                    "verdict": "unchecked",
                    "reason": "Meaning not checked",
                    "checked": False,
                    "model": "",
                }

    failures = 0
    warnings = 0
    missing = 0
    summary_rows: list[dict[str, str]] = []
    sarif_findings: list[dict] = []
    for u in src_units:
        t_text = tgt_map.get(u.key)
        if t_text is None:
            missing += 1
            print(f"  [missing] {u.key}")
            if gh_annotations:
                print(f"::error file={tgt_path.as_posix()},line=1::Missing translation for key '{u.key}'")
            summary_rows.append({
                "key": u.key,
                "status": "MISSING",
                "en": u.text,
                "t": "",
                "reads_as": "",
                "detail": "Missing translation key",
            })
            sarif_findings.append({
                "file": tgt_path.as_posix(),
                "line": 1,
                "lang": args.lang,
                "key": u.key,
                "english": u.text,
                "translation": "",
                "status": "missing",
                "meaning": None,
                "checks": [{"name": "missing_key", "ok": False, "severity": "block", "detail": "Missing translation key"}],
                "suggested_fix": None,
                "suggested_fix_verified": False,
            })
            continue
        m_src = mask(u.text, icu_branch=u.icu is not None)
        tgt_masked = t_text
        if m_src.prefix and tgt_masked.startswith(m_src.prefix):
            tgt_masked = tgt_masked[len(m_src.prefix) :]
        for ti, tok in enumerate(m_src.tokens):
            tgt_masked = tgt_masked.replace(tok, f"{{PH{ti}}}", 1)
        checks = run_checks(m_src.masked, tgt_masked, m_src.tokens, m_src.prefix, args.lang, glossary, u.max_len, u.icu)
        m_res = meaning_map.get(u.key)
        if m_res is not None:
            checks.append(meaning_to_check(m_res))
        reads_as = str((m_res or {}).get("reads_as", "")).strip()
        line_no = _find_key_line(raw_tgt, u.key)
        if has_blocking_failure(checks):
            failures += 1
            details = "; ".join(c["detail"] for c in checks if not c["ok"] and c["severity"] == "block")
            print(f"  [fail] {u.key}: {details}")
            if gh_annotations:
                print(f"::error file={tgt_path.as_posix()},line={line_no}::{u.key}: {details}")
            row_status = "BLOCKED"
            finding_status = "blocked"
            detail_str = details
        elif any(not c["ok"] and c["severity"] == "warn" for c in checks):
            warnings += 1
            w_details = "; ".join(c["detail"] for c in checks if not c["ok"] and c["severity"] == "warn")
            print(f"  [warn] {u.key}: {w_details}")
            if gh_annotations and "not checked" not in w_details.lower():
                print(f"::warning file={tgt_path.as_posix()},line={line_no}::{u.key}: {w_details}")
            row_status = "WARN"
            finding_status = "warn"
            detail_str = w_details
        else:
            row_status = "PASSED"
            finding_status = "passed"
            detail_str = "Verified"
        summary_rows.append({
            "key": u.key,
            "status": row_status,
            "en": u.text,
            "t": t_text,
            "reads_as": reads_as or (u.text if row_status == "PASSED" else ""),
            "detail": detail_str,
            "suggested_fix": "",
        })
        sarif_findings.append({
            "file": tgt_path.as_posix(),
            "line": line_no,
            "lang": args.lang,
            "key": u.key,
            "english": u.text,
            "translation": t_text,
            "status": finding_status,
            "meaning": m_res,
            "checks": checks,
            "suggested_fix": None,
            "suggested_fix_verified": False,
        })

    # Optional: generate and independently re-verify replacement fixes for blocked keys
    write_fixed_opt = getattr(args, "write_fixed", "")
    want_fixes = bool(getattr(args, "suggest_fixes", False) or write_fixed_opt)
    verified_fix_map: dict[str, str] = {}
    if want_fixes and failures > 0:
        blocked_units = [u for u in src_units if any(r["key"] == u.key and r["status"] == "BLOCKED" for r in summary_rows)][:5]
        if blocked_units:
            try:
                fix_res = translate_batch(
                    blocked_units,
                    args.lang,
                    glossary=glossary,
                    use_tm=False,
                    check_meaning=not no_meaning,
                )
                fix_map: dict[str, tuple[str, bool]] = {}
                for item in fix_res.get("results", []):
                    if item.get("status") != "flagged" and item.get("translation"):
                        m_fix = item.get("meaning") or {}
                        verified = bool(m_fix.get("checked") and m_fix.get("verdict") == "same")
                        fix_map[item["key"]] = (item["translation"], verified)
                        if verified:
                            verified_fix_map[item["key"]] = item["translation"]
                for r in summary_rows:
                    if r["key"] in fix_map:
                        fix_txt, verified = fix_map[r["key"]]
                        r["suggested_fix"] = fix_txt
                        r["suggested_fix_verified"] = "1" if verified else ""
                        tag = "[verified-fix]" if verified else "[suggested-fix]"
                        print(f"  {tag} {r['key']}: {fix_txt}")
                for sf in sarif_findings:
                    if sf["key"] in fix_map:
                        sf["suggested_fix"], sf["suggested_fix_verified"] = fix_map[sf["key"]]
            except Exception as exc:
                print(f"  [note] Fix suggestion skipped ({type(exc).__name__}: {exc})")

    if write_fixed_opt and verified_fix_map:
        fmt_s, raw_s, _u, _w = _extract_file(src_path)
        patched_map = dict(tgt_map)
        patched_map.update(verified_fix_map)
        dest_fixed = (
            tgt_path.with_name(f"{tgt_path.stem}.fixed{tgt_path.suffix}")
            if write_fixed_opt == "AUTO"
            else Path(write_fixed_opt)
        )
        dest_fixed.parent.mkdir(parents=True, exist_ok=True)
        dest_fixed.write_text(_build_output(fmt_s, raw_s, patched_map, args.lang), encoding="utf-8")
        print(f"  [wrote-fixed] {dest_fixed} ({len(verified_fix_map)} verified fix(es))")

    # Write rich Markdown report directly to GitHub Actions Job Summary when available
    step_summary_path = os.getenv("GITHUB_STEP_SUMMARY", "").strip()
    if step_summary_path:
        try:
            has_fixes = any(r.get("suggested_fix") for r in summary_rows)
            has_verified_fixes = any(r.get("suggested_fix_verified") for r in summary_rows)
            fix_hdr = " Verified Fix |" if has_verified_fixes else (" Suggested Fix |" if has_fixes else "")
            verdict_icon = "❌ Blocked" if (failures > 0 or missing > 0) else "✅ Passed"
            md_lines = [
                f"### BhashaKit Localization Check (`{args.lang}`) — {verdict_icon}",
                "",
                f"Checked **{len(src_units)}** strings in `{tgt_path.as_posix()}`: **{failures}** blocked, **{warnings}** warnings, **{missing}** missing.",
                "",
                "| Key | Status | English Source | Translation | Your User Reads | Detail |" + fix_hdr,
                "|---|---|---|---|---|---|" + ("---|" if has_fixes else ""),
            ]
            for r in summary_rows[:50]:
                badge = "❌ BLOCKED" if r["status"] in ("BLOCKED", "MISSING") else ("⚠️ WARN" if r["status"] == "WARN" else "✅ PASSED")
                fix_col = ""
                if has_fixes:
                    fix_val = r.get("suggested_fix", "")
                    if fix_val and has_verified_fixes and not r.get("suggested_fix_verified"):
                        fix_col = f" {_md_escape(fix_val, 140)} *(unverified)* |"
                    else:
                        fix_col = f" {_md_escape(fix_val, 140)} |" if fix_val else " — |"
                md_lines.append(
                    f"| `{_md_escape(r['key'], 140)}` | {badge} | {_md_escape(r['en'], 140)} | {_md_escape(r['t'], 140)} | {_md_escape(r['reads_as'], 140)} | {_md_escape(r['detail'], 140)} |{fix_col}"
                )
            md_lines.extend(["", "_Checked semantic meaning, Indic digits/time units, scripts, and placeholders._", ""])
            with Path(step_summary_path).open("a", encoding="utf-8") as sf:
                sf.write("\n".join(md_lines) + "\n")
        except OSError:
            pass

    # Optional SARIF 2.1.0 report for GitHub Code Scanning / enterprise CI
    sarif_out = getattr(args, "sarif", "")
    if sarif_out:
        sarif_doc = build_sarif_report(sarif_findings)
        Path(sarif_out).write_text(json.dumps(sarif_doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    print(f"Checked {len(src_units)} strings ({args.lang}): {failures} failed, {warnings} warnings, {missing} missing")
    return 1 if (failures > 0 or missing > 0) else 0


def cmd_translate(args: argparse.Namespace) -> int:
    src_path = Path(args.file)
    try:
        fmt, raw_src, units, _ = _extract_file(src_path)
    except (OSError, UnsupportedFormat) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 2

    langs = [l.strip() for l in args.lang.split(",") if l.strip()]
    for l in langs:
        get_language(l)
    glossary = [g.strip() for g in (args.glossary or "").split(",") if g.strip()]
    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)

    ext = ".json" if fmt == "json" else ".arb" if fmt == "arb" else ".xml" if fmt == "android" else ".xliff"
    runner = translate_batch_consensus if getattr(args, "consensus", False) else translate_batch
    step = 10
    for lang in langs:
        tmap: dict[str, str] = {}
        ok = fixed = flagged = 0
        for i in range(0, len(units), step):
            res = runner(units[i : i + step], lang, glossary=glossary, use_tm=not args.no_tm)
            for item in res["results"]:
                if item["status"] == "flagged":
                    flagged += 1
                else:
                    tmap[item["key"]] = item["translation"]
                    if item["status"] == "fixed":
                        fixed += 1
                    else:
                        ok += 1
        built = _build_output(fmt, raw_src, tmap, lang)
        dest = out_dir / f"{lang}{ext}"
        dest.write_text(built, encoding="utf-8")
        print(f"Wrote {dest} ({ok} ok, {fixed} fixed, {flagged} flagged)")
    return 0


def cmd_init(args: argparse.Namespace) -> int:
    src_path = Path(args.file)
    try:
        fmt, _raw, units, _ = _extract_file(src_path)
    except (OSError, UnsupportedFormat) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 2
    report = audit_units(units)
    langs = [l.strip() for l in args.lang.split(",") if l.strip()]
    for l in langs:
        get_language(l)
    cfg = {
        "source": str(src_path),
        "format": fmt,
        "languages": langs,
        "out_dir": args.out,
        "glossary": report["suggested_glossary"],
        "consensus": bool(args.consensus),
    }
    cfg_path = Path(args.config)
    cfg_path.write_text(json.dumps(cfg, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Created {cfg_path} (format={fmt}, languages={','.join(langs)}, glossary={len(cfg['glossary'])} terms)")
    if getattr(args, "ci", False):
        wf_path = cfg_path.parent / ".github" / "workflows" / "bhashakit-check.yml"
        wf_path.parent.mkdir(parents=True, exist_ok=True)
        ext = ".json" if fmt == "json" else ".arb" if fmt == "arb" else ".xml" if fmt == "android" else ".xliff"
        out_dir_posix = Path(args.out).as_posix().rstrip("/")
        glossary_csv = ",".join(cfg["glossary"])
        step_blocks: list[str] = []
        for lc in langs:
            tgt_posix = f"{out_dir_posix}/{lc}{ext}"
            step_blocks.append(
                f"      - name: Check {lc} localization\n"
                f"        uses: car-ui/bhashakit@main\n"
                f"        with:\n"
                f"          source: '{src_path.as_posix()}'\n"
                f"          target: '{tgt_posix}'\n"
                f"          lang: '{lc}'\n"
                f"          glossary: '{glossary_csv}'\n"
                f"          adaption_api_key: ${{{{ secrets.ADAPTION_API_KEY }}}}"
            )
        wf_path.write_text(
            "name: BhashaKit Localization Check\n"
            "on:\n"
            "  pull_request:\n"
            "    paths:\n"
            f"      - '{src_path.as_posix()}'\n"
            f"      - '{out_dir_posix}/**'\n"
            "jobs:\n"
            "  check:\n"
            "    runs-on: ubuntu-latest\n"
            "    steps:\n"
            "      - uses: actions/checkout@v7\n"
            + "\n".join(step_blocks)
            + "\n",
            encoding="utf-8",
        )
        print(f"Created {wf_path}")
    return 0


def cmd_sync(args: argparse.Namespace) -> int:
    cfg_path = Path(args.config)
    if not cfg_path.exists():
        print(f"Config not found: {cfg_path}", file=sys.stderr)
        return 2
    cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
    src_path = Path(cfg["source"])
    try:
        fmt, raw_src, units, _ = _extract_file(src_path)
    except (OSError, UnsupportedFormat) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 2

    out_dir = Path(cfg.get("out_dir", "locales"))
    out_dir.mkdir(parents=True, exist_ok=True)
    ext = ".json" if fmt == "json" else ".arb" if fmt == "arb" else ".xml" if fmt == "android" else ".xliff"
    glossary = [str(g).strip() for g in cfg.get("glossary", []) if str(g).strip()]
    runner = translate_batch_consensus if cfg.get("consensus", False) else translate_batch
    lock_path = cfg_path.parent / ".bhashakit-lock.json"
    lock_data: dict[str, dict[str, str]] = (
        json.loads(lock_path.read_text(encoding="utf-8")) if lock_path.exists() else {}
    )

    for lang in cfg["languages"]:
        get_language(lang)
        dest = out_dir / f"{lang}{ext}"
        existing_map: dict[str, str] = {}
        if dest.exists():
            try:
                existing_map = _load_target_map(dest)
            except (OSError, UnsupportedFormat, json.JSONDecodeError):
                existing_map = {}

        lang_lock = lock_data.get(lang, {})
        tmap: dict[str, str] = {}
        pending = []
        reused = 0
        for u in units:
            h = _source_hash(u.text)
            if u.key in existing_map and lang_lock.get(u.key) == h:
                tmap[u.key] = existing_map[u.key]
                reused += 1
            else:
                pending.append(u)

        ok = fixed = flagged = 0
        for i in range(0, len(pending), 10):
            res = runner(pending[i : i + 10], lang, glossary=glossary, use_tm=not args.no_tm)
            for item in res["results"]:
                if item["status"] == "flagged":
                    flagged += 1
                else:
                    tmap[item["key"]] = item["translation"]
                    if item["status"] == "fixed":
                        fixed += 1
                    else:
                        ok += 1

        dest.write_text(_build_output(fmt, raw_src, tmap, lang), encoding="utf-8")
        lock_data[lang] = {u.key: _source_hash(u.text) for u in units if u.key in tmap}
        print(f"Synced {dest} (reused {reused}, ok {ok}, fixed {fixed}, flagged {flagged})")

        chk_args = argparse.Namespace(
            source=str(src_path),
            target=str(dest),
            lang=lang,
            glossary=",".join(glossary),
        )
        if cmd_check(chk_args) != 0:
            return 1

    lock_path.write_text(json.dumps(lock_data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return 0


def cmd_scan_code(args: argparse.Namespace) -> int:
    target = Path(args.path)
    if not target.exists():
        print(f"Path not found: {target}", file=sys.stderr)
        return 2
    report = scan_jsx_path(target)
    print(f"Scanned {report['files_scanned']} JSX/TSX files: {report['count']} hardcoded strings found")
    for item in report["findings"][:20]:
        print(f"  {item['file']}:{item['line']} [{item['kind']}] -> {item['suggested_key']}: {item['text']!r}")
    if args.out:
        out_path = Path(args.out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(report["suggested_en_json"], indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"Wrote suggested keys to {out_path}")
    return 1 if (args.strict and report["count"] > 0) else 0


def cmd_pseudoloc(args: argparse.Namespace) -> int:
    src_path = Path(args.file)
    try:
        fmt, raw_src, units, _ = _extract_file(src_path)
    except (OSError, UnsupportedFormat) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 2
    glossary = [g.strip() for g in (args.glossary or "").split(",") if g.strip()]
    tmap = {u.key: pseudolocalize(u.text, expansion=args.expansion, glossary=glossary) for u in units}
    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(_build_output(fmt, raw_src, tmap, "pseudo"), encoding="utf-8")
    print(f"Wrote pseudo-localized {out_path} ({len(tmap)} strings, +{int(args.expansion * 100)}% expansion)")
    return 0


def cmd_doctor(_args: argparse.Namespace) -> int:
    print(f"Python: {sys.version.split()[0]}")
    try:
        import adaption  # type: ignore[import-untyped]
        print(f"Adaption SDK: {getattr(adaption, '__version__', 'installed')}")
    except ImportError:
        print("Adaption SDK: not installed")
    key_set = bool(os.getenv("ADAPTION_API_KEY", "").strip())
    fake_mode = os.getenv("FAKE_LLM", "0") == "1"
    print(f"ADAPTION_API_KEY: {'configured' if key_set else 'missing'} (FAKE_LLM={'1' if fake_mode else '0'})")

    fs_counts: dict[str, int] = {}
    for lc in LANGUAGES:
        loaded = _load_index(lc)
        fs_counts[lc] = len(loaded[0]) if loaded else 0
    print(f"Few-shot BM25 index: {sum(fs_counts.values())} rows ({fs_counts})")
    tm = get_tm_stats()
    print(f"Translation Memory: {tm.get('total', 0)} cached strings ({tm.get('by_language', {})})")
    print("Supported formats: json, arb (Flutter), android (strings.xml), xliff (1.2), jsx/tsx scan-code")
    return 0


def main(argv: list[str] | None = None) -> int:
    load_dotenv()
    parser = argparse.ArgumentParser(prog="bhashakit", description="BhashaKit Indic UI localization CLI")
    sub = parser.add_subparsers(dest="command", required=True)

    p_audit = sub.add_parser("audit", help="Pre-flight i18n audit of a locale file")
    p_audit.add_argument("file", help="Path to en.json, strings.xml, or .xlf/.xliff")
    p_audit.add_argument("--strict", action="store_true", help="Exit non-zero on audit warnings")
    p_audit.set_defaults(func=cmd_audit)

    p_check = sub.add_parser("check", help="Verify a translated locale file against source (technical + meaning)")
    p_check.add_argument("source", help="Source English locale file")
    p_check.add_argument("target", help="Translated target locale file")
    p_check.add_argument("--lang", required=True, help="Target language code (hi, bn, mr, te, ta, kn)")
    p_check.add_argument("--glossary", default="", help="Comma-separated protected terms")
    p_check.add_argument("--no-meaning", action="store_true", help="Skip LLM meaning check (technical checks only)")
    p_check.add_argument("--github-annotations", action="store_true", help="Emit ::error file=...,line=... annotations for GitHub Actions")
    p_check.add_argument("--sarif", default="", help="Optional path to write SARIF 2.1.0 report for GitHub Code Scanning")
    p_check.add_argument("--suggest-fixes", action="store_true", help="Generate and re-verify replacement translations for blocked keys")
    p_check.add_argument("--write-fixed", nargs="?", const="AUTO", default="", help="Write a patched target file containing only meaning-verified fixes (defaults to <target>.fixed.<ext>)")
    p_check.set_defaults(func=cmd_check)

    p_tr = sub.add_parser("translate", help="Translate a locale file into Indic languages")
    p_tr.add_argument("file", help="Source English locale file")
    p_tr.add_argument("--lang", required=True, help="Comma-separated language codes")
    p_tr.add_argument("--out", default="locales", help="Output directory")
    p_tr.add_argument("--glossary", default="", help="Comma-separated protected terms")
    p_tr.add_argument("--no-tm", action="store_true", help="Disable SQLite/Postgres TM cache")
    p_tr.add_argument("--consensus", action="store_true", help="Use 5-model chrF MBR consensus")
    p_tr.set_defaults(func=cmd_translate)

    p_init = sub.add_parser("init", help="Generate bhashakit.config.json from a source file")
    p_init.add_argument("file", help="Source English locale file")
    p_init.add_argument("--lang", default="hi,ta", help="Comma-separated language codes")
    p_init.add_argument("--out", default="locales", help="Output directory")
    p_init.add_argument("--config", default="bhashakit.config.json", help="Config output path")
    p_init.add_argument("--consensus", action="store_true", help="Enable MBR consensus in sync")
    p_init.add_argument("--ci", action="store_true", help="Scaffold .github/workflows/bhashakit-sync.yml")
    p_init.set_defaults(func=cmd_init)

    p_sync = sub.add_parser("sync", help="Translate and verify targets defined in bhashakit.config.json")
    p_sync.add_argument("--config", default="bhashakit.config.json", help="Config path")
    p_sync.add_argument("--no-tm", action="store_true", help="Disable SQLite/Postgres TM cache")
    p_sync.set_defaults(func=cmd_sync)

    p_scan = sub.add_parser("scan-code", help="Scan React/Next.js JSX/TSX files for hardcoded UI strings")
    p_scan.add_argument("path", help="JSX/TSX file or directory to scan")
    p_scan.add_argument("--out", default="", help="Optional path to write suggested en.json")
    p_scan.add_argument("--strict", action="store_true", help="Exit non-zero if hardcoded strings are found")
    p_scan.set_defaults(func=cmd_scan_code)

    p_pseudo = sub.add_parser("pseudoloc", help="Generate +35% expanded pseudo-localized file for UI overflow testing")
    p_pseudo.add_argument("file", help="Source English locale file")
    p_pseudo.add_argument("--out", default="pseudo.json", help="Output file path")
    p_pseudo.add_argument("--expansion", type=float, default=0.35, help="Expansion ratio (default 0.35)")
    p_pseudo.add_argument("--glossary", default="UPI,OTP", help="Comma-separated protected terms")
    p_pseudo.set_defaults(func=cmd_pseudoloc)

    p_doc = sub.add_parser("doctor", help="Check Adaption SDK, API key, few-shot indices, and TM health")
    p_doc.set_defaults(func=cmd_doctor)

    args = parser.parse_args(argv)
    return int(args.func(args))
