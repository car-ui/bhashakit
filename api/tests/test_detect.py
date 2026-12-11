import pytest
from bhashakit.detect import UnsupportedFormat, detect_format


def test_detect_json_and_bom():
    assert detect_format("en.json", '{"hello": "world"}') == "json"
    assert detect_format("en.json", '\ufeff{"hello": "world"}') == "json"


def test_detect_android():
    assert detect_format("strings.xml", "<resources><string name='a'>Hi</string></resources>") == "android"
    assert detect_format("data.txt", '<?xml version="1.0"?><resources></resources>') == "android"
    assert detect_format("data.txt", "\ufeff  <resources></resources>") == "android"


def test_detect_garbage_raises():
    with pytest.raises(UnsupportedFormat):
        detect_format("notes.txt", "just plain text")
    with pytest.raises(UnsupportedFormat):
        detect_format("list.json", "[1, 2, 3]")
