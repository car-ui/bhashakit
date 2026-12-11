from pathlib import Path
from bhashakit.extract_android import extract_android


def test_extract_android_fixture():
    xml = (Path(__file__).parent / "fixtures" / "strings.xml").read_text(encoding="utf-8")
    units, warnings = extract_android(xml)
    assert warnings == []
    by_key = {u.key: u for u in units}
    assert "app_name" not in by_key
    assert "ref_copy" not in by_key
    assert by_key["welcome_title"].text == "Welcome to Cartly"
    assert by_key["wifi_label"].text == "வைஃபை"
    assert by_key["escape_test"].text == "It's line 1\nLine 2"
    assert "<xliff:g" in by_key["greeting_xliff"].text
    assert "%1$s</xliff:g>" in by_key["greeting_xliff"].text
    assert by_key["items_count#plural.one"].text == "%d item"
    assert by_key["items_count#plural.other"].text == "%d items"
    assert by_key["payment_methods[0]"].text == "UPI"
    assert by_key["payment_methods[1]"].text == "Cash on delivery"


def test_extract_android_missing_xliff_namespace():
    xml = '<resources><string name="msg">Hi <xliff:g id="u">%s</xliff:g></string></resources>'
    units, _ = extract_android(xml)
    assert len(units) == 1
    assert "Hi" in units[0].text
    assert "%s" in units[0].text
