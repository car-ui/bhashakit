import hmac
import os
import re
import threading
import time
import uuid
from contextlib import asynccontextmanager
from dataclasses import asdict
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from bhashakit.audit import audit_units
from bhashakit.build_android import build_android, output_android_path
from bhashakit.build_arb import build_arb, output_arb_path
from bhashakit.build_json import build_json, output_json_path
from bhashakit.build_xliff import build_xliff, output_xliff_path
from bhashakit.checks import compute_confidence, has_blocking_failure, has_too_long, run_checks
from bhashakit.detect import UnsupportedFormat, detect_format
from bhashakit.extract_android import extract_android
from bhashakit.extract_arb import extract_arb
from bhashakit.extract_json import extract_json
from bhashakit.extract_xliff import extract_xliff
from bhashakit.github_pr import GitHubUnavailable, open_sample_pr
from bhashakit.github_repo import RepoError, fetch_repo_file, scan_repo
from bhashakit.glossary import normalize_glossary
from bhashakit.languages import LANGUAGES, get_language
from bhashakit.llm import LLMUnavailable, get_adaption_telemetry, is_fake_mode
from bhashakit.mask import mask
from bhashakit.meaning import check_meaning_batch, check_meaning_single, meaning_to_check
from bhashakit.pipeline import translate_batch, translate_batch_consensus
from bhashakit.pr_audit import audit_github_pr, audit_locale_pair
from bhashakit.scan_jsx import scan_jsx_source
from bhashakit.tm import get_tm_stats, init_tm, save_tm
from bhashakit.units import Unit

from .ratelimit import rate_limiter
from .schemas import (
    BuildRequest,
    BuildResponse,
    CheckPRRequest,
    CheckPairRequest,
    CheckRequest,
    CheckResponse,
    ExtractRequest,
    ExtractResponse,
    PRRequest,
    PRResponse,
    RepoExtractRequest,
    RepoExtractResponse,
    RepoScanRequest,
    RepoScanResponse,
    ScanCodeRequest,
    TMFeedbackRequest,
    TranslateRequest,
    TranslateResponse,
)

load_dotenv()


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_tm()
    yield


app = FastAPI(title="BhashaKit API", version="0.1.0", lifespan=lifespan)

allowed_origins = [
    o.strip()
    for o in os.getenv("ALLOWED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",")
    if o.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_origin_regex=r"https://bhashakit[a-z0-9-]*\.vercel\.app",
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)

_START_TIME = time.monotonic()
_METRICS_LOCK = threading.Lock()
_METRICS: dict[str, int] = {"total_requests": 0, "translate_requests": 0, "consensus_requests": 0}


@app.middleware("http")
async def observability_middleware(request: Request, call_next):
    req_id = request.headers.get("X-Request-Id") or uuid.uuid4().hex[:12]
    t0 = time.perf_counter()
    response = await call_next(request)
    elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)
    with _METRICS_LOCK:
        _METRICS["total_requests"] += 1
    response.headers["X-Request-Id"] = req_id
    response.headers["X-Response-Time-Ms"] = str(elapsed_ms)
    return response

SAMPLE_PATH = Path(__file__).resolve().parent.parent / "bhashakit" / "data" / "sample" / "en.json"


class APIError(Exception):
    def __init__(self, status_code: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message


@app.exception_handler(APIError)
async def api_error_handler(_: Request, exc: APIError) -> JSONResponse:
    return JSONResponse(status_code=exc.status_code, content={"error": exc.code, "message": exc.message})


def _db_kind() -> str:
    url = os.getenv("DATABASE_URL", "")
    if url.startswith(("postgres://", "postgresql://", "postgresql+")):
        return "postgres"
    return "sqlite"


def _fewshot_counts() -> dict[str, int]:
    data_dir = Path(__file__).resolve().parent.parent / "bhashakit" / "data" / "fewshot"
    counts: dict[str, int] = {}
    for code in LANGUAGES:
        p = data_dir / f"{code}.jsonl"
        if p.exists():
            with p.open("r", encoding="utf-8") as f:
                counts[code] = sum(1 for line in f if line.strip())
        else:
            counts[code] = 0
    return counts


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        # Use the rightmost proxy-appended IP rather than the client-spoofable leftmost value.
        return forwarded.split(",")[-1].strip()
    return request.client.host if request.client else "unknown"


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "ok": True,
        "fake": is_fake_mode(),
        "model_primary": os.getenv("MODEL_PRIMARY", "deepseek-v4.1-flash-1017"),
        "db": _db_kind(),
        "fewshot": _fewshot_counts(),
    }


