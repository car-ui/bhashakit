import re
from pathlib import PurePosixPath
from lxml import etree

from .detect import strip_bom
from .extract_android import decode_android_text

_INLINE_TAG_RE = re.compile(r"(<xliff:g\b[^>]*>.*?</xliff:g>|</?(?:b|i|u|a|font)\b[^<>]*?/?>)", re.DOTALL)


def _escape_android_text_part(text: str, is_start: bool) -> str:
    out = text.replace("\\", "\\\\")
    out = out.replace("\n", "\\n")
    out = out.replace("'", "\\'")
    out = out.replace('"', '\\"')
    out = out.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    if is_start:
        if out.startswith("@"):
            out = "\\" + out
        elif out.startswith("?"):
            out = "\\" + out
    return out


def format_android_value(value: str) -> str:
    parts = _INLINE_TAG_RE.split(value)
    out: list[str] = []
    for idx, part in enumerate(parts):
        if not part:
            continue
        if _INLINE_TAG_RE.fullmatch(part):
            out.append(part)
        else:
            out.append(_escape_android_text_part(part, is_start=(idx == 0)))
    return "".join(out)


def output_android_path(file_path: str, lang: str) -> str:
    norm = file_path.replace("\\", "/")
    p = PurePosixPath(norm)
    parts = list(p.parts)
    for i, seg in enumerate(parts):
        if seg == "values":
            parts[i] = f"values-{lang}"
            return "/".join(parts)
    if len(parts) >= 2:
        parts[-2] = f"values-{lang}"
        return "/".join(parts)
    return f"res/values-{lang}/strings.xml"


def build_android(original_content: str, translations: dict[str, str], omit_keys: set[str] | None = None) -> str:
    cleaned = strip_bom(original_content).encode("utf-8")
    parser = etree.XMLParser(recover=True, remove_comments=True, resolve_entities=False)
    root = etree.fromstring(cleaned, parser=parser)
    omitted = omit_keys or set()

    has_xliff = "xliff:" in original_content or any("xliff:" in v for v in translations.values())
    lines = ['<?xml version="1.0" encoding="utf-8"?>']
    if has_xliff:
        lines.append('<resources xmlns:xliff="urn:oasis:names:tc:xliff:document:1.2">')
    else:
        lines.append("<resources>")

    if root is not None:
        for child in root:
            if not isinstance(child.tag, str):
                continue
            if child.get("translatable") == "false":
                continue
            name = child.get("name")
            if not name:
                continue

            if child.tag == "string":
                if name in omitted:
                    continue
                raw = (child.text or "") + "".join(
                    etree.tostring(c, encoding=str, with_tail=True) for c in child
                )
                decoded = decode_android_text(raw)
                if not decoded.strip() or decoded.startswith(("@string/", "@android:")):
                    continue
                val = translations.get(name, decoded)
                lines.append(f'    <string name="{name}">{format_android_value(val)}</string>')

            elif child.tag == "plurals":
                lines.append(f'    <plurals name="{name}">')
                for item in child:
                    if item.tag != "item":
                        continue
                    qty = item.get("quantity")
                    if not qty:
                        continue
                    raw = (item.text or "") + "".join(
                        etree.tostring(c, encoding=str, with_tail=True) for c in item
                    )
                    decoded = decode_android_text(raw)
                    key = f"{name}#plural.{qty}"
                    val = translations.get(key, decoded)
                    lines.append(f'        <item quantity="{qty}">{format_android_value(val)}</item>')
                lines.append("    </plurals>")

            elif child.tag == "string-array":
                lines.append(f'    <string-array name="{name}">')
                idx = 0
                for item in child:
                    if item.tag != "item":
                        continue
                    raw = (item.text or "") + "".join(
                        etree.tostring(c, encoding=str, with_tail=True) for c in item
                    )
                    decoded = decode_android_text(raw)
                    key = f"{name}[{idx}]"
                    val = translations.get(key, decoded)
                    lines.append(f"        <item>{format_android_value(val)}</item>")
                    idx += 1
                lines.append("    </string-array>")

    lines.append("</resources>")
    return "\n".join(lines) + "\n"
