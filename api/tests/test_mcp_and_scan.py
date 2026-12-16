import json

from fastapi.testclient import TestClient

from app.main import app
from bhashakit.cli import main
from bhashakit.mcp_server import handle_rpc_message
from bhashakit.pseudoloc import pseudolocalize
from bhashakit.scan_jsx import scan_jsx_source
from bhashakit.tm import init_tm, lookup_tm_fuzzy, save_tm


def test_fuzzy_tm_prioritizes_human_verified(tmp_path, monkeypatch):
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{(tmp_path / 'fuzzy_tm.db').as_posix()}")
    import bhashakit.tm as tm_mod

    tm_mod._ENGINE = None
    tm_mod._ENGINE_URL = None
    init_tm()
    save_tm("hi", "button", "Save profile changes", "प्रोफ़ाइल बदलाव सहेजें", "human-verified", meaning_checked=True)
    save_tm("hi", "button", "Save account changes", "खाता सहेजें", "deepseek-v4-flash", meaning_checked=True)

    hits = lookup_tm_fuzzy("hi", ["Save settings changes"], min_sim=0.55, limit=3)
    assert len(hits) == 2
    assert hits[0]["en"] == "Save profile changes"
    assert hits[0]["t"] == "प्रोफ़ाइल बदलाव सहेजें"


def test_scan_jsx_and_cli_scan_code(tmp_path, capsys):
    tsx = tmp_path / "CheckoutCard.tsx"
    tsx.write_text(
        'export function CheckoutCard({ count }: { count: number }) {\n'
        '  const items: Array<string> = [];\n'
        '  return (\n'
        '    <div>\n'
        '      {/* Ignored comment */}\n'
        '      <h1>Express Checkout</h1>\n'
        '      <p>You have {count} items</p>\n'
        '      <input placeholder="Enter UPI ID" />\n'
        '      <button\n'
        '        type="button"\n'
        '      >\n'
        '        Pay Now\n'
        '      </button>\n'
        '    </div>\n'
        '  );\n'
        '}\n',
        encoding="utf-8",
    )
    res = scan_jsx_source(tsx.read_text(encoding="utf-8"), filename=tsx.name)
    assert res["count"] == 4
    vals = set(res["suggested_en_json"].values())
    assert {"Express Checkout", "You have {{count}} items", "Enter UPI ID", "Pay Now"} == vals

    client = TestClient(app)
    api_resp = client.post("/api/scan-code", json={"filename": "CheckoutCard.tsx", "content": tsx.read_text(encoding="utf-8")})
    assert api_resp.status_code == 200
    assert api_resp.json()["count"] == 4

    out_json = tmp_path / "suggested_en.json"
    assert main(["scan-code", str(tsx), "--out", str(out_json)]) == 0
    assert out_json.exists()
    assert main(["scan-code", str(tsx), "--strict"]) == 1


def test_pseudolocalize_preserves_placeholders_and_glossary(tmp_path):
    out = pseudolocalize("Pay ₹{{amount}} via UPI", expansion=0.35, glossary=["UPI"])
    assert "{{amount}}" in out
    assert "UPI" in out
    assert out.startswith("[!!") and out.endswith("!!]")

    en_file = tmp_path / "en.json"
    en_file.write_text(json.dumps({"cta": "Pay {{amount}} via UPI"}), encoding="utf-8")
    pseudo_out = tmp_path / "pseudo.json"
    assert main(["pseudoloc", str(en_file), "--out", str(pseudo_out)]) == 0
    data = json.loads(pseudo_out.read_text(encoding="utf-8"))
    assert "{{amount}}" in data["cta"] and "UPI" in data["cta"]


def test_mcp_server_protocol_and_tools(tmp_path, monkeypatch):
    monkeypatch.setenv("FAKE_LLM", "1")
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{(tmp_path / 'mcp_tm.db').as_posix()}")
    import bhashakit.tm as tm_mod

    tm_mod._ENGINE = None
    tm_mod._ENGINE_URL = None

    init_resp = handle_rpc_message({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}})
    assert init_resp["result"]["serverInfo"]["name"] == "bhashakit-mcp"

    list_resp = handle_rpc_message({"jsonrpc": "2.0", "id": 2, "method": "tools/list"})
    tool_names = {t["name"] for t in list_resp["result"]["tools"]}
    assert {"bhashakit_audit", "bhashakit_translate", "bhashakit_check", "bhashakit_scan_jsx", "bhashakit_tm_stats"} <= tool_names

    tr_resp = handle_rpc_message({
        "jsonrpc": "2.0",
        "id": 3,
        "method": "tools/call",
        "params": {
            "name": "bhashakit_translate",
            "arguments": {"lang": "hi", "strings": {"cta": "Pay {{amount}} via UPI"}, "glossary": ["UPI"], "consensus": True},
        },
    })
    assert tr_resp["result"]["isError"] is False
    tr_data = json.loads(tr_resp["result"]["content"][0]["text"])
    assert tr_data["model"].startswith("mbr:")
    assert "{{amount}}" in tr_data["results"][0]["translation"]

    scan_resp = handle_rpc_message({
        "jsonrpc": "2.0",
        "id": 4,
        "method": "tools/call",
        "params": {
            "name": "bhashakit_scan_jsx",
            "arguments": {"filename": "Login.tsx", "content": '<button>Sign in</button>'},
        },
    })
    scan_data = json.loads(scan_resp["result"]["content"][0]["text"])
    assert scan_data["count"] == 1