@app.get("/api/languages")
def list_languages() -> list[dict[str, Any]]:
    return [asdict(lang) for lang in LANGUAGES.values()]


@app.get("/api/tm/stats")
def tm_stats_endpoint() -> dict[str, Any]:
    return get_tm_stats()


@app.get("/api/metrics")
def metrics_endpoint() -> dict[str, Any]:
    with _METRICS_LOCK:
        counts = dict(_METRICS)
    return {
        "uptime_seconds": round(time.monotonic() - _START_TIME, 1),
        "requests": counts,
        "budget": rate_limiter.snapshot(),
        "tm": get_tm_stats(),
        "adaption": get_adaption_telemetry(),
        "fake_mode": is_fake_mode(),
    }


@app.post("/api/tm/feedback")
def tm_feedback_endpoint(req: TMFeedbackRequest, request: Request) -> dict[str, Any]:
    expected_token = os.getenv("TM_FEEDBACK_TOKEN", "").strip()
    auth_header = request.headers.get("authorization", "").strip()
    provided = request.headers.get("x-bhashakit-admin-key", "").strip()
    if not provided and auth_header.lower().startswith("bearer "):
        provided = auth_header[7:].strip()
    if not expected_token or not provided or not hmac.compare_digest(provided, expected_token):
        raise APIError(
            401,
            "unauthorized",
            "Anonymous writes to shared translation memory are disabled.",
        )

    try:
        get_language(req.lang)
    except ValueError as exc:
        raise APIError(422, "unsupported_language", str(exc)) from exc

    m = mask(req.source_text, icu_branch=req.icu)
    tgt_masked = req.translation
    if m.prefix and tgt_masked.startswith(m.prefix):
        tgt_masked = tgt_masked[len(m.prefix) :]
    for idx, tok in enumerate(m.tokens):
        tgt_masked = tgt_masked.replace(tok, f"{{PH{idx}}}", 1)

    clean_glossary = normalize_glossary(req.glossary)
    checks = run_checks(m.masked, tgt_masked, m.tokens, m.prefix, req.lang, clean_glossary)
    meaning = check_meaning_single(req.source_text, req.translation, req.lang)
    checks.append(meaning_to_check(meaning))
    if has_blocking_failure(checks):
        failed = "; ".join(c["detail"] for c in checks if not c["ok"] and c["severity"] == "block")
        raise APIError(422, "invalid_feedback", f"Edit failed verification checks: {failed}")

    meaning_passed = bool(meaning.get("checked") and meaning.get("verdict") == "same")
    if not meaning_passed:
        raise APIError(422, "meaning_not_verified", "Cannot save to shared TM without passing semantic meaning verification.")
    save_tm(req.lang, req.context, m.masked, tgt_masked, "human-verified", meaning_checked=True)
    return {"saved": True, "tm_stats": get_tm_stats()}


@app.post("/api/scan-code")
def scan_code_endpoint(req: ScanCodeRequest) -> dict[str, Any]:
    return scan_jsx_source(req.content, filename=req.filename)


_ICU_HEADER_RE = re.compile(r"\{[A-Za-z0-9_]+,\s*(?:plural|select|selectordinal),")


