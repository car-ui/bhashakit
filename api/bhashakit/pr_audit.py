"""Live public GitHub Pull Request localization auditor.

Fetches changed Indic locale files from any public GitHub PR, resolves the
matching English source file at the PR head commit, runs technical + deterministic
number/time + cross-family meaning checks, and optionally generates & re-verifies
a safe replacement suggestion for every blocked string.
"""

from __future__ import annotations

import os
import re
from pathlib import PurePosixPath
from typing import Any

import httpx

from .build_android import build_android
from .build_arb import build_arb
from .build_json import build_json
from .build_xliff import build_xliff
from .checks import compute_confidence, has_blocking_failure, run_checks
from .detect import UnsupportedFormat, detect_format
from .extract_android import extract_android
from .extract_arb import extract_arb
from .extract_json import extract_json
from .extract_xliff import extract_xliff
from .github_repo import RepoError
from .glossary import normalize_glossary
from .languages import LANGUAGES, get_language
from .mask import mask
from .meaning import check_meaning_batch, meaning_to_check
from .pipeline import translate_batch
from .units import Unit

_PR_URL_RE = re.compile(
    r"^(?:https?://)?(?:www\.)?github\.com/([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+)/pull/(\d+)(?:/.*)?$"
)
_LANG_CODES = set(LANGUAGES.keys())
_LANG_FILE_RE = re.compile(r"(?:^|[/_-])(hi|bn|mr|te|ta|kn)(?:\.(?:json|arb|xlf|xliff)|/strings\.xml)$", re.IGNORECASE)
_ANDROID_LANG_RE = re.compile(r"values-(hi|bn|mr|te|ta|kn)/strings\.xml$", re.IGNORECASE)


def parse_pr_url(pr_url: str) -> tuple[str, str, int]:
    cleaned = pr_url.strip().rstrip("/")
    m = _PR_URL_RE.match(cleaned)
    if not m:
        raise RepoError(400, "invalid_pr_url", "Enter a valid public GitHub pull request URL (e.g. https://github.com/owner/repo/pull/6).")
    return m.group(1), m.group(2), int(m.group(3))


def _gh_headers() -> dict[str, str]:
    headers = {"Accept": "application/vnd.github+json", "User-Agent": "BhashaKit-PRAudit/2.0"}
    token = os.getenv("GITHUB_TOKEN", "").strip()
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return headers


def _detect_target_lang(path: str) -> str | None:
    m_and = _ANDROID_LANG_RE.search(path)
    if m_and:
        return m_and.group(1).lower()
    m = _LANG_FILE_RE.search(path)
    if m:
        return m.group(1).lower()
    return None


def _candidate_english_paths(target_path: str, lang: str) -> list[str]:
    p = PurePosixPath(target_path)
    candidates: list[str] = []
    if _ANDROID_LANG_RE.search(target_path):
        candidates.append(re.sub(rf"values-{lang}/strings\.xml$", "values/strings.xml", target_path, flags=re.IGNORECASE))
    name = p.name
    parent = str(p.parent) if str(p.parent) != "." else ""
    prefix = f"{parent}/" if parent else ""
    if name.lower() == f"{lang}.json":
        candidates.append(f"{prefix}en.json")
    elif name.lower().endswith(f"_{lang}.arb"):
        candidates.append(f"{prefix}{name[: -(len(lang) + 5)]}_en.arb")
    elif name.lower() == f"{lang}.arb":
        candidates.append(f"{prefix}en.arb")
    elif name.lower().endswith(f"_{lang}.json"):
        candidates.append(f"{prefix}{name[: -(len(lang) + 6)]}_en.json")
    elif name.lower().endswith(f".{lang}.json"):
        candidates.append(f"{prefix}{name[: -(len(lang) + 6)]}.en.json")
    elif name.lower().endswith((".xlf", ".xliff")):
        ext = p.suffix
        candidates.append(f"{prefix}en{ext}")
    # Also try replacing /<lang>/ directory segment with /en/
    if f"/{lang}/" in target_path:
        candidates.append(target_path.replace(f"/{lang}/", "/en/"))
    return list(dict.fromkeys(candidates))


