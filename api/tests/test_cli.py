import json
from pathlib import Path

from bhashakit.cli import main


def test_cli_audit_check_and_translate(tmp_path, monkeypatch, capsys):
    monkeypatch.setenv("FAKE_LLM", "1")
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{(tmp_path / 'cli_tm.db').as_posix()}")

    en_file = tmp_path / "en.json"
    en_file.write_text(
        json.dumps({"save": "Save {{name}}", "cancel": "Cancel"}, ensure_ascii=False),
        encoding="utf-8",
    )

    assert main(["audit", str(en_file)]) == 0
    out_audit = capsys.readouterr().out
    assert "i18n Readiness Score:" in out_audit

    out_dir = tmp_path / "locales"
    assert main(["translate", str(en_file), "--lang", "hi", "--out", str(out_dir)]) == 0
    hi_file = out_dir / "hi.json"
    assert hi_file.exists()

    assert main(["check", str(en_file), str(hi_file), "--lang", "hi"]) == 0

    broken_file = tmp_path / "hi_bad.json"
    broken_file.write_text(
        json.dumps({"save": "सहेजें", "cancel": "रद्द करें"}, ensure_ascii=False),
        encoding="utf-8",
    )
    assert main(["check", str(en_file), str(broken_file), "--lang", "hi"]) == 1

    cfg_path = tmp_path / "bhashakit.config.json"
    sync_out = tmp_path / "synced"
    assert main(["init", str(en_file), "--lang", "hi,ta", "--out", str(sync_out), "--config", str(cfg_path), "--ci"]) == 0
    assert cfg_path.exists()
    wf_file = tmp_path / ".github" / "workflows" / "bhashakit-check.yml"
    assert wf_file.exists()
    wf_text = wf_file.read_text(encoding="utf-8")
    assert "uses: car-ui/bhashakit@main" in wf_text
    assert "pull_request:" in wf_text
    assert "pull_request_target" not in wf_text
    assert "api/requirements.txt" not in wf_text
    assert main(["sync", "--config", str(cfg_path)]) == 0
    assert (sync_out / "hi.json").exists()
    assert (sync_out / "ta.json").exists()
    assert (tmp_path / ".bhashakit-lock.json").exists()

    # Diff-aware incremental sync: unchanged keys are reused, only new key is translated
    en_file.write_text(
        json.dumps({"save": "Save {{name}}", "cancel": "Cancel", "retry": "Retry"}, ensure_ascii=False),
        encoding="utf-8",
    )
    capsys.readouterr()
    assert main(["sync", "--config", str(cfg_path)]) == 0
    sync_log = capsys.readouterr().out
    assert "reused 2, ok 1" in sync_log

    assert main(["doctor"]) == 0
    doc_out = capsys.readouterr().out
    assert "Few-shot BM25 index:" in doc_out
    assert "arb (Flutter)" in doc_out
