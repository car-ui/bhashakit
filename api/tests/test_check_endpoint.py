from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_check_endpoint_passes_valid_hindi():
    resp = client.post(
        "/api/check",
        json={
            "lang": "hi",
            "source_text": "Pay ₹{{amount}} via UPI",
            "translation": "UPI से ₹{{amount}} का भुगतान करें",
            "glossary": ["UPI"],
            "max_len": 45,
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["ok"] is True
    assert data["status"] == "ok"
    assert data["confidence"] == 100
    assert "{{amount}}" in data["tokens"]


def test_check_endpoint_flags_dropped_placeholder_and_glossary():
    resp = client.post(
        "/api/check",
        json={
            "lang": "hi",
            "source_text": "Pay ₹{{amount}} via UPI",
            "translation": "यूपीआई से भुगतान करें",
            "glossary": ["UPI"],
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["ok"] is False
    assert data["status"] == "flagged"
    failed_names = {c["name"] for c in data["checks"] if not c["ok"]}
    assert "placeholders_ok" in failed_names
    assert "glossary_kept" in failed_names


def test_check_endpoint_flags_broken_icu_and_warns_too_long():
    resp_icu = client.post(
        "/api/check",
        json={
            "lang": "hi",
            "source_text": "{count, plural, one{1 item} other{{count} items}}",
            "translation": "{count, बहुवचन, one{1 आइटम}",
            "glossary": [],
        },
    )
    assert resp_icu.status_code == 200
    d_icu = resp_icu.json()
    assert d_icu["ok"] is False
    assert any(c["name"] == "icu_syntax" and not c["ok"] for c in d_icu["checks"])

    resp_len = client.post(
        "/api/check",
        json={
            "lang": "ta",
            "source_text": "Pay Now",
            "translation": "உடனடியாக பாதுகாப்பான முறையில் இப்போது பணம் செலுத்துங்கள்",
            "glossary": [],
            "max_len": 18,
        },
    )
    assert resp_len.status_code == 200
    d_len = resp_len.json()
    assert d_len["ok"] is True
    assert d_len["status"] == "warn"
    assert any(c["name"] == "too_long" and not c["ok"] for c in d_len["checks"])


def test_check_endpoint_rejects_unsupported_language():
    resp = client.post(
        "/api/check",
        json={"lang": "xx", "source_text": "Hello", "translation": "Hola"},
    )
    assert resp.status_code == 422
