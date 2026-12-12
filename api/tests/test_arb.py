import json

from bhashakit.build_arb import build_arb, output_arb_path
from bhashakit.detect import detect_format
from bhashakit.extract_arb import extract_arb


def test_arb_detect_extract_and_build_roundtrip():
    sample_arb = json.dumps(
        {
            "@@locale": "en",
            "payNow": "Pay {amount} via UPI",
            "@payNow": {
                "description": "Primary UPI checkout CTA button",
                "placeholders": {"amount": {"type": "String"}},
            },
            "cartItems": "{count, plural, =0{Cart is empty} one{1 item} other{{count} items}}",
            "@cartItems": {"description": "Cart item count label"},
        },
        indent=2,
    )

    assert detect_format("lib/l10n/app_en.arb", sample_arb) == "arb"
    units, warnings = extract_arb(sample_arb)
    assert warnings == []
    by_key = {u.key: u for u in units}
    assert "payNow" in by_key
    assert "Primary UPI checkout CTA button" in by_key["payNow"].context
    assert {"cartItems::=0", "cartItems::one", "cartItems::other"} <= set(by_key.keys())

    rebuilt = build_arb(
        sample_arb,
        {
            "payNow": "UPI से {amount} भुगतान करें",
            "cartItems::=0": "कार्ट खाली है",
            "cartItems::one": "1 आइटम",
            "cartItems::other": "{count} आइटम",
        },
        lang="hi",
    )
    parsed = json.loads(rebuilt)
    assert parsed["@@locale"] == "hi"
    assert parsed["payNow"] == "UPI से {amount} भुगतान करें"
    assert parsed["@payNow"]["description"] == "Primary UPI checkout CTA button"
    assert "कार्ट खाली है" in parsed["cartItems"]
    assert output_arb_path("lib/l10n/app_en.arb", "hi") == "lib/l10n/app_hi.arb"
    assert output_arb_path("intl_en_US.arb", "ta") == "intl_ta.arb"
