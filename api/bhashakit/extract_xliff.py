import html
from lxml import etree

from .context import compute_max_len, context_from_key
from .detect import strip_bom
from .units import Unit


def _serialize_inner(elem: etree._Element) -> str:
    parts: list[str] = []
    if elem.text:
        parts.append(html.unescape(elem.text))
    for child in elem:
        parts.append(etree.tostring(child, encoding=str, with_tail=True))
    return "".join(parts)


def extract_xliff(content: str, factor: float = 1.6) -> tuple[list[Unit], list[str]]:
    cleaned = strip_bom(content).encode("utf-8")
    parser = etree.XMLParser(recover=True, remove_comments=True, resolve_entities=False)
    root = etree.fromstring(cleaned, parser=parser)
    units: list[Unit] = []
    warnings: list[str] = []

    if root is None:
        return units, ["Invalid XLIFF document"]

    for elem in root.iter():
        if not isinstance(elem.tag, str):
            continue
        local = elem.tag.split("}")[-1]
        if local != "trans-unit":
            continue
        if elem.get("translate") == "no":
            continue
        uid = elem.get("id")
        if not uid:
            continue
        source_el = next((c for c in elem if isinstance(c.tag, str) and c.tag.split("}")[-1] == "source"), None)
        if source_el is None:
            continue
        text = _serialize_inner(source_el).strip()
        if not text or not any(ch.isalpha() for ch in text):
            continue
        ctx = context_from_key(uid)
        units.append(
            Unit(
                key=uid,
                path=["xliff", uid],
                text=text,
                context=ctx,
                max_len=compute_max_len(ctx, text, factor),
            )
        )

    return units, warnings
