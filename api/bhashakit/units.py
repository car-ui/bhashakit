from dataclasses import dataclass
from typing import Any


@dataclass
class Unit:
    key: str
    path: list[Any]
    text: str
    context: str
    max_len: int | None = None
    icu: dict[str, Any] | None = None
