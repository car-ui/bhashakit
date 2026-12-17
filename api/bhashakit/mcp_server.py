"""Stdio Model Context Protocol (MCP) server exposing BhashaKit Indic i18n tools to AI coding agents."""

import json
import sys
from typing import Any

from .audit import audit_units
from .checks import has_blocking_failure, run_checks
from .context import context_from_key
from .detect import detect_format
from .extract_android import extract_android
from .extract_arb import extract_arb
from .extract_json import extract_json
from .extract_xliff import extract_xliff
from .glossary import normalize_glossary
from .mask import mask
from .meaning import check_meaning_batch, meaning_to_check
from .pipeline import translate_batch, translate_batch_consensus
from .pr_audit import audit_locale_pair
from .scan_jsx import scan_jsx_source
from .tm import get_tm_stats
from .units import Unit

SERVER_INFO = {"name": "bhashakit-mcp", "version": "0.1.0"}
PROTOCOL_VERSION = "2024-11-05"

TOOLS: list[dict[str, Any]] = [
    {
        "name": "bhashakit_audit",
        "description": "Pre-flight i18n readiness audit for JSON, Android strings.xml, or XLIFF 1.2 locale files.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "filename": {"type": "string", "description": "Locale filename (e.g. en.json, strings.xml)"},
                "content": {"type": "string", "description": "Raw file content"},
            },
            "required": ["filename", "content"],
        },
    },
    {
        "name": "bhashakit_translate",
        "description": "Translate English UI strings into Indic languages (hi, bn, mr, te, ta, kn) with placeholder protection and optional 5-model chrF MBR consensus.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "lang": {"type": "string", "enum": ["hi", "bn", "mr", "te", "ta", "kn"]},
                "strings": {
                    "type": "object",
                    "additionalProperties": {"type": "string"},
                    "description": "Map of key -> English UI string (up to 25 strings)",
                },
                "glossary": {"type": "array", "items": {"type": "string"}},
                "consensus": {"type": "boolean", "description": "Use 5-model chrF MBR consensus"},
            },
            "required": ["lang", "strings"],
        },
    },
    {
        "name": "bhashakit_check",
        "description": "Verify translated Indic UI strings against English sources for placeholder safety, target script, glossary, and length.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "lang": {"type": "string", "enum": ["hi", "bn", "mr", "te", "ta", "kn"]},
                "pairs": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "key": {"type": "string"},
                            "en": {"type": "string"},
                            "translation": {"type": "string"},
                        },
                        "required": ["key", "en", "translation"],
                    },
                },
                "glossary": {"type": "array", "items": {"type": "string"}},
            },
            "required": ["lang", "pairs"],
        },
    },
    {
        "name": "bhashakit_scan_jsx",
        "description": "Scan React/Next.js JSX or TSX code for hardcoded English UI strings and generate suggested en.json keys.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "filename": {"type": "string", "default": "Component.tsx"},
                "content": {"type": "string", "description": "JSX/TSX source code"},
            },
            "required": ["content"],
        },
    },
    {
        "name": "bhashakit_tm_stats",
        "description": "Return BhashaKit Translation Memory cache entry counts by language.",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "bhashakit_audit_pair",
        "description": "Audit an English source locale file against a translated Indic file; returns plain-English 'Reads as' explanations, SARIF 2.1.0, Markdown report, and a verified patched target file.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "source_filename": {"type": "string", "description": "e.g. en.json or res/values/strings.xml"},
                "source_content": {"type": "string"},
                "target_filename": {"type": "string", "description": "e.g. hi.json or res/values-hi/strings.xml"},
                "target_content": {"type": "string"},
                "lang": {"type": "string", "enum": ["hi", "bn", "mr", "te", "ta", "kn"]},
                "glossary": {"type": "array", "items": {"type": "string"}},
            },
            "required": ["source_filename", "source_content", "target_filename", "target_content", "lang"],
        },
    },
]


