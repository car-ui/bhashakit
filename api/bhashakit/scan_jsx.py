import re
from pathlib import Path
from typing import Any

_BLOCK_COMMENT_RE = re.compile(r"\{\s*/\*[\s\S]*?\*/\s*\}|/\*[\s\S]*?\*/")
_LINE_COMMENT_RE = re.compile(r"(^|[^\:])//[^\n]*")
_SCRIPT_STYLE_RE = re.compile(r"<(script|style)\b[^>]*>[\s\S]*?</\1>", re.IGNORECASE)

# Match JSX element open/close tag pair with body (non-nested leaf or inline-interpolation body)
_JSX_ELEMENT_RE = re.compile(
    r"<([A-Za-z][A-Za-z0-9._-]*)(?:\s+(?:[^<>\"']|\"[^\"]*\"|'[^']*')*)?>([^<>]+)</\1>",
    re.DOTALL,
)
_JSX_EXPR_RE = re.compile(r"\{\s*([A-Za-z_][A-Za-z0-9_.]*)\s*\}")
_JSX_ATTR_RE = re.compile(
    r"""\b(placeholder|title|aria-label|alt|label)\s*=\s*(?:"([^"{}\r\n]+)"|'([^'{}\r\n]+)')"""
)
_SLUG_RE = re.compile(r"[^a-z0-9]+")


def _strip_comments_preserve_lines(src: str) -> str:
    def _blank(match: re.Match[str]) -> str:
        return "\n" * match.group(0).count("\n")

    cleaned = _SCRIPT_STYLE_RE.sub(_blank, src)
    cleaned = _BLOCK_COMMENT_RE.sub(_blank, cleaned)
    cleaned = _LINE_COMMENT_RE.sub(lambda m: m.group(1), cleaned)
    return cleaned


def _normalize_jsx_body(raw_body: str) -> str | None:
    """Convert leaf JSX body (including simple {var} interpolations) into i18next text."""
    # Reject complex JS expressions like {items.map(...)} or {a ? b : c}
    expr_removed = _JSX_EXPR_RE.sub(lambda m: f"{{{{{m.group(1).split('.')[-1]}}}}}", raw_body)
    if "{" in expr_removed.replace("{{", "") or "}" in expr_removed.replace("}}", ""):
        # Check if any non-double-brace remains
        stripped_vars = re.sub(r"\{\{[A-Za-z_][A-Za-z0-9_]*\}\}", "", expr_removed)
        if "{" in stripped_vars or "}" in stripped_vars:
            return None
    clean = " ".join(expr_removed.split()).strip()
    return clean


def _is_candidate_ui_text(text: str) -> bool:
    clean = " ".join(text.split()).strip()
    if len(clean) < 2 or len(clean) > 160:
        return False
    without_vars = re.sub(r"\{\{[A-Za-z_][A-Za-z0-9_]*\}\}", "", clean)
    if not any(ch.isalpha() for ch in without_vars):
        return False
    if clean.startswith(("http://", "https://", "/", "./", "../")):
        return False
    return True


def _make_key(namespace: str, text: str, seen: set[str]) -> str:
    without_vars = re.sub(r"\{\{[A-Za-z_][A-Za-z0-9_]*\}\}", "", text)
    words = _SLUG_RE.sub("_", without_vars.lower()).strip("_").split("_")
    slug = "_".join(w for w in words[:4] if w) or "label"
    base = f"{namespace}.{slug}" if namespace else slug
    key = base
    idx = 2
    while key in seen:
        key = f"{base}_{idx}"
        idx += 1
    seen.add(key)
    return key


def scan_jsx_source(content: str, filename: str = "Component.tsx") -> dict[str, Any]:
    """Scan React/Next.js JSX/TSX code for hardcoded English UI strings (multi-line & {var}-aware)."""
    namespace = _SLUG_RE.sub("_", Path(filename).stem.lower()).strip("_") or "ui"
    cleaned = _strip_comments_preserve_lines(content)
    findings: list[dict[str, Any]] = []
    suggested: dict[str, str] = {}
    seen_keys: set[str] = set()
    seen_texts: set[str] = set()

    for match in _JSX_ELEMENT_RE.finditer(cleaned):
        raw_body = match.group(2)
        norm = _normalize_jsx_body(raw_body)
        if norm and _is_candidate_ui_text(norm) and norm not in seen_texts:
            line_no = cleaned.count("\n", 0, match.start(2)) + 1
            seen_texts.add(norm)
            key = _make_key(namespace, norm, seen_keys)
            findings.append({
                "line": line_no,
                "kind": "jsx_text",
                "tag": match.group(1),
                "text": norm,
                "suggested_key": key,
            })
            suggested[key] = norm

    for match in _JSX_ATTR_RE.finditer(cleaned):
        attr = match.group(1)
        raw = " ".join((match.group(2) or match.group(3) or "").split()).strip()
        if _is_candidate_ui_text(raw) and raw not in seen_texts:
            line_no = cleaned.count("\n", 0, match.start()) + 1
            seen_texts.add(raw)
            key = _make_key(namespace, raw, seen_keys)
            findings.append({
                "line": line_no,
                "kind": f"attr:{attr}",
                "text": raw,
                "suggested_key": key,
            })
            suggested[key] = raw

    findings.sort(key=lambda item: item["line"])
    return {
        "file": filename,
        "count": len(findings),
        "findings": findings,
        "suggested_en_json": suggested,
    }


def scan_jsx_path(target: Path) -> dict[str, Any]:
    """Scan a single JSX/TSX file or recursively scan a directory."""
    files = (
        [target]
        if target.is_file()
        else sorted(
            p
            for p in target.rglob("*")
            if p.is_file()
            and p.suffix in {".tsx", ".jsx"}
            and "node_modules" not in p.parts
            and ".next" not in p.parts
        )
    )
    all_findings: list[dict[str, Any]] = []
    merged_json: dict[str, str] = {}
    for f in files:
        res = scan_jsx_source(f.read_text(encoding="utf-8", errors="ignore"), filename=f.name)
        for item in res["findings"]:
            all_findings.append({"file": str(f), **item})
        for k, v in res["suggested_en_json"].items():
            merged_json.setdefault(k, v)
    return {
        "files_scanned": len(files),
        "count": len(all_findings),
        "findings": all_findings,
        "suggested_en_json": merged_json,
    }