def _extract_map(filename: str, content: str) -> tuple[list[Unit], dict[str, str]]:
    fmt = detect_format(filename, content)
    if fmt == "json":
        units, _ = extract_json(content)
    elif fmt == "arb":
        units, _ = extract_arb(content)
    elif fmt == "android":
        units, _ = extract_android(content)
    else:
        units, _ = extract_xliff(content)
    return units, {u.key: u.text for u in units}


def _find_key_line(raw_text: str, key: str) -> int:
    leaf = key.split(".")[-1].split("[")[0]
    needles = [f'"{leaf}"', f'name="{key}"', f'name="{leaf}"', f'id="{key}"', f'id="{leaf}"']
    for lineno, line in enumerate(raw_text.splitlines(), start=1):
        if any(n in line for n in needles):
            return lineno
    return 1


def _fetch_raw(client: httpx.Client, owner: str, repo: str, ref: str, path: str) -> str | None:
    url = f"https://raw.githubusercontent.com/{owner}/{repo}/{ref}/{path}"
    resp = client.get(url, headers={"User-Agent": "BhashaKit-PRAudit/2.0"})
    if resp.status_code == 200:
        return resp.text
    return None


def audit_github_pr(
    pr_url: str,
    glossary: list[str] | None = None,
    suggest_fixes: bool = True,
    max_strings: int = 30,
) -> dict[str, Any]:
    """Fetch a public GitHub PR and audit all changed Indic locale files."""
    owner, repo, number = parse_pr_url(pr_url)
    clean_glossary = normalize_glossary(glossary or ["UPI", "OTP"])

    with httpx.Client(timeout=20.0, follow_redirects=True) as client:
        pr_resp = client.get(f"https://api.github.com/repos/{owner}/{repo}/pulls/{number}", headers=_gh_headers())
        if pr_resp.status_code == 404:
            raise RepoError(404, "pr_not_found", f"Pull request {owner}/{repo}#{number} not found or repository is private.")
        if pr_resp.status_code == 403:
            raise RepoError(429, "github_rate_limited", "GitHub API rate limit reached; try again shortly.")
        if pr_resp.status_code != 200:
            raise RepoError(502, "github_error", f"GitHub API returned {pr_resp.status_code} for PR.")
        pr_data = pr_resp.json()
        head_sha = pr_data["head"]["sha"]
        head_owner = pr_data["head"]["repo"]["owner"]["login"] if pr_data.get("head", {}).get("repo") else owner
        head_repo = pr_data["head"]["repo"]["name"] if pr_data.get("head", {}).get("repo") else repo

        files_resp = client.get(
            f"https://api.github.com/repos/{owner}/{repo}/pulls/{number}/files?per_page=100",
            headers=_gh_headers(),
        )
        if files_resp.status_code != 200:
            raise RepoError(502, "github_error", "Could not list changed files in pull request.")
        changed_files = files_resp.json()

        indic_files: list[tuple[str, str]] = []
        for f in changed_files:
            if f.get("status") == "removed":
                continue
            fpath = str(f.get("filename", ""))
            lc = _detect_target_lang(fpath)
            if lc and lc in _LANG_CODES:
                indic_files.append((fpath, lc))

        if not indic_files:
            raise RepoError(
                404,
                "no_indic_locale_files",
                "No changed Indian-language locale files (hi, bn, mr, te, ta, kn in JSON/ARB/XML/XLIFF) were found in this PR.",
            )

        findings: list[dict[str, Any]] = []
        audited_files: list[dict[str, Any]] = []
        skipped_files: list[dict[str, str]] = []
        unchecked_overflow = 0
        remaining = max_strings

        for tgt_path, lang in indic_files:
            if remaining <= 0:
                skipped_files.append({"file": tgt_path, "reason": f"per-PR string cap ({max_strings}) reached"})
                continue
            tgt_raw = _fetch_raw(client, head_owner, head_repo, head_sha, tgt_path)
            if not tgt_raw:
                skipped_files.append({"file": tgt_path, "reason": "could not fetch target file from PR head"})
                continue
            src_raw = None
            src_path_used = ""
            for cand_en in _candidate_english_paths(tgt_path, lang):
                src_raw = _fetch_raw(client, head_owner, head_repo, head_sha, cand_en) or _fetch_raw(
                    client, owner, repo, pr_data["base"]["sha"], cand_en
                )
                if src_raw:
                    src_path_used = cand_en
                    break
            if not src_raw:
                skipped_files.append({"file": tgt_path, "reason": "no matching English source locale file found"})
                continue

            try:
                src_units, _ = _extract_map(src_path_used, src_raw)
                _, tgt_map = _extract_map(tgt_path, tgt_raw)
            except UnsupportedFormat:
                skipped_files.append({"file": tgt_path, "reason": "unsupported locale file format"})
                continue

            matched_units = [u for u in src_units if u.key in tgt_map]
            slice_units = matched_units[:remaining]
            if len(matched_units) > len(slice_units):
                unchecked_overflow += len(matched_units) - len(slice_units)
            remaining -= len(slice_units)
            if not slice_units:
                skipped_files.append({"file": tgt_path, "reason": "no matching source keys present in target file"})
                continue

            meaning_map, _ = check_meaning_batch(
                [{"id": u.key, "en": u.text, "t": tgt_map[u.key]} for u in slice_units],
                lang,
            )

            blocked_for_fix: list[tuple[dict[str, Any], Unit]] = []
            file_blocked = 0
            file_warn = 0

            for u in slice_units:
                t_text = tgt_map[u.key]
                m_src = mask(u.text, icu_branch=u.icu is not None)
                tgt_masked = t_text
                if m_src.prefix and tgt_masked.startswith(m_src.prefix):
                    tgt_masked = tgt_masked[len(m_src.prefix) :]
                for ti, tok in enumerate(m_src.tokens):
                    tgt_masked = tgt_masked.replace(tok, f"{{PH{ti}}}", 1)

                checks = run_checks(m_src.masked, tgt_masked, m_src.tokens, m_src.prefix, lang, clean_glossary, u.max_len, u.icu)
                m_res = meaning_map.get(u.key)
                if m_res is not None:
                    checks.append(meaning_to_check(m_res))

                is_blocked = has_blocking_failure(checks)
                is_warn = not is_blocked and any(not c["ok"] and c["severity"] == "warn" for c in checks)
                status = "blocked" if is_blocked else ("warn" if is_warn else "passed")
                if is_blocked:
                    file_blocked += 1
                elif is_warn:
                    file_warn += 1

                conf = compute_confidence(checks, 1, "model", "flagged" if is_blocked else "ok", meaning=m_res)
                row = {
                    "file": tgt_path,
                    "source_file": src_path_used,
                    "line": _find_key_line(tgt_raw, u.key),
                    "lang": lang,
                    "key": u.key,
                    "english": u.text,
                    "translation": t_text,
                    "status": status,
                    "confidence": conf,
                    "meaning": m_res,
                    "checks": checks,
                    "suggested_fix": None,
                    "suggested_fix_verified": False,
                }
                findings.append(row)
                if is_blocked and suggest_fixes and len(blocked_for_fix) < 5:
                    blocked_for_fix.append((row, u))

            # Auto-generate AND independently re-verify a safe fix for blocked strings (up to 5 per file)
            if blocked_for_fix:
                try:
                    fix_res = translate_batch(
                        [u for _, u in blocked_for_fix],
                        lang,
                        glossary=clean_glossary,
                        use_tm=False,
                        check_meaning=True,
                    )
                    by_key = {item["key"]: item for item in fix_res.get("results", [])}
                    for row, u in blocked_for_fix:
                        repaired = by_key.get(u.key)
                        if repaired and repaired.get("status") != "flagged" and repaired.get("translation"):
                            row["suggested_fix"] = repaired["translation"]
                            m_fix = repaired.get("meaning") or {}
                            row["suggested_fix_verified"] = bool(m_fix.get("checked") and m_fix.get("verdict") == "same")
                except Exception:
                    pass

            audited_files.append({
                "file": tgt_path,
                "source_file": src_path_used,
                "lang": lang,
                "checked": len(slice_units),
                "blocked": file_blocked,
                "warnings": file_warn,
            })

    total_blocked = sum(1 for f in findings if f["status"] == "blocked")
    total_warn = sum(1 for f in findings if f["status"] == "warn")
    total_passed = sum(1 for f in findings if f["status"] == "passed")
    verdict = "blocked" if total_blocked > 0 else ("warn" if (total_warn > 0 or skipped_files or unchecked_overflow > 0) else "passed")
    summary = {
        "files_checked": len(audited_files),
        "strings_checked": len(findings),
        "blocked": total_blocked,
        "warnings": total_warn,
        "passed": total_passed,
        "skipped_files": skipped_files,
        "truncated": unchecked_overflow > 0 or any("cap" in s["reason"] for s in skipped_files),
        "unchecked_strings": unchecked_overflow,
    }
    pr_title = str(pr_data.get("title", ""))

    return {
        "repo": f"{owner}/{repo}",
        "pr_number": number,
        "pr_url": f"https://github.com/{owner}/{repo}/pull/{number}",
        "pr_title": pr_title,
        "pr_state": str(pr_data.get("state", "open")),
        "verdict": verdict,
        "summary": summary,
        "files": audited_files,
        "findings": findings,
        "sarif_json": build_sarif_report(findings),
        "markdown_report": build_markdown_audit_report(
            title=f"BhashaKit PR Audit — {owner}/{repo}#{number}",
            subtitle=pr_title or f"https://github.com/{owner}/{repo}/pull/{number}",
            findings=findings,
            summary=summary,
            verdict=verdict,
        ),
    }


