from dataclasses import dataclass


@dataclass(frozen=True)
class Language:
    code: str
    name: str
    native: str
    script: str
    range_start: int
    range_end: int
    font: str
    length_factor: float
    plural_cats: tuple[str, ...] = ("one", "other")


LANGUAGES: dict[str, Language] = {
    "hi": Language("hi", "Hindi", "हिन्दी", "Devanagari", 0x0900, 0x097F, "Noto_Sans_Devanagari", 1.6),
    "bn": Language("bn", "Bengali", "বাংলা", "Bengali", 0x0980, 0x09FF, "Noto_Sans_Bengali", 1.6),
    "mr": Language("mr", "Marathi", "मराठी", "Devanagari", 0x0900, 0x097F, "Noto_Sans_Devanagari", 1.6),
    "te": Language("te", "Telugu", "తెలుగు", "Telugu", 0x0C00, 0x0C7F, "Noto_Sans_Telugu", 1.8),
    "ta": Language("ta", "Tamil", "தமிழ்", "Tamil", 0x0B80, 0x0BFF, "Noto_Sans_Tamil", 2.0),
    "kn": Language("kn", "Kannada", "ಕನ್ನಡ", "Kannada", 0x0C80, 0x0CFF, "Noto_Sans_Kannada", 1.8),
}


def get_language(code: str) -> Language:
    if code not in LANGUAGES:
        raise ValueError(f"Unsupported language: {code}")
    return LANGUAGES[code]
