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
        f"1. Write natural, everyday {lang.name} that a typical smartphone user in India sees in a well-made app. "
        "Prefer common words over formal or Sanskritised ones. Common tech words (app, OTP, login) may be "
        f"transliterated into {lang.script} script if that is how people usually write them.\n"
        "2. Tokens like {PH0}, {PH1} are placeholders. Copy every token exactly once, unchanged. "
        "You may move a token to fit the grammar. Never translate, drop or add tokens.\n"
        "3. Keep the meaning, tone and punctuation. Buttons, titles and labels must stay short.\n"
        f"4. Use {lang.script} script only. No Latin letters except inside tokens and the protected terms below.\n"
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
        for pair in fewshot_pairs[:12]:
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
