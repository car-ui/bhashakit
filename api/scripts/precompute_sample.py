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
        meta: dict[str, dict] = {}
        for i in range(0, len(units), 15):
            chunk = units[i : i + 15]
            res = translate_batch(chunk, code, glossary=DEFAULT_GLOSSARY, use_tm=False)
            for item in res["results"]:
                tmap[item["key"]] = item["translation"]
                meta[item["key"]] = {
                    "status": item["status"],
                    "checks": item["checks"],
                    "confidence": item["confidence"],
                    "model": item["model"],
                    "attempts": item["attempts"],
                }

        leaked = [
            u.key
            for u in units
            if u.key != "common.appName" and tmap.get(u.key, "").strip().casefold() == u.text.strip().casefold()
        ]
        if leaked:
            raise SystemExit(f"Untranslated English keys in {code}: {leaked}")
        flagged_or_empty = [
            u.key
            for u in units
            if meta.get(u.key, {}).get("status") == "flagged" or not tmap.get(u.key, "").strip()
        ]
        if flagged_or_empty:
            raise SystemExit(f"Flagged or empty keys in {code}: {flagged_or_empty}")

        built = build_json(raw_en, tmap)
        out_file = WEB_LOCALES / f"{code}.json"
        out_file.write_text(built, encoding="utf-8")
        meta_file = WEB_LOCALES / f"{code}.meta.json"
        meta_file.write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"Wrote {out_file} + {meta_file.name} ({len(tmap)} keys, 0 English leaks)")


if __name__ == "__main__":
    main()
