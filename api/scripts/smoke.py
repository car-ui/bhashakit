import os
from pathlib import Path
from dotenv import load_dotenv

from bhashakit.extract_json import extract_json
from bhashakit.glossary import DEFAULT_GLOSSARY
from bhashakit.languages import LANGUAGES
from bhashakit.pipeline import translate_batch

load_dotenv(Path(__file__).resolve().parent.parent / ".env")


def main() -> None:
    if not os.getenv("ADAPTION_API_KEY") and os.getenv("FAKE_LLM") != "1":
        raise SystemExit("Set ADAPTION_API_KEY in api/.env (or FAKE_LLM=1) before running smoke.py")

    sample_path = Path(__file__).resolve().parent.parent / "bhashakit" / "data" / "sample" / "en.json"
    units, _ = extract_json(sample_path.read_text(encoding="utf-8"))
    subset = units[:15]

    total_flagged = 0
    for code in LANGUAGES:
        res = translate_batch(subset, code, glossary=DEFAULT_GLOSSARY, use_tm=False)
        counts: dict[str, int] = {}
        for item in res["results"]:
            counts[item["status"]] = counts.get(item["status"], 0) + 1
        flagged = counts.get("flagged", 0)
        total_flagged += flagged
        print(f"[{code}] {counts} (model={res['model']})")
        for ex in res["results"][:3]:
            print(f"   {ex['key']}: {ex['translation']}")

    if total_flagged > 0:
        raise SystemExit(f"Smoke test failed: {total_flagged} flagged items")
    print("Smoke test passed: 0 flagged.")


if __name__ == "__main__":
    main()
