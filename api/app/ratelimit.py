import time
from collections import defaultdict, deque


class RateLimiter:
    def __init__(self) -> None:
        self._ip_hits: dict[str, deque[float]] = defaultdict(deque)
        self._global_hits: dict[str, deque[float]] = defaultdict(deque)

    def check_ip(self, ip: str, per_min: int = 60, per_hour: int = 600) -> bool:
        now = time.monotonic()
        q = self._ip_hits[ip]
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
        q = self._global_hits[key]
        while q and now - q[0] > 3600:
            q.popleft()
        if len(q) >= per_hour:
            return False
        q.append(now)
        return True


rate_limiter = RateLimiter()