def _call_tool(name: str, args: dict[str, Any]) -> dict[str, Any]:
    if name == "bhashakit_audit":
        fmt = detect_format(args["filename"], args["content"])
        if fmt == "json":
            units, warnings = extract_json(args["content"])
        elif fmt == "arb":
            units, warnings = extract_arb(args["content"])
        elif fmt == "android":
            units, warnings = extract_android(args["content"])
        else:
            units, warnings = extract_xliff(args["content"])
        return {"format": fmt, "count": len(units), "warnings": warnings, "audit": audit_units(units)}

    if name == "bhashakit_translate":
        pairs = list(args["strings"].items())[:25]
        units = [Unit(key=k, path=[k], text=v, context=context_from_key(k)) for k, v in pairs]
        runner = translate_batch_consensus if args.get("consensus") else translate_batch
        return runner(units, args["lang"], glossary=args.get("glossary") or [], use_tm=True)

    if name == "bhashakit_check":
        glossary = normalize_glossary(args.get("glossary") or [])
        pairs = args["pairs"]
        meaning_map, _ = check_meaning_batch(
            [{"id": p["key"], "en": p["en"], "t": p["translation"]} for p in pairs],
            args["lang"],
        )
        results = []
        failures = 0
        for p in pairs:
            m = mask(p["en"])
            tgt_m = p["translation"]
            for i, tok in enumerate(m.tokens):
                tgt_m = tgt_m.replace(tok, f"{{PH{i}}}", 1)
            checks = run_checks(m.masked, tgt_m, m.tokens, m.prefix, args["lang"], glossary)
            m_res = meaning_map.get(p["key"])
            if m_res is not None:
                checks.append(meaning_to_check(m_res))
            blocked = has_blocking_failure(checks)
            if blocked:
                failures += 1
            results.append({"key": p["key"], "ok": not blocked, "checks": checks, "meaning": m_res})
        return {"checked": len(results), "failures": failures, "results": results}

    if name == "bhashakit_scan_jsx":
        return scan_jsx_source(args["content"], filename=args.get("filename", "Component.tsx"))

    if name == "bhashakit_tm_stats":
        return get_tm_stats()

    if name == "bhashakit_audit_pair":
        return audit_locale_pair(
            source_filename=args["source_filename"],
            source_content=args["source_content"],
            target_filename=args["target_filename"],
            target_content=args["target_content"],
            lang=args["lang"],
            glossary=args.get("glossary"),
            suggest_fixes=True,
            check_meaning=True,
        )

    raise ValueError(f"Unknown tool: {name}")


def handle_rpc_message(msg: dict[str, Any]) -> dict[str, Any] | None:
    req_id = msg.get("id")
    method = msg.get("method", "")
    params = msg.get("params") or {}

    if method == "notifications/initialized":
        return None
    if method == "initialize":
        return {
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {
                "protocolVersion": PROTOCOL_VERSION,
                "capabilities": {"tools": {}},
                "serverInfo": SERVER_INFO,
            },
        }
    if method == "tools/list":
        return {"jsonrpc": "2.0", "id": req_id, "result": {"tools": TOOLS}}
    if method == "tools/call":
        try:
            payload = _call_tool(str(params.get("name", "")), dict(params.get("arguments") or {}))
            return {
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "content": [{"type": "text", "text": json.dumps(payload, ensure_ascii=False)}],
                    "isError": False,
                },
            }
        except Exception as exc:
            return {
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "content": [{"type": "text", "text": str(exc)}],
                    "isError": True,
                },
            }
    return {
        "jsonrpc": "2.0",
        "id": req_id,
        "error": {"code": -32601, "message": f"Method not found: {method}"},
    }


def serve_stdio() -> None:
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            msg = json.loads(line)
        except json.JSONDecodeError:
            continue
        resp = handle_rpc_message(msg)
        if resp is not None:
            sys.stdout.write(json.dumps(resp, ensure_ascii=False) + "\n")
            sys.stdout.flush()


if __name__ == "__main__":
    serve_stdio()