@app.post("/api/check", response_model=CheckResponse)
def check_endpoint(req: CheckRequest, request: Request) -> CheckResponse:
    ip = _client_ip(request)
    if not rate_limiter.check_ip(ip, per_min=60, per_hour=360, bucket="check"):
        raise APIError(429, "rate_limited", "Too many check requests; slow down and retry.")
    if req.check_meaning and not rate_limiter.check_daily_strings(1):
        raise APIError(503, "busy", "Daily verification budget reached; deterministic checks remain available.")

    try:
        get_language(req.lang)
    except ValueError as exc:
        raise APIError(422, "unsupported_language", str(exc)) from exc

    m = mask(req.source_text)
    tgt_masked = req.translation
    if m.prefix and tgt_masked.startswith(m.prefix):
        tgt_masked = tgt_masked[len(m.prefix) :]
    for idx, tok in enumerate(m.tokens):
        tgt_masked = tgt_masked.replace(tok, f"{{PH{idx}}}", 1)

    clean_glossary = normalize_glossary(req.glossary)
    checks = run_checks(
        m.masked,
        tgt_masked,
        m.tokens,
        m.prefix,
        req.lang,
        clean_glossary,
        max_len=req.max_len,
    )

    if _ICU_HEADER_RE.search(req.source_text):
        depth = 0
        balanced = True
        for ch in req.translation:
            if ch == "{":
                depth += 1
            elif ch == "}":
                depth -= 1
                if depth < 0:
                    balanced = False
        if depth != 0:
            balanced = False
        keyword_ok = bool(_ICU_HEADER_RE.search(req.translation))
        icu_ok = balanced and keyword_ok
        detail = ""
        if not keyword_ok:
            detail = "ICU keyword (plural/select) was translated or corrupted"
        elif not balanced:
            detail = "unbalanced ICU braces in translation"
        checks.append({
            "name": "icu_syntax",
            "ok": icu_ok,
            "severity": "block",
            "detail": detail,
        })

    if req.check_meaning:
        stack_model = (
            os.getenv("ADAPTION_MEANING_STACK", "stack/bhashakit-meaning-guard").strip()
            if req.use_adaptive_stack
            else None
        )
        meaning = check_meaning_single(req.source_text, req.translation, req.lang, model_override=stack_model)
        if stack_model and not meaning.get("checked") and meaning.get("verdict") == "unchecked":
            meaning = check_meaning_single(req.source_text, req.translation, req.lang)
    else:
        meaning = {
            "reads_as": "",
            "verdict": "unchecked",
            "reason": "Meaning not checked",
            "checked": False,
            "model": "",
        }
    checks.append(meaning_to_check(meaning))

    blocked = has_blocking_failure(checks)
    warned = not blocked and any(not c["ok"] and c["severity"] == "warn" for c in checks)
    status = "flagged" if blocked else ("warn" if warned else "ok")
    conf = compute_confidence(checks, attempts=1, source="model", status="flagged" if blocked else "ok", meaning=meaning)
    return CheckResponse(
        ok=not blocked,
        status=status,
        confidence=conf,
        masked_source=m.masked,
        tokens=m.tokens,
        checks=checks,  # type: ignore[arg-type]
        meaning=meaning,  # type: ignore[arg-type]
    )


@app.post("/api/check-pr")
def check_pr_endpoint(req: CheckPRRequest, request: Request) -> dict[str, Any]:
    ip = _client_ip(request)
    if not rate_limiter.check_ip(ip, per_min=20, per_hour=120, bucket="check_pr"):
        raise APIError(429, "rate_limited", "Too many PR audit requests; slow down and retry.")
    try:
        return audit_github_pr(req.pr_url, glossary=req.glossary, suggest_fixes=req.suggest_fixes)
    except RepoError as exc:
        raise APIError(exc.status_code, exc.code, exc.message) from exc


@app.post("/api/check-pair")
def check_pair_endpoint(req: CheckPairRequest, request: Request) -> dict[str, Any]:
    ip = _client_ip(request)
    if not rate_limiter.check_ip(ip, per_min=30, per_hour=180, bucket="check_pair"):
        raise APIError(429, "rate_limited", "Too many locale pair audit requests; slow down and retry.")
    try:
        return audit_locale_pair(
            source_filename=req.source_filename,
            source_content=req.source_content,
            target_filename=req.target_filename,
            target_content=req.target_content,
            lang=req.lang,
            glossary=req.glossary,
            suggest_fixes=req.suggest_fixes,
            check_meaning=req.check_meaning,
        )
    except ValueError as exc:
        raise APIError(422, "unsupported_language", str(exc)) from exc
    except UnsupportedFormat as exc:
        raise APIError(400, "unsupported_format", str(exc)) from exc


@app.get("/api/sample")
def get_sample() -> dict[str, str]:
    if not SAMPLE_PATH.exists():
        raise APIError(404, "sample_missing", "Sample en.json not found")
    return {"filename": "en.json", "content": SAMPLE_PATH.read_text(encoding="utf-8")}


