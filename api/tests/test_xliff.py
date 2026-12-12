from bhashakit.build_xliff import build_xliff, output_xliff_path
from bhashakit.detect import detect_format
from bhashakit.extract_xliff import extract_xliff


def test_xliff_detect_extract_and_build():
    xlf = (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<xliff version="1.2">\n'
        '  <file original="messages" source-language="en" datatype="plaintext">\n'
        '    <body>\n'
        '      <trans-unit id="cart.checkout_button"><source>Checkout {{count}}</source></trans-unit>\n'
        '      <trans-unit id="skip.me" translate="no"><source>Cartly</source></trans-unit>\n'
        '      <trans-unit id="skip.flag"><source>Flagged text</source></trans-unit>\n'
        '    </body>\n'
        '  </file>\n'
        '</xliff>\n'
    )
    assert detect_format("messages.xlf", xlf) == "xliff"
    units, _ = extract_xliff(xlf)
    assert [u.key for u in units] == ["cart.checkout_button", "skip.flag"]
    assert units[0].context == "button"

    built = build_xliff(xlf, {"cart.checkout_button": "चेकआउट {{count}}"}, lang="hi", omit_keys={"skip.flag"})
    assert 'target-language="hi"' in built
    assert "चेकआउट {{count}}" in built
    assert output_xliff_path("locales/messages.xlf", "ta") == "locales/messages.ta.xlf"
    assert output_xliff_path("en.xliff", "hi") == "hi.xliff"
