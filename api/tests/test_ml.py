import sys
from pathlib import Path

ML_DIR = Path(__file__).resolve().parent.parent.parent / "ml"
if str(ML_DIR) not in sys.path:
    sys.path.insert(0, str(ML_DIR))

from build_sft import build_sft_row
from clean import filter_row
from split import split_dataset
from bhashakit.prompts import build_single_prompt


def test_ml_clean_filters():
    seen = set()
    assert filter_row({"en": "", "tgt": "x", "lang": "hi"}, seen)[1] == "empty"
    assert filter_row({"en": "1234", "tgt": "१२३४", "lang": "hi"}, seen)[1] == "no_letters"
    assert filter_row({"en": "a" * 301, "tgt": "अ", "lang": "hi"}, seen)[1] == "too_long_en"
    assert filter_row({"en": "TODO fix", "tgt": "ठीक", "lang": "hi"}, seen)[1] == "marker_text"
    assert filter_row({"en": "Save", "tgt": "Save", "lang": "hi"}, seen)[1] == "same_as_en"
    assert filter_row({"en": "Hi {{name}}", "tgt": "नमस्ते", "lang": "hi"}, seen)[1] == "placeholder_mismatch"
    assert filter_row({"en": "Hello", "tgt": "Bonjour", "lang": "hi"}, seen)[1] == "script_fail"

    ok, reason, cleaned = filter_row({"en": "Save {{name}}", "tgt": "सहेजें {{name}}", "lang": "hi"}, seen)
    assert ok and reason is None and cleaned is not None
    assert filter_row({"en": "Save {{name}}", "tgt": "सहेजें {{name}}", "lang": "hi"}, seen)[1] == "duplicate"


def test_ml_split_leakage_and_sft_prompt():
    rows = [
        {"source": "excalidraw", "key": "k1", "en": "Save your work now", "tgt": "अपना काम सहेजें", "lang": "hi"},
        {"source": "excalidraw", "key": "k2", "en": "Save your work now!", "tgt": "சேமிக்கவும்", "lang": "ta"},
        {"source": "excalidraw", "key": "k3", "en": "Open recent project file", "tgt": "फ़ाइल खोलें", "lang": "hi"},
    ]
    eval_rows, train_rows = split_dataset(rows, seed=13)
    eval_norms = {"".join(c for c in r["en"].lower() if c.isalnum()) for r in eval_rows}
    for tr in train_rows:
        tr_norm = "".join(c for c in tr["en"].lower() if c.isalnum())
        assert tr_norm not in eval_norms

    prompt, completion = build_sft_row({"key": "cart.save_button", "en": "Save {{name}}", "tgt": "सहेजें {{name}}", "lang": "hi"})
    assert prompt == build_single_prompt("Save {PH0}", "hi", "button")
    assert "{PH0}" in completion


def test_fewshot_hybrid_and_fair_coverage():
    from bhashakit.fewshot import retrieve_fewshot
    from bhashakit.units import Unit

    units = [
        Unit(key="ext.install", path=["ext", "install"], text="Installing extension", context="button"),
        Unit(key="btn.logout", path=["btn", "logout"], text="Sign out of account", context="button"),
    ]
    examples = retrieve_fewshot(units, "hi", limit=2)
    assert len(examples) == 2
    # Neither exact self-match is returned, and diverse examples across both units appear
    lowered = {e["en"].strip().casefold() for e in examples}
    assert "installing extension" not in lowered
    assert "sign out of account" not in lowered
