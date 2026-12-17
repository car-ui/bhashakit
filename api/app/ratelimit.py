import logging
import os
import threading
import time
from collections import defaultdict, deque
from datetime import datetime, timezone

logger = logging.getLogger("bhashakit.ratelimit")


class RateLimiter:
    """Thread-safe sliding-window IP/global rate limiter and daily string budget guard."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._ip_hits: dict[str, deque[float]] = defaultdict(deque)
        self._global_hits: dict[str, deque[float]] = defaultdict(deque)
        self._daily_date = datetime.now(timezone.utc).date()
        self._daily_strings = 0

    def check_ip(self, ip: str, per_min: int = 60, per_hour: int = 600, bucket: str = "default") -> bool:
        now = time.monotonic()
        key = f"{bucket}:{ip}"
        with self._lock:
            q = self._ip_hits[key]
            while q and now - q[0] > 3600:
                q.popleft()
            if len(q) >= per_hour:
                return False
            min_count = sum(1 for ts in q if now - ts <= 60)
            if min_count >= per_min:
                return False
            q.append(now)
            return True

    def check_global(self, key: str, per_hour: int = 10) -> bool:
        now = time.monotonic()
        with self._lock:
            q = self._global_hits[key]
            while q and now - q[0] > 3600:
                q.popleft()
            if len(q) >= per_hour:
                return False
            q.append(now)
            return True

    def check_daily_strings(self, n_strings: int, max_daily: int | None = None) -> bool:
        today = datetime.now(timezone.utc).date()
        cap = max_daily if max_daily is not None else int(os.getenv("DAILY_STRING_CAP", "20000"))
        with self._lock:
            if today != self._daily_date:
                self._daily_date = today
                self._daily_strings = 0
            if cap > 0 and self._daily_strings + n_strings > cap:
                logger.warning("Daily string cap reached (%s/%s)", self._daily_strings, cap)
                return False
            self._daily_strings += n_strings
            current = self._daily_strings
        logger.info("Daily translated strings: %s/%s (%s)", current, cap, today.isoformat())
        return True

    def snapshot(self) -> dict[str, object]:
        today = datetime.now(timezone.utc).date()
        cap = int(os.getenv("DAILY_STRING_CAP", "20000"))
        with self._lock:
            used = self._daily_strings if today == self._daily_date else 0
            active_ips = len(self._ip_hits)
        return {
            "date": today.isoformat(),
            "daily_strings_used": used,
            "daily_string_cap": cap,
            "active_ips_tracked": active_ips,
        }


rate_limiter = RateLimiter()
