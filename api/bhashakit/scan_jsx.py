import re
from pathlib import Path
from typing import Any

_JSX_TEXT_RE = re.compile(r">([^<>{}\r\n]+)<")
_JSX_ATTR_RE = re.compile(
    r'\b(placeholder|title|aria-label|alt|label)\s*=\s*"([^"{}\r\n]+)"'
)
_SLUG_RE = re.compile(r"[^a-z0-9]+")


def _is_candidate_ui_text(text: str) -> bool:
    clean = " ".join(text.split()).strip()
    if len(clean) < 2 or len(clean) > 160:
        return False
    if not any(ch.isalpha() for ch in clean):
        return False
    if clean.startswith(("http://", "https://", "/", "./", "../")):
        return False
    return True


def _make_key(namespace: str, text: str, seen: set[str]) -> str:
    words = _SLUG_RE.sub("_", text.lower()).strip("_").split("_")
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
    """Scan React/Next.js JSX/TSX code for hardcoded English UI strings."""
    namespace = _SLUG_RE.sub("_", Path(filename).stem.lower()).strip("_") or "ui"
    findings: list[dict[str, Any]] = []
    suggested: dict[str, str] = {}
    seen_keys: set[str] = set()
    seen_texts: set[str] = set()

    for line_no, line in enumerate(content.splitlines(), start=1):
        stripped = line.strip()
        if stripped.startswith(("//", "/*", "*", "import ", "export type ", "export interface ")):
            continue
        for match in _JSX_TEXT_RE.finditer(line):
            raw = " ".join(match.group(1).split()).strip()
            if _is_candidate_ui_text(raw) and raw not in seen_texts:
                seen_texts.add(raw)
                key = _make_key(namespace, raw, seen_keys)
                findings.append({"line": line_no, "kind": "jsx_text", "text": raw, "suggested_key": key})
                suggested[key] = raw
        for match in _JSX_ATTR_RE.finditer(line):
            attr, raw = match.group(1), " ".join(match.group(2).split()).strip()
            if _is_candidate_ui_text(raw) and raw not in seen_texts:
                seen_texts.add(raw)
                key = _make_key(namespace, raw, seen_keys)
                findings.append({"line": line_no, "kind": f"attr:{attr}", "text": raw, "suggested_key": key})
                suggested[key] = raw

    return {
        "file": filename,
        "count": len(findings),
        "findings": findings,
        "suggested_en_json": suggested,
    }


def scan_jsx_path(target: Path) -> dict[str, Any]:
    """Scan a single JSX/TSX file or recursively scan a directory."""
    files = [target] if target.is_file() else sorted(
        p for p in target.rglob("*")
        if p.is_file() and p.suffix in {".tsx", ".jsx"} and "node_modules" not in p.parts and ".next" not in p.parts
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
