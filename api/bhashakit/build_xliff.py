import html
from pathlib import PurePosixPath
from lxml import etree

from .detect import strip_bom


def output_xliff_path(file_path: str, lang: str) -> str:
    p = PurePosixPath(file_path.replace("\\", "/"))
    stem = p.stem
    ext = p.suffix or ".xlf"
    if stem.lower() in ("en", "en-us", "en_us", "messages"):
        return str(p.with_name(f"{lang}{ext}")) if stem.lower() != "messages" else str(p.with_name(f"messages.{lang}{ext}"))
    return str(p.with_name(f"{stem}.{lang}{ext}"))


def build_xliff(
    original_content: str,
    translations: dict[str, str],
    lang: str = "hi",
    omit_keys: set[str] | None = None,
) -> str:
    cleaned = strip_bom(original_content).encode("utf-8")
    parser = etree.XMLParser(recover=True, remove_comments=False, resolve_entities=False)
    root = etree.fromstring(cleaned, parser=parser)
    if root is None:
        return original_content

    omitted = omit_keys or set()
    for elem in root.iter():
        if not isinstance(elem.tag, str):
            continue
        local = elem.tag.split("}")[-1]
        if local == "file":
            elem.set("target-language", lang)
        elif local == "trans-unit":
            uid = elem.get("id")
            if not uid or uid in omitted or uid not in translations:
                continue
            target_el = next((c for c in elem if isinstance(c.tag, str) and c.tag.split("}")[-1] == "target"), None)
            if target_el is None:
                ns = elem.tag.split("}")[0][1:] if elem.tag.startswith("{") else None
                tag_name = f"{{{ns}}}target" if ns else "target"
                target_el = etree.SubElement(elem, tag_name)
            for child in list(target_el):
                target_el.remove(child)
            target_el.text = translations[uid]

    return '<?xml version="1.0" encoding="utf-8"?>\n' + etree.tostring(root, encoding="unicode") + "\n"
