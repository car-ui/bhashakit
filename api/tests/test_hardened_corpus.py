"""Hardened real-world multi-script regression suite (0% false-alarm gate).

Modeled after industry static-analysis clean-corpus gates: every idiomatic Indic UI
translation below MUST pass with zero false positives across all 6 languages.
Also verifies CLI --write-fixed and MCP bhashakit_audit_pair.
"""
from __future__ import annotations

import json

from bhashakit.cli import main as cli_main
from bhashakit.mcp_server import handle_rpc_message
from bhashakit.meaning import check_meaning_single, check_numbers_and_time_detailed


HARDENED_CLEAN_PAIRS: list[tuple[str, str, str]] = [
    # Reordered counts across Indo-Aryan and Dravidian grammar
    ("hi", "Step 1 of 3", "3 में से चरण 1"),
    ("hi", "Page 2 of 10", "10 में से पृष्ठ 2"),
    ("te", "Showing 5 of 20 results", "20 ఫలితాలలో 5 చూపిస్తోంది"),
    ("ta", "Showing 3 of 12 items", "12 உருப்படிகளில் 3 காட்டப்படுகிறது"),
    # 0-10 number words in all 6 target languages
    ("hi", "2 days left", "दो दिन शेष"),
    ("mr", "2 days left", "दोन दिवस शिल्लक"),
    ("bn", "2 days left", "দুই দিন বাকি"),
    ("te", "2 days left", "రెండు రోజులు మిగిలాయి"),
    ("ta", "2 days left", "இரண்டு நாட்கள் உள்ளன"),
    ("kn", "2 days left", "ಎರಡು ದಿನಗಳು ಬಾಕಿ"),
    # Ambiguous words ("एक" = a/an, "दो" = let/give, "ஆறு" = river) with NO digits in English
    ("hi", "Select a language", "एक भाषा चुनें"),
    ("hi", "Let the app sync", "ऐप को सिंक होने दो"),
    ("ta", "Cross the river", "ஆறு கடக்கவும்"),
    # Indian lakh / crore / hazaar scales (symbols and written currency)
    ("hi", "Transfer limit is ₹1,00,000.", "ट्रांसफर सीमा ₹1 लाख है।"),
    ("hi", "Annual cap ₹2,00,00,000", "वार्षिक सीमा ₹2 करोड़"),
    ("te", "Limit is ₹5,000", "పరిమితి ₹5 వేలు"),
    # Native digits across all 6 scripts
    ("hi", "Pay ₹500 via UPI", "UPI से ₹५०० का भुगतान करें"),
    ("bn", "Pay ₹500 via UPI", "UPI দিয়ে ₹৫০০ দিন"),
    ("te", "Pay ₹500 via UPI", "UPI ద్వారా ₹౫౦౦ చెల్లించండి"),
    ("ta", "Pay ₹500 via UPI", "UPI மூலம் ₹௫௦௦ செலுத்தவும்"),
    ("kn", "Pay ₹500 via UPI", "UPI ಮೂಲಕ ₹೫೦೦ ಪಾವತಿಸಿ"),
    # Technical tokens, percentages, emails, HTML entities, placeholders & time ranges
    ("hi", "Upgrade to v2.0 on 5G", "5G पर v2.0 में अपग्रेड करें"),
    ("hi", "Save 50% · 9 AM to 5 PM · support@cartly.in", "50% बचाएं · सुबह 9 से शाम 5 बजे · support@cartly.in"),
    ("te", "%1$s denied a request to join the group from %2$s.", "%2$s నుండి సమూహంలో చేరడానికి వచ్చిన అభ్యర్థనను %1$s తిరస్కరించారు."),
]


def test_hardened_corpus_zero_false_alarms(monkeypatch):
    monkeypatch.setenv("FAKE_LLM", "1")
    for lang, en, tgt in HARDENED_CLEAN_PAIRS:
        det_status, det_reason = check_numbers_and_time_detailed(en, tgt, lang)
        assert det_status == "ok", f"Deterministic FP on ({lang}) {en} -> {tgt}: {det_reason}"
        res = check_meaning_single(en, tgt, lang)
        assert res["verdict"] == "same", f"Semantic FP on ({lang}) {en} -> {tgt}: {res}"


def test_cli_write_fixed_outputs_verified_patch(tmp_path, monkeypatch):
    monkeypatch.setenv("FAKE_LLM", "1")
    en = tmp_path / "en.json"
    hi = tmp_path / "hi.json"
    en.write_text(json.dumps({"pay_fail": "Payment failed. Do not pay again.", "ok_key": "Pay ₹500 via UPI"}), encoding="utf-8")
    hi.write_text(
        json.dumps(
            {
                "pay_fail": "भुगतान सफल रहा। कृपया दोबारा भुगतान करें।",
                "ok_key": "UPI से ₹500 का भुगतान करें",
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )

    rc = cli_main(["check", str(en), str(hi), "--lang", "hi", "--write-fixed"])
    assert rc == 1
    fixed_path = tmp_path / "hi.fixed.json"
    assert fixed_path.exists()
    patched = json.loads(fixed_path.read_text(encoding="utf-8"))
    assert patched["ok_key"] == "UPI से ₹500 का भुगतान करें"
    assert patched["pay_fail"] != "भुगतान सफल रहा। कृपया दोबारा भुगतान करें।"


def test_mcp_audit_pair_tool(monkeypatch):
    monkeypatch.setenv("FAKE_LLM", "1")
    resp = handle_rpc_message({
        "jsonrpc": "2.0",
        "id": 42,
        "method": "tools/call",
        "params": {
            "name": "bhashakit_audit_pair",
            "arguments": {
                "source_filename": "en.json",
                "source_content": json.dumps({"pay_fail": "Payment failed. Do not pay again."}),
                "target_filename": "hi.json",
                "target_content": json.dumps({"pay_fail": "भुगतान सफल रहा। कृपया दोबारा भुगतान करें।"}, ensure_ascii=False),
                "lang": "hi",
            },
        },
    })
    assert resp is not None
    payload = json.loads(resp["result"]["content"][0]["text"])
    assert payload["verdict"] == "blocked"
    assert payload["sarif_json"]["version"] == "2.1.0"
    assert payload["fixed_target_content"] is not None
