import json
import os
import re
import threading
from dataclasses import dataclass
from typing import Any

from .languages import get_language

_BAD_PARAMS_CACHE: dict[str, set[str]] = {}
_TOKEN_RE = re.compile(r"(\{(?:PH|QX)\d+\})")
_ADAPTION_LOCK = threading.Lock()
_ADAPTION_TELEMETRY: dict[str, Any] = {
    "chat_completions_calls": 0,
    "adaptive_stack_calls": 0,
    "prompt_tokens": 0,
    "completion_tokens": 0,
    "models": {},
}


def _record_adaption_call(surface: str, model: str, usage: dict[str, int]) -> None:
    with _ADAPTION_LOCK:
        if surface == "adaptive_stack":
            _ADAPTION_TELEMETRY["adaptive_stack_calls"] += 1
        else:
            _ADAPTION_TELEMETRY["chat_completions_calls"] += 1
        _ADAPTION_TELEMETRY["prompt_tokens"] += int(usage.get("prompt_tokens", 0) or 0)
        _ADAPTION_TELEMETRY["completion_tokens"] += int(usage.get("completion_tokens", 0) or 0)
        models = _ADAPTION_TELEMETRY["models"]
        models[model] = int(models.get(model, 0)) + 1


def get_adaption_telemetry() -> dict[str, Any]:
    with _ADAPTION_LOCK:
        return {
            "chat_completions_calls": _ADAPTION_TELEMETRY["chat_completions_calls"],
            "adaptive_stack_calls": _ADAPTION_TELEMETRY["adaptive_stack_calls"],
            "prompt_tokens": _ADAPTION_TELEMETRY["prompt_tokens"],
            "completion_tokens": _ADAPTION_TELEMETRY["completion_tokens"],
            "models": dict(_ADAPTION_TELEMETRY["models"]),
            "active_stacks": [
                "stack/bhashakit-indic-ui",
                "stack/bhashakit-meaning-guard",
            ],
        }


class LLMUnavailable(Exception):
    pass


@dataclass
class LLMResult:
    items: dict[str, str]
    usage: dict[str, int]
    model: str


def _parse_json_reply(raw: str) -> dict[str, str]:
    text = raw.strip()
    if text.startswith("```"):
        lines = text.splitlines()
        if lines and lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip().startswith("```"):
            lines = lines[:-1]
        text = "\n".join(lines).strip()
    start = text.find("{")
    end = text.rfind("}")
    if start == -1 or end == -1 or end < start:
        return {}
    try:
        data = json.loads(text[start : end + 1])
    except json.JSONDecodeError:
        return {}
    out: dict[str, str] = {}
    for entry in data.get("items", []):
        if isinstance(entry, dict) and "id" in entry and "t" in entry:
            out[str(entry["id"])] = str(entry["t"])
    return out


class FakeLLM:
    def __init__(self) -> None:
        self._failonce_seen: set[str] = set()

    def _transliterate(self, text: str, lang_code: str, glossary: set[str], drop_ph0: bool = False) -> str:
        lang = get_language(lang_code)
        parts = _TOKEN_RE.split(text)
        out: list[str] = []
        for part in parts:
            if _TOKEN_RE.fullmatch(part):
                if drop_ph0 and part in ("{PH0}", "{QX0}"):
                    continue
                out.append(part)
                continue
            words = re.split(r"(\b[A-Za-z0-9_]+\b)", part)
            for w in words:
                if w in glossary:
                    out.append(w)
                else:
                    chars = []
                    for ch in w:
                        if ch.isascii() and ch.isalpha():
                            chars.append(chr(lang.range_start + 0x15 + (ord(ch) % 20)))
                        else:
                            chars.append(ch)
                    out.append("".join(chars))
        return "".join(out)

    def translate_items(
        self,
        items: list[dict[str, str]],
        lang: str,
        glossary: list[str],
        model: str = "fake-llm",
    ) -> LLMResult:
        gset = set(glossary)
        out: dict[str, str] = {}
        for item in items:
            uid = item["id"]
            src = item["text"]
            drop_ph0 = False
            if "FAILONCE" in src and uid not in self._failonce_seen:
                self._failonce_seen.add(uid)
                drop_ph0 = True
            out[uid] = self._transliterate(src, lang, gset, drop_ph0=drop_ph0)
        return LLMResult(
            items=out,
            usage={"prompt_tokens": 10 * len(items), "completion_tokens": 10 * len(items)},
            model=model,
        )


_FAKE_SINGLETON = FakeLLM()
_CLIENT_SINGLETON: Any = None


def _get_adaption_client() -> Any:
    global _CLIENT_SINGLETON
    if _CLIENT_SINGLETON is None:
        from adaption import Adaption
        _CLIENT_SINGLETON = Adaption(timeout=45.0, max_retries=2)
    return _CLIENT_SINGLETON


