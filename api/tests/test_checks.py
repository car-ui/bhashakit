from bhashakit.checks import check_icu_plurals, run_checks


def _by_name(checks):
    return {c["name"]: c for c in checks}


def test_checks_all_pass_and_each_fail():
    # Pass case
    ok = _by_name(run_checks("Pay {PH0} via UPI", "UPI வழியாக {PH0} செலுத்தவும்", ["{{amt}}"], "PH", "ta", ["UPI"], max_len=60))
    assert all(c["ok"] for c in ok.values())

    # not_empty fail
    c1 = _by_name(run_checks("Hello", "   ", [], "PH", "hi", []))
    assert not c1["not_empty"]["ok"]

    # placeholders_ok fail
    c2 = _by_name(run_checks("Hi {PH0}", "வணக்கம்", ["{{name}}"], "PH", "ta", []))
    assert not c2["placeholders_ok"]["ok"]

    # script_ok fail
    c3 = _by_name(run_checks("Hello world", "Bonjour monde", [], "PH", "ta", []))
    assert not c3["script_ok"]["ok"]

    # not_english fail
    c4 = _by_name(run_checks("Save", "Save", [], "PH", "hi", []))
    assert not c4["not_english"]["ok"]

    # glossary_kept fail
    c5 = _by_name(run_checks("Pay via UPI", "யுபிஐ மூலம் செலுத்தவும்", [], "PH", "ta", ["UPI"]))
    assert not c5["glossary_kept"]["ok"]

    # newlines_ok fail
    c6 = _by_name(run_checks("Line one", "வரி ஒன்று\nஇரண்டு", [], "PH", "ta", []))
    assert not c6["newlines_ok"]["ok"]

    # too_long warn
    c7 = _by_name(run_checks("Save", "மிகவும் நீளமான பொத்தான் உரை", [], "PH", "ta", [], max_len=8))
    assert not c7["too_long"]["ok"]
    assert c7["too_long"]["severity"] == "warn"

    # plurals_ok pass & fail
    p_ok = _by_name(run_checks("{PH0} item", "{PH0} உருப்படி", ["#"], "PH", "ta", [], icu_meta={"type": "plural", "branch": "one"}))
    assert p_ok["plurals_ok"]["ok"]
    p_bad = _by_name(run_checks("{PH0} items", "{PH0} உருப்படிகள்", ["#"], "PH", "ta", [], icu_meta={"type": "plural", "branch": "few"}))
    assert not p_bad["plurals_ok"]["ok"]

    grp_ok = check_icu_plurals({"type": "plural"}, {"one": "# உருப்படி", "other": "# உருப்படிகள்"}, "ta")
    assert grp_ok["ok"]
    grp_bad = check_icu_plurals({"type": "plural"}, {"one": "# உருப்படி"}, "ta")
    assert not grp_bad["ok"]
