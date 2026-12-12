from bhashakit.audit import audit_units, suggest_glossary_terms
from bhashakit.units import Unit


def test_audit_suggests_glossary_and_catches_issues():
    units = [
        Unit(key="pay_btn", path=["pay_btn"], text="Pay via UPI using OTP now on CartlyApp ", context="button"),
        Unit(key="dup_btn", path=["dup_btn"], text="Pay {{amt}} via UPI", context="button"),
        Unit(key="dup_btn_2", path=["dup_btn_2"], text="Pay {{amt}} via UPI", context="button"),
        Unit(key="icu_msg", path=["icu_msg"], text="Welcome {name} to CartlyApp", context="text"),
        Unit(key="long_cta", path=["long_cta"], text="Click here right now to verify your account details", context="button"),
    ]
    glossary = suggest_glossary_terms(units)
    assert "UPI" in glossary
    assert "CartlyApp" in glossary
    assert "OTP" in glossary

    report = audit_units(units)
    kinds = {i["kind"] for i in report["issues"]}
    assert "mixed_placeholders" in kinds
    assert "duplicate_strings" in kinds
    assert "trailing_whitespace" in kinds
    assert "long_ui_source" in kinds
    assert 50 <= report["score"] < 100
