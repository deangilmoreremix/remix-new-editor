"""Finished discovery results, kept so the same site read the same way is not fetched again (VO-05).

`cache_reuse` was part of the request and `cache_hit` part of the response, but nothing stored a result. Now a finished, error-free
result is kept in memory and, when Supabase is configured, in the existing `scrapling_crawl_checkpoints` table under the job id
`cache:<hash>` (no new table; the row carries `result_cache` in its payload). A request with the same crawl key
(app.crawl_key: start page, depth, page budget, asset budget, categories, sections) reads it back until it is older than
SCRAPLING_RESULT_CACHE_TTL_SECONDS (default 6 hours; 0 turns the cache off). Only facts the site published are stored, as they were
returned; a hit says `cache_hit: true` and `cached_at`, so a caller can show how old it is. Nothing is cached for a failed, blocked
or time-limited crawl.
"""

from __future__ import annotations

import hashlib
import os
import time
from datetime import datetime, timezone
from typing import Optional

import durable_checkpoint

DEFAULT_TTL_SECONDS = 6 * 3600
MAX_MEMORY_ENTRIES = 32
_MEMORY: dict[str, tuple[float, dict]] = {}


def ttl_seconds() -> float:
    try:
        return max(0.0, float(os.environ.get("SCRAPLING_RESULT_CACHE_TTL_SECONDS", DEFAULT_TTL_SECONDS)))
    except ValueError:
        return float(DEFAULT_TTL_SECONDS)


def cache_id(key: tuple) -> str:
    return "cache:" + hashlib.sha256(repr(key).encode("utf-8")).hexdigest()[:40]


def _fresh(stored_at: float) -> bool:
    return time.time() - stored_at <= ttl_seconds()


def cacheable(result: dict | None) -> bool:
    return bool(result) and result.get("status") == "complete" and not result.get("error") and not result.get("blocked_reason")


def get(key: tuple) -> Optional[dict]:
    """A stored result for this crawl key that is still fresh, as a dict with cache_hit and cached_at set; None otherwise."""
    if ttl_seconds() <= 0:
        return None
    cid = cache_id(key)
    entry = _MEMORY.get(cid)
    if entry and _fresh(entry[0]):
        return _as_hit(entry[1], entry[0])
    record = durable_checkpoint.load_checkpoint(cid)
    if isinstance(record, dict) and isinstance(record.get("result_cache"), dict):
        stored_at = float(record.get("cached_at_epoch") or 0)
        if stored_at and _fresh(stored_at):
            _remember(cid, stored_at, record["result_cache"])
            return _as_hit(record["result_cache"], stored_at)
    return None


def put(key: tuple, website_url: str, result: dict) -> None:
    if ttl_seconds() <= 0 or not cacheable(result):
        return
    cid = cache_id(key)
    now = time.time()
    _remember(cid, now, result)
    durable_checkpoint.save_checkpoint(cid, {"website_url": website_url, "result_cache": result, "cached_at_epoch": now})


def _remember(cid: str, stored_at: float, result: dict) -> None:
    if len(_MEMORY) >= MAX_MEMORY_ENTRIES and cid not in _MEMORY:
        _MEMORY.pop(min(_MEMORY, key=lambda k: _MEMORY[k][0]), None)
    _MEMORY[cid] = (stored_at, result)


def _as_hit(result: dict, stored_at: float) -> dict:
    return {**result, "cache_hit": True, "cached_at": datetime.fromtimestamp(stored_at, timezone.utc).isoformat()}


def clear() -> None:
    _MEMORY.clear()