@app.post("/api/extract", response_model=ExtractResponse)
def extract_endpoint(req: ExtractRequest) -> ExtractResponse:
    try:
        fmt = detect_format(req.filename, req.content)
    except UnsupportedFormat as exc:
        raise APIError(400, "unsupported_format", str(exc)) from exc

    if fmt == "json":
        units, warnings = extract_json(req.content)
    elif fmt == "arb":
        units, warnings = extract_arb(req.content)
    elif fmt == "android":
        units, warnings = extract_android(req.content)
    else:
        units, warnings = extract_xliff(req.content)

    return ExtractResponse(
        format=fmt,  # type: ignore[arg-type]
        file_path=req.filename,
        units=[asdict(u) for u in units],  # type: ignore[arg-type]
        warnings=warnings,
        count=len(units),
        audit=audit_units(units),  # type: ignore[arg-type]
    )


@app.post("/api/repo/scan", response_model=RepoScanResponse)
def repo_scan_endpoint(req: RepoScanRequest) -> RepoScanResponse:
    try:
        res = scan_repo(req.repo_url)
    except RepoError as exc:
        raise APIError(exc.status_code, exc.code, exc.message) from exc
    return RepoScanResponse(**res)


@app.post("/api/repo/extract", response_model=RepoExtractResponse)
def repo_extract_endpoint(req: RepoExtractRequest) -> RepoExtractResponse:
    try:
        repo_slug, content = fetch_repo_file(req.repo_url, req.path)
        fmt = detect_format(req.path, content)
    except RepoError as exc:
        raise APIError(exc.status_code, exc.code, exc.message) from exc
    except UnsupportedFormat as exc:
        raise APIError(400, "unsupported_format", str(exc)) from exc

    if fmt == "json":
        units, warnings = extract_json(content)
    elif fmt == "arb":
        units, warnings = extract_arb(content)
    elif fmt == "android":
        units, warnings = extract_android(content)
    else:
        units, warnings = extract_xliff(content)

    max_units = int(os.getenv("MAX_UNITS_REAL", "500"))
    if len(units) > max_units:
        total_units = len(units)
        units = units[:max_units]
        warnings = [
            *warnings,
            f"Translating {max_units} of {total_units} strings (single-run cap is {max_units}).",
        ]

    return RepoExtractResponse(
        repo=repo_slug,
        format=fmt,  # type: ignore[arg-type]
        file_path=req.path,
        units=[asdict(u) for u in units],  # type: ignore[arg-type]
        warnings=warnings,
        count=len(units),
        audit=audit_units(units),  # type: ignore[arg-type]
    )


@app.post("/api/translate", response_model=TranslateResponse)
def translate_endpoint(req: TranslateRequest, request: Request) -> TranslateResponse:
    ip = _client_ip(request)
    if not rate_limiter.check_ip(ip, per_min=60, per_hour=600, bucket="translate"):
        raise APIError(429, "rate_limited", "Too many translation requests; slow down and retry.")
    if not rate_limiter.check_daily_strings(len(req.units)):
        raise APIError(503, "busy", "Daily translation budget reached; sample demo remains available from cache.")

    try:
        get_language(req.lang)
    except ValueError as exc:
        raise APIError(422, "unsupported_language", str(exc)) from exc

    units = [
        Unit(
            key=u.key,
            path=u.path,
            text=u.text,
            context=u.context,
            max_len=u.max_len,
            icu=u.icu,
        )
        for u in req.units
    ]

    try:
        with _METRICS_LOCK:
            _METRICS["translate_requests"] += 1
            if req.consensus:
                _METRICS["consensus_requests"] += 1
        runner = translate_batch_consensus if req.consensus else translate_batch
        res = runner(units, req.lang, glossary=req.glossary, use_tm=True)
    except LLMUnavailable as exc:
        raise APIError(503, "llm_unavailable", "AI translation service is busy; please try again.") from exc
    except ValueError as exc:
        raise APIError(422, "invalid_request", str(exc)) from exc

    return TranslateResponse(**res)