def _classify_sarif_rule(finding: dict[str, Any]) -> tuple[str, str]:
    """Map a finding to a specific SARIF 2.1.0 ruleId and concise detail text."""
    status = finding.get("status", "passed")
    if status == "missing":
        return "bhashakit/missing-translation", "Missing translation key in target locale file."

    checks = finding.get("checks") or []
    failed = [c for c in checks if not c.get("ok")]
    block_failed = [c for c in failed if c.get("severity") == "block"]
    relevant = block_failed or failed
    detail = "; ".join(str(c.get("detail", "")).strip() for c in relevant if c.get("detail"))
    if not detail:
        m = finding.get("meaning") or {}
        detail = str(m.get("reason") or "Localization check failed")

    if status == "warn":
        return "bhashakit/localization-warning", detail

    names = {str(c.get("name", "")) for c in relevant}
    detail_lower = detail.lower()
    if any(k in detail_lower for k in ("currency mismatch", "number mismatch", "amount mismatch", "time unit")):
        return "bhashakit/number-or-time-mismatch", detail
    if any(n in ("meaning", "meaning_ok") for n in names):
        return "bhashakit/meaning-reversed", detail
    return "bhashakit/placeholder-or-script-guard", detail


def build_sarif_report(findings: list[dict[str, Any]]) -> dict[str, Any]:
    """Build a SARIF 2.1.0 document compatible with GitHub Code Scanning."""
    results: list[dict[str, Any]] = []
    for f in findings:
        status = f.get("status", "passed")
        if status == "passed":
            continue
        rule_id, detail = _classify_sarif_rule(f)
        if status == "warn" and "not checked" in detail.lower():
            continue
        level = "error" if status in ("blocked", "missing") else "warning"
        m = f.get("meaning") or {}
        reads_as = str(m.get("reads_as", "")).strip()
        msg_parts = [f"{f.get('key', '')}: {detail}"]
        if reads_as:
            msg_parts.append(f'Your user reads: "{reads_as}".')
        if f.get("suggested_fix"):
            label = "Verified fix" if f.get("suggested_fix_verified") else "Suggested fix"
            msg_parts.append(f"{label}: {f['suggested_fix']}")

        results.append({
            "ruleId": rule_id,
            "level": level,
            "message": {"text": " ".join(msg_parts)},
            "locations": [{
                "physicalLocation": {
                    "artifactLocation": {"uri": str(f.get("file", "target.json"))},
                    "region": {"startLine": max(1, int(f.get("line", 1)))},
                }
            }],
            "properties": {
                "key": f.get("key", ""),
                "lang": f.get("lang", ""),
                "english": f.get("english", ""),
                "translation": f.get("translation", ""),
                "reads_as": reads_as,
                "suggested_fix": f.get("suggested_fix"),
                "suggested_fix_verified": bool(f.get("suggested_fix_verified", False)),
            },
        })

    return {
        "version": "2.1.0",
        "$schema": "https://json.schemastore.org/sarif-2.1.0.json",
        "runs": [{
            "tool": {
                "driver": {
                    "name": "BhashaKit",
                    "informationUri": "https://github.com/car-ui/bhashakit",
                    "rules": [
                        {
                            "id": "bhashakit/meaning-reversed",
                            "shortDescription": {"text": "Translation changes or reverses the English meaning"},
                            "help": {"text": "A cross-family semantic verifier detected that the Indian-language translation communicates a different or opposite meaning to users."},
                        },
                        {
                            "id": "bhashakit/number-or-time-mismatch",
                            "shortDescription": {"text": "Swapped amount, currency symbol, or time unit"},
                            "help": {"text": "Deterministic checks detected mismatched digits, currency symbols (e.g. ₹ vs $), or time units (e.g. minutes vs hours)."},
                        },
                        {
                            "id": "bhashakit/placeholder-or-script-guard",
                            "shortDescription": {"text": "Broken placeholder, protected glossary term, or wrong Indic script"},
                            "help": {"text": "Technical localization guard caught a corrupted placeholder, translated brand/glossary term, or invalid target script."},
                        },
                        {
                            "id": "bhashakit/missing-translation",
                            "shortDescription": {"text": "Missing key in target locale file"},
                            "help": {"text": "A key present in the English source locale file is missing from the target Indian-language file."},
                        },
                        {
                            "id": "bhashakit/localization-warning",
                            "shortDescription": {"text": "Localization review warning"},
                            "help": {"text": "Non-blocking warning such as length expansion or uncertain meaning requiring human review."},
                        },
                    ],
                }
            },
            "results": results,
        }],
    }


