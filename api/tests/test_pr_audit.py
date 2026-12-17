"""Tests for live GitHub PR Diff Auditor (POST /api/check-pr) and CLI --suggest-fixes."""

import json

from fastapi.testclient import TestClient

from app.main import app
from bhashakit import pr_audit
from bhashakit.cli import main as cli_main

client = TestClient(app)


def test_parse_pr_url_and_english_path_resolution():
    assert pr_audit.parse_pr_url("https://github.com/car-ui/bhashakit-demo-shop/pull/6") == (
        "car-ui",
        "bhashakit-demo-shop",
        6,
    )
    assert pr_audit._detect_target_lang("locales/payments/hi.json") == "hi"
    assert pr_audit._detect_target_lang("app/src/main/res/values-te/strings.xml") == "te"
    assert "locales/payments/en.json" in pr_audit._candidate_english_paths("locales/payments/hi.json", "hi")
    assert "app/src/main/res/values/strings.xml" in pr_audit._candidate_english_paths(
        "app/src/main/res/values-te/strings.xml", "te"
    )


def test_check_pr_endpoint_blocks_bad_hindi_and_suggests_verified_fix(monkeypatch):
    monkeypatch.setenv("FAKE_LLM", "1")

    class FakeResp:
        def __init__(self, status_code, payload):
            self.status_code = status_code
            self._payload = payload
            self.text = payload if isinstance(payload, str) else json.dumps(payload, ensure_ascii=False)

        def json(self):
            return self._payload

    def fake_get(self, url, headers=None):
        if url.endswith("/pulls/6"):
            return FakeResp(
                200,
                {
                    "title": "RED demo PR",
                    "state": "open",
                    "head": {"sha": "headsha", "repo": {"owner": {"login": "o"}, "name": "r"}},
                    "base": {"sha": "basesha"},
                },
            )
        if url.endswith("/pulls/6/files?per_page=100"):
            return FakeResp(200, [{"filename": "locales/payments/hi.json", "status": "added"}])
        if url.endswith("/headsha/locales/payments/hi.json"):
            return FakeResp(
                200,
                json.dumps(
                    {
                        "payment_failed": "भुगतान सफल रहा। कृपया दोबारा भुगतान करें।",
                        "pay_upi": "UPI से ₹५०० का भुगतान करें",
                    },
                    ensure_ascii=False,
                    indent=2,
                ),
            )
        if url.endswith("/headsha/locales/payments/en.json"):
            return FakeResp(
                200,
                json.dumps(
                    {
                        "payment_failed": "Payment failed. Do not pay again.",
                        "pay_upi": "Pay ₹500 via UPI",
                    },
                    indent=2,
                ),
            )
        return FakeResp(404, {})

    monkeypatch.setattr(pr_audit.httpx.Client, "get", fake_get)

    resp = client.post(
        "/api/check-pr",
        json={"pr_url": "https://github.com/o/r/pull/6", "glossary": ["UPI"], "suggest_fixes": True},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["verdict"] == "blocked"
    assert data["summary"]["blocked"] == 1
    assert data["summary"]["passed"] == 1
    bad = next(f for f in data["findings"] if f["key"] == "payment_failed")
    assert bad["status"] == "blocked"
    assert bad["line"] == 2
    assert "successful" in bad["meaning"]["reads_as"].lower()
    assert bad["suggested_fix"]
    assert bad["suggested_fix_verified"] is True
    assert data["sarif_json"]["version"] == "2.1.0"
    assert len(data["sarif_json"]["runs"][0]["results"]) == 1
    assert "Verified Fix" in data["markdown_report"]


def test_check_pair_endpoint_json_sarif_markdown_and_fixed_file(monkeypatch):
    monkeypatch.setenv("FAKE_LLM", "1")
    en_json = json.dumps(
        {
            "payment_failed": "Payment failed. Do not pay again.",
            "pay_upi": "Pay ₹500 via UPI",
            "missing_refund": "Refund of ₹250 processed.",
        },
        indent=2,
    )
    hi_json = json.dumps(
        {
            "payment_failed": "भुगतान सफल रहा। कृपया दोबारा भुगतान करें।",
            "pay_upi": "UPI से ₹५०० का भुगतान करें",
        },
        ensure_ascii=False,
        indent=2,
    )

    resp = client.post(
        "/api/check-pair",
        json={
            "source_filename": "en.json",
            "source_content": en_json,
            "target_filename": "hi.json",
            "target_content": hi_json,
            "lang": "hi",
            "glossary": ["UPI", "OTP"],
            "suggest_fixes": True,
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["verdict"] == "blocked"
    assert data["format"] == "json"
    assert data["summary"]["blocked"] == 1
    assert data["summary"]["missing"] == 1
    assert data["summary"]["passed"] == 1
    assert data["summary"]["fixes_verified"] >= 1

    # SARIF 2.1.0 validation
    sarif = data["sarif_json"]
    assert sarif["version"] == "2.1.0"
    results = sarif["runs"][0]["results"]
    rule_ids = {r["ruleId"] for r in results}
    assert "bhashakit/meaning-reversed" in rule_ids
    assert "bhashakit/missing-translation" in rule_ids

    # Markdown report + rebuilt patched JSON target file
    assert "BhashaKit Locale Pair Audit (hi)" in data["markdown_report"]
    assert "Verified Fix" in data["markdown_report"]
    assert data["fixed_target_content"]
    rebuilt = json.loads(data["fixed_target_content"])
    assert rebuilt["pay_upi"] == "UPI से ₹५०० का भुगतान करें"
    assert rebuilt["payment_failed"] != "भुगतान सफल रहा। कृपया दोबारा भुगतान करें।"
    assert "missing_refund" in rebuilt


def test_check_pair_endpoint_android_xml_swapped_time_unit(monkeypatch):
    monkeypatch.setenv("FAKE_LLM", "1")
    en_xml = (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        "<resources>\n"
        '  <string name="otp_expiry">OTP expires in 10 minutes.</string>\n'
        '  <string name="amount_due">Pay ₹500 via UPI</string>\n'
        "</resources>\n"
    )
    te_xml = (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        "<resources>\n"
        '  <string name="otp_expiry">OTP 10 గంటల్లో గడువు ముగుస్తుంది.</string>\n'
        '  <string name="amount_due">UPI ద్వారా ₹5000 చెల్లించండి</string>\n'
        "</resources>\n"
    )

    resp = client.post(
        "/api/check-pair",
        json={
            "source_filename": "values/strings.xml",
            "source_content": en_xml,
            "target_filename": "values-te/strings.xml",
            "target_content": te_xml,
            "lang": "te",
            "glossary": ["UPI", "OTP"],
            "suggest_fixes": True,
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["format"] == "android"
    assert data["verdict"] == "blocked"
    assert data["summary"]["blocked"] == 2
    rule_ids = {r["ruleId"] for r in data["sarif_json"]["runs"][0]["results"]}
    assert "bhashakit/number-or-time-mismatch" in rule_ids
    assert data["fixed_target_content"] is not None
    assert "<resources>" in data["fixed_target_content"]


def test_cli_check_suggest_fixes_adds_verified_fix_to_step_summary(tmp_path, monkeypatch):
    monkeypatch.setenv("FAKE_LLM", "1")
    summary_file = tmp_path / "summary.md"
    monkeypatch.setenv("GITHUB_STEP_SUMMARY", str(summary_file))

    en = tmp_path / "en.json"
    hi = tmp_path / "hi.json"
    en.write_text(json.dumps({"pay_fail": "Payment failed. Do not pay again."}), encoding="utf-8")
    hi.write_text(
        json.dumps({"pay_fail": "भुगतान सफल रहा। कृपया दोबारा भुगतान करें।"}, ensure_ascii=False),
        encoding="utf-8",
    )

    rc = cli_main(["check", str(en), str(hi), "--lang", "hi", "--suggest-fixes"])
    assert rc == 1
    md = summary_file.read_text(encoding="utf-8")
    assert "Verified Fix" in md


def test_cli_check_sarif_and_no_meaning_unverified_fix(tmp_path, monkeypatch, capsys):
    monkeypatch.setenv("FAKE_LLM", "1")
    en = tmp_path / "en.json"
    hi = tmp_path / "hi.json"
    sarif = tmp_path / "out.sarif"
    summary_file = tmp_path / "summary.md"
    monkeypatch.setenv("GITHUB_STEP_SUMMARY", str(summary_file))

    en.write_text(json.dumps({"pay_amt": "Pay ₹500 via UPI"}), encoding="utf-8")
    hi.write_text(json.dumps({"pay_amt": "UPI से ₹5000 का भुगतान करें"}, ensure_ascii=False), encoding="utf-8")

    # --no-meaning must label fixes [suggested-fix] and Suggested Fix, NEVER Verified Fix
    rc = cli_main(["check", str(en), str(hi), "--lang", "hi", "--no-meaning", "--suggest-fixes", "--sarif", str(sarif)])
    assert rc == 1
    out = capsys.readouterr().out
    assert "[suggested-fix]" in out and "[verified-fix]" not in out
    md = summary_file.read_text(encoding="utf-8")
    assert "Suggested Fix" in md and "Verified Fix" not in md
    doc = json.loads(sarif.read_text(encoding="utf-8"))
    assert doc["runs"][0]["results"][0]["ruleId"] == "bhashakit/number-or-time-mismatch"
