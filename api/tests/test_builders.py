import json
from bhashakit.build_android import build_android, output_android_path
from bhashakit.build_json import build_json, output_json_path
from bhashakit.extract_android import extract_android


def test_build_json_roundtrip_and_paths():
    orig = '{\n    "a": "Save",\n    "b": "Cancel",\n    "nested": {\n        "c": "Ok"\n    }\n}\n'
    out = build_json(orig, {"a": "சரி", "nested.c": "ஆம்"})
    parsed = json.loads(out)
    assert list(parsed.keys()) == ["a", "b", "nested"]
    assert parsed["a"] == "சரி"
    assert parsed["b"] == "Cancel"
    assert parsed["nested"]["c"] == "ஆம்"
    assert '    "a":' in out

    assert output_json_path("en.json", "ta") == "ta.json"
    assert output_json_path("locales/en/common.json", "hi") == "locales/hi/common.json"
    assert output_json_path("en-US.json", "kn") == "kn-IN.json"
    assert output_json_path("messages/en.json", "mr") == "messages/mr.json"
    assert output_json_path("src/i18n/en-GB/app.json", "te") == "src/i18n/te/app.json"
    assert output_android_path("app/src/main/res/values/strings.xml", "ta") == "app/src/main/res/values-ta/strings.xml"


def test_build_android_roundtrip_and_escapes():
    orig = (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<resources>\n'
        '    <string name="hello">Hello</string>\n'
        '    <string name="at_sign">User</string>\n'
        '    <plurals name="items"><item quantity="one">%d item</item></plurals>\n'
        '</resources>\n'
    )
    built = build_android(orig, {"hello": "It's \"A\" & B\nLine 2", "at_sign": "@admin"})
    assert "\\'" in built
    assert '\\"' in built
    assert "&amp;" in built
    assert "\\n" in built
    assert "\\@admin" in built

    units, _ = extract_android(built)
    keys = [u.key for u in units]
    assert keys == ["hello", "at_sign", "items#plural.one"]
    by_key = {u.key: u.text for u in units}
    assert by_key["hello"] == 'It\'s "A" & B\nLine 2'
    assert by_key["at_sign"] == "@admin"
