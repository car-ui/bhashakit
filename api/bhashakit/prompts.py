import json

from .languages import get_language


def build_system_prompt(lang_code: str, glossary: list[str]) -> str:
    lang = get_language(lang_code)
    glossary_line = (
        f"Protected terms, keep exactly as written in Latin letters: {', '.join(glossary)}"
        if glossary
        else ""
    )
    return (
        f"You translate software user-interface strings from English into {lang.name} ({lang.native}) "
        "for apps used in India.\n"
        "Rules:\n"
        f"1. Write natural, everyday {lang.name} used in popular Indian apps (Android, web tools, OSS UIs). "
        "Prefer clear, widely understood terms over formal, archaic, or Sanskritised synonyms.\n"
        "2. Tokens like {PH0}, {PH1} are placeholders. Copy every token exactly once, unchanged. "
        "You may move a token to fit the grammar. Never translate, drop or add tokens.\n"
        "3. Keep the meaning, tone, capitalisation style, and punctuation (e.g., trailing '...' or '…'). Buttons, titles and labels must stay concise.\n"
        f"4. Write in {lang.script} script. Preserve protected glossary terms verbatim, and keep standard Latin acronyms or software/brand names (e.g., API, URL, SMS, Wi-Fi, Android, Chrome) in Latin letters when natural in Indian app UIs; never leave ordinary English prose untranslated.\n"
        f"{glossary_line}\n"
        '5. Reply with JSON only: {"items":[{"id":"<id>","t":"<translation>"}]}, one entry per input id, nothing else.'
    )


def build_batch_user_message(
    items: list[dict[str, str]],
    fewshot_pairs: list[dict[str, str]],
) -> str:
    lines: list[str] = []
    if fewshot_pairs:
        lines.append("Examples of good translations from real apps:")
        for pair in fewshot_pairs[:24]:
            lines.append(f"EN: {pair['en']} -> {pair['t']}")
        lines.append("")
    lines.append('Translate these items. "ctx" tells you where the text appears.')
    lines.append(json.dumps({"items": items}, ensure_ascii=False))
    return "\n".join(lines)


def build_retry_message(item_id: str, detail: str, masked_source: str) -> str:
    return (
        f'Item {item_id} failed a check: {detail}. '
        f'Source: "{masked_source}". Return JSON for this item only.'
    )


def build_single_prompt(text_masked: str, lang_code: str, ctx: str) -> str:
    lang = get_language(lang_code)
    return (
        f"Translate this app UI text from English to {lang.name}. "
        f"Context: {ctx}. Keep tokens like {{PH0}} unchanged. Reply with the translation only.\n"
        f"Text: {text_masked}"
    )
