import json
from bhashakit.build_json import build_json
from bhashakit.extract_json import extract_json


def test_extract_json_nested_flat_arrays_and_skip():
    raw = json.dumps({
        "title": "Cartly",
        "count": 5,
        "enabled": True,
        "empty": "   ",
        "only_token": "{{count}}",
        "cart": {
            "checkout_button": "Checkout",
            "items_one": "{{count}} item",
            "items_other": "{{count}} items",
        },
        "tags": ["Fast", "123", "Reliable"],
    })
    units, warnings = extract_json(raw)
    assert warnings == []
    keys = [u.key for u in units]
    assert keys == [
        "title",
        "cart.checkout_button",
        "cart.items_one",
        "cart.items_other",
        "tags[0]",
        "tags[2]",
    ]


def test_extract_json_icu_plural_roundtrip():
    raw = json.dumps(
        {
            "items": "{count, plural, =0 {No items} one {# item} other {# items}}"
        },
        indent=2,
    )
    units, warnings = extract_json(raw)
    assert warnings == []
    assert [u.key for u in units] == ["items#plural.=0", "items#plural.one", "items#plural.other"]
    identity = {u.key: u.text for u in units}
    rebuilt = json.loads(build_json(raw, identity))
    assert rebuilt["items"] == "{count, plural, =0 {No items} one {# item} other {# items}}"
