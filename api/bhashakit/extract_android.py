import html
import re
from lxml import etree

from .context import compute_max_len, context_from_key
from .detect import strip_bom
from .units import Unit

_ESCAPE_RE = re.compile(r"\\([\\'\"nt@?])")
_ESCAPE_MAP = {
    "\\": "\\",
    "'": "'",
    '"': '"',
    "n": "\n",
    "t": "\t",
    "@": "@",
    "?": "?",
}


def decode_android_text(raw: str) -> str:
    val = raw.strip()
    if len(val) >= 2 and val.startswith('"') and val.endswith('"'):
        val = val[1:-1]
    val = _ESCAPE_RE.sub(lambda m: _ESCAPE_MAP[m.group(1)], val)
    return val


def _serialize_inner(elem: etree._Element) -> str:
    parts: list[str] = []
    if elem.text:
        parts.append(html.unescape(elem.text))
    for child in elem:
        parts.append(etree.tostring(child, encoding=str, with_tail=True))
    return "".join(parts)


def extract_android(content: str, factor: float = 1.6) -> tuple[list[Unit], list[str]]:
    cleaned = strip_bom(content).encode("utf-8")
    parser = etree.XMLParser(recover=True, remove_comments=True, resolve_entities=False)
    root = etree.fromstring(cleaned, parser=parser)
    units: list[Unit] = []
    warnings: list[str] = []

    if root is None or root.tag != "resources":
        return units, ["Missing <resources> root element"]

    for child in root:
        if not isinstance(child.tag, str):
            continue
        if child.get("translatable") == "false":
            continue
        name = child.get("name")
        if not name:
            continue

        if child.tag == "string":
            raw = _serialize_inner(child)
            decoded = decode_android_text(raw)
            if not decoded.strip() or decoded.startswith(("@string/", "@android:")):
                continue
            ctx = context_from_key(name)
            units.append(
                Unit(
                    key=name,
                    path=["string", name],
                    text=decoded,
                    context=ctx,
                    max_len=compute_max_len(ctx, decoded, factor),
                )
            )
        elif child.tag == "plurals":
            for item in child:
                if item.tag != "item":
                    continue
                qty = item.get("quantity")
                if not qty:
                    continue
                raw = _serialize_inner(item)
                decoded = decode_android_text(raw)
                if not decoded.strip() or decoded.startswith(("@string/", "@android:")):
                    continue
                key = f"{name}#plural.{qty}"
                ctx = context_from_key(name)
                units.append(
                    Unit(
                        key=key,
                        path=["plurals", name, qty],
                        text=decoded,
                        context=ctx,
                        max_len=compute_max_len(ctx, decoded, factor),
                    )
                )
        elif child.tag == "string-array":
            idx = 0
            for item in child:
                if item.tag != "item":
                    continue
                raw = _serialize_inner(item)
                decoded = decode_android_text(raw)
                if decoded.strip() and not decoded.startswith(("@string/", "@android:")):
                    key = f"{name}[{idx}]"
                    ctx = context_from_key(name)
                    units.append(
                        Unit(
                            key=key,
                            path=["array", name, idx],
                            text=decoded,
                            context=ctx,
                            max_len=compute_max_len(ctx, decoded, factor),
                        )
                    )
                idx += 1

    return units, warnings