def _build_report_md(
    translations: dict[str, dict[str, str]],
    stats: dict[str, Any] | None,
    models_used: list[str],
) -> str:
    lines = [
        "# BhashaKit Localization Report",
        "",
        "| Language | Strings | OK | Fixed | Flagged | Cached | Too-long Warnings | Avg Confidence |",
        "|---|---:|---:|---:|---:|---:|---:|---:|",
    ]
    flagged_notes: list[str] = []
    for lang_code, tmap in translations.items():
        lang_name = get_language(lang_code).name if lang_code in LANGUAGES else lang_code
        st = (stats or {}).get(lang_code, {})
        total = st.get("total", len(tmap))
        ok = st.get("ok", len(tmap))
        fixed = st.get("fixed", 0)
        flagged = st.get("flagged", 0)
        cached = st.get("cached", 0)
        too_long = st.get("too_long", 0)
        avg_conf = st.get("avg_confidence", "—")
        conf_str = f"{avg_conf}%" if isinstance(avg_conf, (int, float)) else str(avg_conf)
        lines.append(f"| {lang_name} (`{lang_code}`) | {total} | {ok} | {fixed} | {flagged} | {cached} | {too_long} | {conf_str} |")
        for item in st.get("flagged_items", []):
            flagged_notes.append(f"- `{lang_code}` `{item.get('key', '')}`: {item.get('reason', 'check failed')}")

    lines.append("")
    if flagged_notes:
        lines.append("## Flagged Keys (omitted from built files)")
        lines.extend(flagged_notes)
        lines.append("")
    if models_used:
        lines.append(f"**Models used:** {', '.join(models_used)}")
        lines.append("")
    lines.append("Generated by BhashaKit: cross-family semantic meaning, Indic digits/time units, placeholders, and scripts checked automatically.")
    return "\n".join(lines) + "\n"


@app.post("/api/build", response_model=BuildResponse)
def build_endpoint(req: BuildRequest) -> BuildResponse:
    max_langs = int(os.getenv("MAX_LANGS_REAL", "3"))
    if len(req.translations) > max_langs:
        raise APIError(422, "too_many_languages", f"At most {max_langs} languages allowed per build.")

    built_files: list[dict[str, str]] = []
    for lang_code, tmap in req.translations.items():
        try:
            get_language(lang_code)
        except ValueError as exc:
            raise APIError(422, "unsupported_language", str(exc)) from exc

        omit: set[str] = set((req.flagged_keys or {}).get(lang_code, []))
        st = (req.stats or {}).get(lang_code, {})
        for item in st.get("flagged_items", []):
            if item.get("key"):
                omit.add(str(item["key"]))
        for k, v in tmap.items():
            if not str(v).strip():
                omit.add(k)
        clean_tmap = {k: v for k, v in tmap.items() if k not in omit}

        if req.format == "json":
            out_path = output_json_path(req.file_path, lang_code)
            content = build_json(req.original_content, clean_tmap, omit_keys=omit)
        elif req.format == "arb":
            out_path = output_arb_path(req.file_path, lang_code)
            content = build_arb(req.original_content, clean_tmap, lang=lang_code, omit_keys=omit)
        elif req.format == "android":
            out_path = output_android_path(req.file_path, lang_code)
            content = build_android(req.original_content, clean_tmap, omit_keys=omit)
        else:
            out_path = output_xliff_path(req.file_path, lang_code)
            content = build_xliff(req.original_content, clean_tmap, lang=lang_code, omit_keys=omit)
        built_files.append({"path": out_path, "content": content})

    models_used = []
    if req.stats:
        seen_models: set[str] = set()
        for st in req.stats.values():
            if isinstance(st, dict) and st.get("model"):
                m = str(st["model"])
                if m not in seen_models:
                    seen_models.add(m)
                    models_used.append(m)

    report_md = _build_report_md(req.translations, req.stats, models_used)
    return BuildResponse(files=built_files, report_md=report_md)  # type: ignore[arg-type]


