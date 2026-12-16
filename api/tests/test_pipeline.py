import pytest
from bhashakit import pipeline
from bhashakit.llm import LLMUnavailable
from bhashakit.units import Unit


def test_pipeline_fakellm_batch_and_tm(monkeypatch, tmp_path):
    monkeypatch.setenv("FAKE_LLM", "1")
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{(tmp_path / 'tm.db').as_posix()}")

    units = [
        Unit(key=f"item_{i}", path=[f"item_{i}"], text=f"Item number {i} {{{{n}}}}", context="text")
        for i in range(25)
    ]
    res1 = pipeline.translate_batch(units, "ta", glossary=["UPI"], use_tm=True)
    assert len(res1["results"]) == 25
    assert all(r["status"] == "ok" for r in res1["results"])

    res2 = pipeline.translate_batch(units, "ta", glossary=["UPI"], use_tm=True)
    assert all(r["status"] == "cached" for r in res2["results"])


def test_pipeline_failonce_retries(monkeypatch, tmp_path):
    monkeypatch.setenv("FAKE_LLM", "1")
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{(tmp_path / 'tm2.db').as_posix()}")

    u = Unit(key="k1", path=["k1"], text="FAILONCE Pay {{amt}} via UPI", context="button")
    res = pipeline.translate_batch([u], "hi", glossary=["UPI"], use_tm=False)
    r = res["results"][0]
    assert r["status"] == "fixed"
    assert r["attempts"] == 2
    assert "{{amt}}" in r["translation"]
    assert "UPI" in r["translation"]


def test_pipeline_llm_down_fallback_and_unavailable(monkeypatch, tmp_path):
    monkeypatch.setenv("FAKE_LLM", "0")
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{(tmp_path / 'tm3.db').as_posix()}")

    calls = []

    def fake_call_chat(messages, model, n_items=1):
        calls.append(model)
        raise LLMUnavailable("down")

    monkeypatch.setattr(pipeline, "call_chat", fake_call_chat)
    monkeypatch.setattr(
        pipeline,
        "check_meaning_batch",
        lambda items, lang, model_override=None: (
            {it["id"]: {"reads_as": it["en"], "verdict": "same", "reason": "ok", "checked": True, "model": "mock"} for it in items},
            {"prompt_tokens": 0, "completion_tokens": 0},
        ),
    )
    u = Unit(key="k1", path=["k1"], text="Save changes", context="button")
    with pytest.raises(LLMUnavailable):
        pipeline.translate_batch([u], "ta", glossary=[], use_tm=False)
    assert len(calls) == 2


def test_pipeline_fallback_succeeds_when_primary_fails(monkeypatch, tmp_path):
    monkeypatch.setenv("FAKE_LLM", "0")
    monkeypatch.setenv("MODEL_PRIMARY", "qwen3.5-397b")
    monkeypatch.setenv("MODEL_FALLBACK", "deepseek-v4-flash")
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{(tmp_path / 'tm4.db').as_posix()}")

    seen_models = []

    def fake_call_chat(messages, model, n_items=1):
        seen_models.append(model)
        if model == "qwen3.5-397b":
            raise LLMUnavailable("primary timeout")
        return '{"items":[{"id":"u0","t":"மாற்றங்களைச் சேமி"}]}', {"prompt_tokens": 10, "completion_tokens": 5}

    monkeypatch.setattr(pipeline, "call_chat", fake_call_chat)
    monkeypatch.setattr(
        pipeline,
        "check_meaning_batch",
        lambda items, lang, model_override=None: (
            {it["id"]: {"reads_as": it["en"], "verdict": "same", "reason": "ok", "checked": True, "model": "mock"} for it in items},
            {"prompt_tokens": 0, "completion_tokens": 0},
        ),
    )
    u = Unit(key="k1", path=["k1"], text="Save changes", context="button")
    res = pipeline.translate_batch([u], "ta", glossary=[], use_tm=False)
    assert seen_models == ["qwen3.5-397b", "deepseek-v4-flash"]
    assert res["results"][0]["source"] == "fallback"
    assert res["results"][0]["model"] == "deepseek-v4-flash"
    assert res["results"][0]["translation"] == "மாற்றங்களைச் சேமி"


def test_call_chat_routes_stack_models_via_responses(monkeypatch):
    from types import SimpleNamespace
    from bhashakit import llm

    captured = {}

    class DummyResponses:
        def create(self, **kwargs):
            captured.update(kwargs)
            return SimpleNamespace(
                output_text='{"items":[{"id":"u0","t":"सेव करें"}]}',
                usage=SimpleNamespace(input_tokens=42, output_tokens=11),
            )

    monkeypatch.setattr(llm, "_get_adaption_client", lambda: SimpleNamespace(responses=DummyResponses()))
    text, usage = llm.call_chat(
        [
            {"role": "system", "content": "SYS_RULE"},
            {"role": "user", "content": "USER_MSG"},
        ],
        model="stack/bhashakit-indic-ui",
        n_items=2,
    )
    assert '"सेव करें"' in text
    assert usage == {"prompt_tokens": 42, "completion_tokens": 11}
    assert captured["model"] == "stack/bhashakit-indic-ui"
    assert captured["instructions"] == "SYS_RULE"
    assert captured["agentic_memory"] is True
    assert captured["self_improvement"] is True


def test_consensus_mbr_selects_agreed_candidate(monkeypatch, tmp_path):
    from bhashakit.consensus import select_mbr_candidate

    # Two close Hindi translations + 1 outlier -> MBR picks one of the agreed ones
    cands = ["रद्द करें", "रद्द कीजिए", "कुछ और बिल्कुल अलग"]
    win = select_mbr_candidate(cands)
    assert win in (0, 1)

    monkeypatch.setenv("FAKE_LLM", "0")
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{(tmp_path / 'tm_mbr.db').as_posix()}")

    def fake_call_chat(messages, model, n_items=1):
        if model == "m1":
            return '{"items":[{"id":"u0","t":"फ़ाइल सहेजें"}]}', {"prompt_tokens": 5, "completion_tokens": 5}
        if model == "m2":
            return '{"items":[{"id":"u0","t":"फ़ाइल सहेजें।"}]}', {"prompt_tokens": 5, "completion_tokens": 5}
        return '{"items":[{"id":"u0","t":"संपूर्ण अलग अनुवाद"}]}', {"prompt_tokens": 5, "completion_tokens": 5}

    monkeypatch.setattr(pipeline, "call_chat", fake_call_chat)
    monkeypatch.setattr(
        pipeline,
        "check_meaning_batch",
        lambda items, lang, model_override=None: (
            {it["id"]: {"reads_as": it["en"], "verdict": "same", "reason": "ok", "checked": True, "model": "mock"} for it in items},
            {"prompt_tokens": 0, "completion_tokens": 0},
        ),
    )
    u = Unit(key="save_file", path=["save_file"], text="Save file", context="button")
    res = pipeline.translate_batch_consensus([u], "hi", glossary=[], models=("m1", "m2", "m3"), use_tm=False)
    assert res["results"][0]["translation"] in ("फ़ाइल सहेजें", "फ़ाइल सहेजें।")
    assert res["results"][0]["model"].startswith("mbr:")
    assert res["usage"]["prompt_tokens"] == 15
