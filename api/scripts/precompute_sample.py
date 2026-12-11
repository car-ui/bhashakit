import json
import os
import shutil
from pathlib import Path
from dotenv import load_dotenv

from bhashakit.build_json import build_json
from bhashakit.extract_json import extract_json
from bhashakit.glossary import DEFAULT_GLOSSARY
from bhashakit.languages import LANGUAGES
from bhashakit.pipeline import translate_batch

ROOT = Path(__file__).resolve().parent.parent.parent
SAMPLE_SRC = ROOT / "api" / "bhashakit" / "data" / "sample" / "en.json"
WEB_SAMPLE = ROOT / "web" / "public" / "sample"
WEB_LOCALES = WEB_SAMPLE / "locales"

load_dotenv(ROOT / "api" / ".env")


def main() -> None:
    WEB_LOCALES.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(SAMPLE_SRC, WEB_SAMPLE / "en.json")

    raw_en = SAMPLE_SRC.read_text(encoding="utf-8")
    units, _ = extract_json(raw_en)

    for code in LANGUAGES:
        tmap: dict[str, str] = {}
        for i in range(0, len(units), 25):
            chunk = units[i : i + 25]
            res = translate_batch(chunk, code, glossary=DEFAULT_GLOSSARY, use_tm=False)
            for item in res["results"]:
                tmap[item["key"]] = item["translation"]
        built = build_json(raw_en, tmap)
        out_file = WEB_LOCALES / f"{code}.json"
        out_file.write_text(built, encoding="utf-8")
        print(f"Wrote {out_file} ({len(tmap)} keys)")


if __name__ == "__main__":
    main()