def _call_stack(
    client: Any,
    messages: list[dict[str, str]],
    model: str,
    n_items: int,
    temperature: float = 0.2,
    max_tokens: int | None = None,
) -> tuple[str, dict[str, int]]:
    from adaption import APIConnectionError, BadRequestError, InternalServerError, RateLimitError

    sys_parts = [m["content"] for m in messages if m.get("role") == "system" and m.get("content")]
    conv = [{"role": m["role"], "content": m["content"]} for m in messages if m.get("role") != "system"]
    dataset_id = os.getenv("ADAPTION_RETRIEVAL_DATASET_ID", "c5ace86b-1cdb-448a-8414-c9f169310d81").strip()
    use_file_search = os.getenv("ADAPTION_STACK_FILE_SEARCH", "0") == "1" and bool(dataset_id)
    default_tokens = 1024 + 120 * n_items if use_file_search else 512 + 120 * n_items
    kwargs: dict[str, Any] = {
        "model": model,
        "input": conv or messages,
        "agentic_memory": True,
        "self_improvement": True,
        "temperature": temperature,
        "max_output_tokens": max_tokens if max_tokens is not None else default_tokens,
    }
    if use_file_search:
        kwargs["tools"] = [{"type": "file_search", "dataset_ids": [dataset_id], "search_mode": "hybrid"}]
        kwargs["max_tool_calls"] = 2
    if sys_parts:
        kwargs["instructions"] = "\n\n".join(sys_parts)

    try:
        resp = client.responses.create(**kwargs, timeout=180.0)
    except (BadRequestError, APIConnectionError, RateLimitError, InternalServerError, TimeoutError) as exc:
        raise LLMUnavailable(str(exc)) from exc

    content = getattr(resp, "output_text", "") or ""
    if not content:
        chunks: list[str] = []
        for item in getattr(resp, "output", []) or []:
            for block in getattr(item, "content", []) or []:
                txt = getattr(block, "text", None)
                if txt:
                    chunks.append(txt)
        content = "".join(chunks)

    usage_obj = getattr(resp, "usage", None)
    usage = {
        "prompt_tokens": getattr(usage_obj, "input_tokens", 0) or 0,
        "completion_tokens": getattr(usage_obj, "output_tokens", 0) or 0,
    }
    _record_adaption_call("adaptive_stack", model, usage)
    return content, usage


def call_chat(
    messages: list[dict[str, str]],
    model: str,
    n_items: int = 1,
    json_mode: bool = True,
    temperature: float = 0.2,
    max_tokens: int | None = None,
) -> tuple[str, dict[str, int]]:
    from adaption import APIConnectionError, BadRequestError, InternalServerError, RateLimitError

    client = _get_adaption_client()
    if model.startswith("stack/"):
        return _call_stack(client, messages, model, n_items, temperature=temperature, max_tokens=max_tokens)
    disabled = _BAD_PARAMS_CACHE.setdefault(model, set())
    kwargs: dict[str, Any] = {
        "model": model,
        "messages": messages,
        "temperature": temperature,
        "max_tokens": max_tokens if max_tokens is not None else 256 + 80 * n_items,
    }
    if json_mode and "response_format" not in disabled:
        kwargs["response_format"] = {"type": "json_object"}
    if "reasoning_effort" not in disabled:
        kwargs["reasoning_effort"] = "none"

    for _ in range(3):
        try:
            resp = client.chat.completions.create(**kwargs)
            content = resp.choices[0].message.content or ""
            usage_obj = getattr(resp, "usage", None)
            usage = {
                "prompt_tokens": getattr(usage_obj, "prompt_tokens", 0) or 0,
                "completion_tokens": getattr(usage_obj, "completion_tokens", 0) or 0,
            }
            _record_adaption_call("chat_completions", model, usage)
            return content, usage
        except BadRequestError as exc:
            msg = str(exc).lower()
            retried = False
            if "reasoning" in msg and "reasoning_effort" in kwargs:
                disabled.add("reasoning_effort")
                kwargs.pop("reasoning_effort", None)
                retried = True
            if "response_format" in msg and "response_format" in kwargs:
                disabled.add("response_format")
                kwargs.pop("response_format", None)
                retried = True
            if not retried:
                raise LLMUnavailable(str(exc)) from exc
        except (APIConnectionError, RateLimitError, InternalServerError, TimeoutError) as exc:
            raise LLMUnavailable(str(exc)) from exc
    raise LLMUnavailable("Exceeded parameter retries")


def is_fake_mode() -> bool:
    return os.getenv("FAKE_LLM", "0") == "1"


def get_fake_llm() -> FakeLLM:
    return _FAKE_SINGLETON
