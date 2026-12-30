"""Per-host request spacing shared by every crawl in this worker process (VO-05).

The crawler used to sleep `delay` before each fetch inside a 4-wide pool, so four requests left for the same site at once after
one delay, and two jobs on the same site ignored each other. `HostThrottle.reserve(host, interval)` hands out time slots instead:
each caller gets the next free slot for that host, `interval` seconds after the previous one, whichever job it belongs to.
Memory only (the worker scales to zero), bounded in size, thread-safe.
"""

from __future__ import annotations

import threading
import time

MAX_HOSTS = 512


class HostThrottle:
    def __init__(self, clock=time.monotonic):
        self._clock = clock
        self._next: dict[str, float] = {}
        self._lock = threading.Lock()

    def reserve(self, host: str, interval: float) -> float:
        """Seconds the caller must wait before it may request `host`. The slot is taken at once."""
        host = (host or "").lower()
        interval = max(0.0, float(interval))
        with self._lock:
            now = self._clock()
            if len(self._next) >= MAX_HOSTS:  # forget slots already in the past
                self._next = {h: t for h, t in self._next.items() if t > now}
            if len(self._next) >= MAX_HOSTS:  # still full of future slots: keep the latest half
                keep = sorted(self._next.items(), key=lambda kv: kv[1], reverse=True)[: MAX_HOSTS // 2]
                self._next = dict(keep)
            slot = max(now, self._next.get(host, 0.0))
            self._next[host] = slot + interval
            return slot - now


THROTTLE = HostThrottle()
