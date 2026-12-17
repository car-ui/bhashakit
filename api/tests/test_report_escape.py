from bhashakit.pr_audit import _md_escape


def test_md_escape_neutralises_html_links_and_formulas():
    out = _md_escape("=HYPERLINK(1)|<img src=x onerror=1>[a](javascript:x)")
    assert "<" not in out and ">" not in out
    assert "\\|" in out and "\\[" in out
    assert not out.startswith("=")


def test_md_escape_plain_text_unchanged():
    assert _md_escape("Payment failed. Do not pay again.") == "Payment failed. Do not pay again."