def _md_escape(text: str, limit: int = 160) -> str:
    # Untrusted locale strings end up in a PR comment / downloaded report, so neutralise
    # table breaks, raw HTML, markdown links/code and spreadsheet-formula prefixes.
    s = str(text or "").replace("\r", " ").replace("\n", " ").strip()[:limit]
    s = (
        s.replace("\\", "\\\\")
        .replace("|", "\\|")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace("`", "\\`")
        .replace("[", "\\[")
        .replace("]", "\\]")
    )
    if s[:1] in ("=", "+", "-", "@"):
        s = "\u200b" + s  # zero-width guard so Excel/Sheets never treat it as a formula
    return s


def build_markdown_audit_report(
    title: str,
    subtitle: str,
    findings: list[dict[str, Any]],
    summary: dict[str, Any],
    verdict: str,
) -> str:
    """Build a crisp GitHub-ready Markdown audit report."""
    verdict_badge = "❌ BLOCKED" if verdict == "blocked" else ("⚠️ WARNINGS" if verdict == "warn" else "✅ PASSED")
    order = {"blocked": 0, "missing": 1, "warn": 2, "passed": 3}
    ordered = sorted(findings, key=lambda r: (order.get(str(r.get("status", "passed")), 9), str(r.get("key", ""))))
    has_fixes = any(r.get("suggested_fix") for r in ordered)

    lines = [
        f"## {title} — {verdict_badge}",
        "",
        f"> {subtitle}",
        "",
        (
            f"- **Strings checked:** {summary.get('strings_checked', len(ordered))}  \n"
            f"- **Blocked:** {summary.get('blocked', 0)} · "
            f"**Missing:** {summary.get('missing', 0)} · "
            f"**Warnings:** {summary.get('warnings', 0)} · "
            f"**Passed:** {summary.get('passed', 0)}"
        ),
        *(
            [
                "",
                "> ⚠️ **Coverage note:** "
                + "; ".join(
                    [
                        *(
                            [f"{summary['unchecked_strings']} additional string(s) exceeded per-audit cap and were not checked"]
                            if summary.get("unchecked_strings")
                            else []
                        ),
                        *(
                            [
                                f"Skipped {len(summary['skipped_files'])} file(s): "
                                + ", ".join(f"`{_md_escape(sf['file'], 60)}` ({_md_escape(sf['reason'], 60)})" for sf in summary["skipped_files"][:5])
                            ]
                            if summary.get("skipped_files")
                            else []
                        ),
                        *(
                            [f"Truncated at first {summary.get('strings_checked')} of {summary.get('total_source_strings')} source strings"]
                            if summary.get("truncated") and summary.get("total_source_strings")
                            else []
                        ),
                    ]
                ),
            ]
            if (summary.get("skipped_files") or summary.get("unchecked_strings") or summary.get("truncated"))
            else []
        ),
        "",
        "| Key | Status | English Source | Translation | Your User Reads | Detail |"
        + (" Verified Fix |" if has_fixes else ""),
        "|---|---|---|---|---|---|" + ("---|" if has_fixes else ""),
    ]

    for f in ordered[:100]:
        st = str(f.get("status", "passed"))
        badge = (
            "❌ BLOCKED"
            if st == "blocked"
            else ("❌ MISSING" if st == "missing" else ("⚠️ WARN" if st == "warn" else "✅ PASSED"))
        )
        m = f.get("meaning") or {}
        reads_as = str(m.get("reads_as", "")).strip()
        if st == "passed":
            detail = "Verified"
            reads_as = reads_as or str(f.get("english", ""))
        else:
            _, detail = _classify_sarif_rule(f)
        fix_col = ""
        if has_fixes:
            fix = str(f.get("suggested_fix") or "")
            fix_col = f" {_md_escape(fix)} |" if fix else " — |"
        lines.append(
            f"| `{_md_escape(str(f.get('key', '')), 80)}` | {badge} | "
            f"{_md_escape(str(f.get('english', '')))} | {_md_escape(str(f.get('translation', '')))} | "
            f"{_md_escape(reads_as)} | {_md_escape(detail)} |{fix_col}"
        )

    lines.append("")
    lines.append("_Generated by [BhashaKit](https://github.com/car-ui/bhashakit) — cross-family semantic meaning, Indic digit/time, and placeholder guard._")
    return "\n".join(lines) + "\n"


