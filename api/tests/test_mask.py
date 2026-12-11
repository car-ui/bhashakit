import pytest
from bhashakit.mask import mask, unmask


@pytest.mark.parametrize(
    "sample",
    [
        'Hi <xliff:g id="n">%1$s</xliff:g>!',
        "Hello {{user_name}} and $t(common.app)",
        "Agree to <1>terms</1> and <br/> continue",
        "Total: %1$d items (100%%) at %.2f",
        "Welcome {name} to {city}",
        "Visit https://cartly.in/help or mail help@cartly.in",
        "Line one\nLine two",
    ],
)
def test_mask_patterns_individual(sample):
    m = mask(sample)
    assert len(m.tokens) >= 1
    assert unmask(m.masked, m.tokens, prefix=m.prefix) == sample


def test_mask_mixed_string():
    s = "Hi {{name}}, you have %1$d <b>new</b> items\nOpen https://x.in"
    m = mask(s)
    assert m.tokens == ["{{name}}", "%1$d", "<b>", "</b>", "\n", "https://x.in"]
    assert unmask(m.masked, m.tokens, prefix=m.prefix) == s


def test_mask_roundtrip_30_varied():
    samples = [
        f"Item {i}: {{{{var{i}}}}} %s <b>bold</b>\nhttps://example.com/{i}"
        for i in range(30)
    ]
    for s in samples:
        m = mask(s)
        assert unmask(m.masked, m.tokens, prefix=m.prefix) == s


def test_mask_literal_ph_collision():
    s = "Literal {PH0} and {{name}}"
    m = mask(s)
    assert m.prefix == "QX"
    assert "{QX0}" in m.masked
    assert unmask(m.masked, m.tokens, prefix=m.prefix) == s