@app.post("/api/pr", response_model=PRResponse)
def pr_endpoint(req: PRRequest) -> PRResponse:
    if not rate_limiter.check_global("pr", per_hour=10):
        raise APIError(429, "rate_limited", "PR rate limit reached; try again later.")
    max_langs = int(os.getenv("MAX_LANGS_REAL", "3"))
    if len(req.translations) > max_langs:
        raise APIError(422, "too_many_languages", f"At most {max_langs} languages allowed per PR.")
    if not SAMPLE_PATH.exists():
        raise APIError(404, "sample_missing", "Sample en.json not found")

    sample_content = SAMPLE_PATH.read_text(encoding="utf-8")
    sample_units, _ = extract_json(sample_content)
    sample_map = {u.key: u for u in sample_units}
    sample_glossary = normalize_glossary(["UPI", "OTP", "Cartly"])

    langs: list[str] = []
    files: list[dict[str, str]] = []
    verified_translations: dict[str, dict[str, str]] = {}
    server_stats: dict[str, dict[str, Any]] = {}

    for lang_code, tmap in req.translations.items():
        try:
            get_language(lang_code)
        except ValueError as exc:
            raise APIError(422, "unsupported_language", str(exc)) from exc

        unknown_keys = [k for k in tmap if k not in sample_map]
        if unknown_keys:
            raise APIError(
                422,
                "unknown_sample_key",
                f"Only known sample app keys are allowed in demo PRs (rejected: {', '.join(unknown_keys[:5])}).",
            )

        non_empty_items = [
            {"id": k, "en": sample_map[k].text, "t": str(v)}
            for k, v in tmap.items()
            if str(v).strip()
        ]
        meaning_map: dict[str, dict[str, Any]] = {}
        if non_empty_items:
            meaning_map, _ = check_meaning_batch(non_empty_items, lang_code)

        clean_tmap: dict[str, str] = {}
        omit: set[str] = set()
        flagged_items: list[dict[str, str]] = []
        too_long_count = 0
        confidences: list[int] = []

        for k, raw_val in tmap.items():
            val = str(raw_val)
            if not val.strip():
                omit.add(k)
                continue
            unit = sample_map[k]
            m = mask(unit.text, icu_branch=unit.icu is not None)
            tgt_masked = val
            if m.prefix and tgt_masked.startswith(m.prefix):
                tgt_masked = tgt_masked[len(m.prefix) :]
            for ti, tok in enumerate(m.tokens):
                tgt_masked = tgt_masked.replace(tok, f"{{PH{ti}}}", 1)
            checks = run_checks(m.masked, tgt_masked, m.tokens, m.prefix, lang_code, sample_glossary, unit.max_len, unit.icu)
            m_res = meaning_map.get(k)
            if m_res is not None:
                checks.append(meaning_to_check(m_res))
            if has_blocking_failure(checks):
                omit.add(k)
                reason = "; ".join(c["detail"] for c in checks if not c["ok"] and c["severity"] == "block")
                flagged_items.append({"key": k, "reason": reason or "check failed"})
            else:
                clean_tmap[k] = val
                if has_too_long(checks):
                    too_long_count += 1
                confidences.append(compute_confidence(checks, attempts=1, source="model", status="ok", meaning=m_res))

        if not clean_tmap:
            raise APIError(
                422,
                "no_verified_translations",
                f"No verified translations passed server-side checks for '{lang_code}'.",
            )

        langs.append(lang_code)
        verified_translations[lang_code] = clean_tmap
        server_stats[lang_code] = {
            "total": len(tmap),
            "ok": len(clean_tmap),
            "fixed": 0,
            "flagged": len(flagged_items),
            "cached": 0,
            "too_long": too_long_count,
            "avg_confidence": round(sum(confidences) / len(confidences)) if confidences else 0,
            "flagged_items": flagged_items,
        }
        files.append({
            "path": f"locales/{lang_code}.json",
            "content": build_json(sample_content, clean_tmap, omit_keys=omit),
        })

    if not files:
        raise APIError(422, "empty_translations", "Select at least one language before opening a PR.")

    # Always generate report_md server-side from verified results (never trust client report_md)
    server_report_md = _build_report_md(
        verified_translations,
        server_stats,
        models_used=["server-verified (technical + cross-family meaning check)"],
    )

    try:
        res = open_sample_pr(files, langs, server_report_md)
    except GitHubUnavailable as exc:
        raise APIError(503, "github_unavailable", str(exc)) from exc

    return PRResponse(**res)
