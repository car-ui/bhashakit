import hashlib
import logging
import os
import tempfile
from datetime import datetime, timezone
from difflib import SequenceMatcher
from pathlib import Path

from sqlalchemy import Column, DateTime, MetaData, String, Table, Text, create_engine, func, select
from sqlalchemy.engine import Engine

logger = logging.getLogger(__name__)

metadata = MetaData()

tm_table = Table(
    "tm",
    metadata,
    Column("id", String(64), primary_key=True),
    Column("lang", String(16), nullable=False),
    Column("ctx", String(32), nullable=False),
    Column("src_masked", Text, nullable=False),
    Column("tgt_masked", Text, nullable=False),
    Column("model", String(128), nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False),
)

_ENGINE: Engine | None = None
_ENGINE_URL: str | None = None


def resolve_database_url() -> str:
    url = os.getenv("DATABASE_URL", "").strip()
    if not url:
        default_db = Path(tempfile.gettempdir()) / "bhashakit.db"
        return f"sqlite:///{default_db.as_posix()}"
    if url.startswith("postgres://"):
        return "postgresql+psycopg://" + url[len("postgres://") :]
    if url.startswith("postgresql://"):
        return "postgresql+psycopg://" + url[len("postgresql://") :]
    return url


def get_engine() -> Engine:
    global _ENGINE, _ENGINE_URL
    url = resolve_database_url()
    if _ENGINE is None or _ENGINE_URL != url:
        _ENGINE = create_engine(url, future=True)
        _ENGINE_URL = url
        metadata.create_all(_ENGINE)
    return _ENGINE


def init_tm() -> None:
    try:
        get_engine()
    except Exception as exc:
        logger.warning("TM init failed: %s", exc)


def make_tm_id(lang: str, ctx: str, src_masked: str) -> str:
    payload = f"{lang}\x1f{ctx}\x1f{src_masked}".encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


def lookup_tm(lang: str, ctx: str, src_masked: str) -> tuple[str, str] | None:
    try:
        engine = get_engine()
        key_id = make_tm_id(lang, ctx, src_masked)
        with engine.connect() as conn:
            row = conn.execute(
                select(tm_table.c.tgt_masked, tm_table.c.model).where(tm_table.c.id == key_id)
            ).first()
            if row is not None:
                return str(row[0]), str(row[1])
    except Exception as exc:
        logger.warning("TM lookup failed: %s", exc)
    return None


def save_tm(lang: str, ctx: str, src_masked: str, tgt_masked: str, model: str) -> None:
    try:
        engine = get_engine()
        key_id = make_tm_id(lang, ctx, src_masked)
        now = datetime.now(timezone.utc)
        with engine.begin() as conn:
            existing = conn.execute(select(tm_table.c.id).where(tm_table.c.id == key_id)).first()
            if existing is None:
                conn.execute(
                    tm_table.insert().values(
                        id=key_id,
                        lang=lang,
                        ctx=ctx,
                        src_masked=src_masked,
                        tgt_masked=tgt_masked,
                        model=model,
                        created_at=now,
                    )
                )
            else:
                conn.execute(
                    tm_table.update()
                    .where(tm_table.c.id == key_id)
                    .values(tgt_masked=tgt_masked, model=model, created_at=now)
                )
    except Exception as exc:
        logger.warning("TM save failed: %s", exc)


def get_tm_stats() -> dict[str, object]:
    """Return total and per-language Translation Memory entry counts."""
    try:
        engine = get_engine()
        with engine.connect() as conn:
            rows = conn.execute(
                select(tm_table.c.lang, func.count(tm_table.c.id)).group_by(tm_table.c.lang)
            ).all()
            by_lang = {str(r[0]): int(r[1]) for r in rows}
            return {"total": sum(by_lang.values()), "by_language": by_lang}
    except Exception as exc:
        logger.warning("TM stats failed: %s", exc)
        return {"total": 0, "by_language": {}}


def lookup_tm_fuzzy(
    lang: str,
    query_texts: list[str],
    min_sim: float = 0.65,
    limit: int = 4,
) -> list[dict[str, str]]:
    """Retrieve fuzzy Translation Memory matches (prioritizing human-verified edits)."""
    cleaned_queries = [q.strip().casefold() for q in query_texts if q and q.strip()]
    if not cleaned_queries:
        return []
    try:
        engine = get_engine()
        with engine.connect() as conn:
            rows = conn.execute(
                select(tm_table.c.src_masked, tm_table.c.tgt_masked, tm_table.c.model)
                .where(tm_table.c.lang == lang)
                .limit(500)
            ).all()
    except Exception as exc:
        logger.warning("TM fuzzy lookup failed: %s", exc)
        return []

    scored: list[tuple[float, str, str]] = []
    seen: set[str] = set()
    for src_m, tgt_m, model in rows:
        src_str = str(src_m).strip()
        tgt_str = str(tgt_m).strip()
        src_cf = src_str.casefold()
        if not src_str or not tgt_str or src_cf in seen or src_cf in cleaned_queries:
            continue
        best_sim = max(SequenceMatcher(None, q, src_cf).ratio() for q in cleaned_queries)
        if best_sim >= min_sim:
            boost = 0.15 if str(model) == "human-verified" else 0.0
            scored.append((best_sim + boost, src_str, tgt_str))
            seen.add(src_cf)

    scored.sort(key=lambda item: item[0], reverse=True)
    return [{"en": s, "t": t} for _, s, t in scored[:limit]]