def _rebuild_target_file(fmt: str, source_content: str, merged_map: dict[str, str], lang: str) -> str:
    if fmt == "json":
        return build_json(source_content, merged_map)
    if fmt == "arb":
        return build_arb(source_content, merged_map, lang=lang)
    if fmt == "android":
        return build_android(source_content, merged_map)
    return build_xliff(source_content, merged_map, lang=lang)


def audit_locale_pair(
    source_filename: str,
    source_content: str,
    target_filename: str,
    target_content: str,
    lang: str,
    glossary: list[str] | None = None,
    suggest_fixes: bool = True,
    check_meaning: bool = True,
    max_strings: int = 50,
) -> dict[str, Any]:
    """Audit an uploaded English source file against a target Indic locale file."""
    get_language(lang)
    clean_glossary = normalize_glossary(glossary or ["UPI", "OTP"])

    src_fmt = detect_format(source_filename, source_content)
    src_units, _ = _extract_map(source_filename, source_content)
    _, tgt_map = _extract_map(target_filename, target_content)

    truncated = len(src_units) > max_strings
    slice_units = src_units[:max_strings]

    meaning_map: dict[str, dict[str, Any]] = {}
    if check_meaning:
        present = [{"id": u.key, "en": u.text, "t": tgt_map[u.key]} for u in slice_units if u.key in tgt_map]
        if present:
            meaning_map, _ = check_meaning_batch(present, lang)

    findings: list[dict[str, Any]] = []
    needing_fix: list[tuple[dict[str, Any], Unit]] = []

    for u in slice_units:
        t_text = tgt_map.get(u.key)
        if t_text is None:
            row = {
                "file": target_filename,
                "source_file": source_filename,
                "line": 1,
                "lang": lang,
                "key": u.key,
                "english": u.text,
                "translation": "",
                "status": "missing",
                "confidence": 0,
                "meaning": None,
                "checks": [
                    {"name": "missing_key", "ok": False, "severity": "block", "detail": f"Missing translation for key '{u.key}'"}
                ],
                "suggested_fix": None,
                "suggested_fix_verified": False,
            }
            findings.append(row)
            if suggest_fixes and len(needing_fix) < 10:
                needing_fix.append((row, u))
            continue

        m_src = mask(u.text, icu_branch=u.icu is not None)
        tgt_masked = t_text
        if m_src.prefix and tgt_masked.startswith(m_src.prefix):
            tgt_masked = tgt_masked[len(m_src.prefix) :]
        for ti, tok in enumerate(m_src.tokens):
            tgt_masked = tgt_masked.replace(tok, f"{{PH{ti}}}", 1)

        checks = run_checks(m_src.masked, tgt_masked, m_src.tokens, m_src.prefix, lang, clean_glossary, u.max_len, u.icu)
        m_res = meaning_map.get(u.key)
        if m_res is not None:
            checks.append(meaning_to_check(m_res))
        elif not check_meaning:
            checks.append(
                {
                    "name": "meaning",
                    "ok": False,
                    "severity": "warn",
                    "detail": "Meaning not checked (offline check mode)",
                }
            )

        is_blocked = has_blocking_failure(checks)
        is_warn = not is_blocked and any(not c["ok"] and c["severity"] == "warn" for c in checks)
        status = "blocked" if is_blocked else ("warn" if is_warn else "passed")
        conf = compute_confidence(checks, 1, "model", "flagged" if is_blocked else "ok", meaning=m_res)

        row = {
            "file": target_filename,
            "source_file": source_filename,
            "line": _find_key_line(target_content, u.key),
            "lang": lang,
            "key": u.key,
            "english": u.text,
            "translation": t_text,
            "status": status,
            "confidence": conf,
            "meaning": m_res,
            "checks": checks,
            "suggested_fix": None,
            "suggested_fix_verified": False,
        }
        findings.append(row)
        if is_blocked and suggest_fixes and len(needing_fix) < 10:
            needing_fix.append((row, u))

    # Generate and independently re-verify fixes for blocked / missing keys
    patched_map = dict(tgt_map)
    verified_fix_count = 0
    if needing_fix:
        try:
            fix_res = translate_batch(
                [u for _, u in needing_fix],
                lang,
                glossary=clean_glossary,
                use_tm=False,
                check_meaning=check_meaning,
            )
            by_key = {item["key"]: item for item in fix_res.get("results", [])}
            for row, u in needing_fix:
                repaired = by_key.get(u.key)
                if repaired and repaired.get("status") != "flagged" and repaired.get("translation"):
                    row["suggested_fix"] = repaired["translation"]
                    m_fix = repaired.get("meaning") or {}
                    is_verified = bool(m_fix.get("checked") and m_fix.get("verdict") == "same")
                    row["suggested_fix_verified"] = is_verified
                    if is_verified or not check_meaning:
                        patched_map[u.key] = repaired["translation"]
                        verified_fix_count += 1
        except Exception:
            pass

    fixed_target_content: str | None = None
    if verified_fix_count > 0:
        try:
            fixed_target_content = _rebuild_target_file(src_fmt, source_content, patched_map, lang)
        except Exception:
            fixed_target_content = None

    total_blocked = sum(1 for f in findings if f["status"] == "blocked")
    total_missing = sum(1 for f in findings if f["status"] == "missing")
    total_warn = sum(1 for f in findings if f["status"] == "warn")
    total_passed = sum(1 for f in findings if f["status"] == "passed")
    verdict = "blocked" if (total_blocked + total_missing) > 0 else ("warn" if total_warn > 0 else "passed")

    summary = {
        "strings_checked": len(findings),
        "blocked": total_blocked,
        "missing": total_missing,
        "warnings": total_warn,
        "passed": total_passed,
        "fixes_verified": verified_fix_count,
        "truncated": truncated,
        "total_source_strings": len(src_units),
    }

    return {
        "source_file": source_filename,
        "target_file": target_filename,
        "format": src_fmt,
        "lang": lang,
        "verdict": verdict,
        "summary": summary,
        "findings": findings,
        "sarif_json": build_sarif_report(findings),
        "markdown_report": build_markdown_audit_report(
            title=f"BhashaKit Locale Pair Audit ({lang})",
            subtitle=f"`{source_filename}` → `{target_filename}` ({src_fmt})",
            findings=findings,
            summary=summary,
            verdict=verdict,
        ),
        "fixed_target_content": fixed_target_content,
    }
