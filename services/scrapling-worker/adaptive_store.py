"""
Persistent adaptive element tracking for the discovery worker.

Scrapling can find an element again after a site redesign if it remembers what the element looked like. Its
built-in memory is a local SQLite file, which a Beam container loses on every scale-to-zero. This store keeps the
same data in Supabase (`scrapling_adaptive_elements`, one row per website + name) so it survives restarts.

How it is used, because extraction is synchronous and must not wait on a network call:
  1. `await load_store(website_url)` before extraction: one read, builds an in-memory store.
  2. Extraction reads and writes that in-memory store only (it is a Scrapling storage system).
  3. `flush_store(store)` after extraction: one background write of what changed.

Without Supabase configured the store still works for the length of one crawl and nothing is persisted.
Every database call swallows its own errors, so a slow or missing database never fails a crawl.
"""

from __future__ import annotations

import asyncio
import atexit
import json
import logging
import os
import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from typing import Any, Optional
from urllib.parse import urlparse

from scrapling.core.storage import StorageSystemMixin, _StorageTools

TABLE = "scrapling_adaptive_elements"
MAX_AGE_DAYS = 90
MAX_IDENTIFIERS_PER_HOST = 12
MAX_ELEMENT_BYTES = 20_000

_log = logging.getLogger("scrapling_worker.adaptive")
_WRITER = ThreadPoolExecutor(max_workers=1, thread_name_prefix="adaptive")
# Let a write that is already queued finish when the worker stops, instead of dropping it.
atexit.register(lambda: _WRITER.shutdown(wait=True, cancel_futures=False))


def host_key(website_url: str) -> str:
    """Rows are kept per website host (www. ignored), lower-case."""
    host = (urlparse(website_url).hostname or "").lower()
    return host[4:] if host.startswith("www.") else host


class SupabaseAdaptiveStorage(StorageSystemMixin):
    """A Scrapling storage system backed by a per-host dict that is loaded and flushed around extraction."""

    def __init__(self, url: Optional[str] = None, rows: Optional[dict[str, dict]] = None) -> None:
        super().__init__(url)
        self._lock = threading.Lock()
        self._data: dict[str, dict] = dict(rows or {})
        self._dirty: set[str] = set()
        self.host = host_key(url or "")

    # -- Scrapling's storage interface -------------------------------------------------------------------------
    def save(self, element: Any, identifier: str) -> None:
        data = _StorageTools.element_to_dict(element)
        if len(json.dumps(data, default=str)) > MAX_ELEMENT_BYTES:
            return
        with self._lock:
            if identifier not in self._data and len(self._data) >= MAX_IDENTIFIERS_PER_HOST:
                return  # a host only gets a few remembered elements
            self._data[identifier] = data
            self._dirty.add(identifier)

    def retrieve(self, identifier: str) -> Optional[dict]:
        with self._lock:
            return self._data.get(identifier)

    # -- the bits the worker uses ------------------------------------------------------------------------------
    def dirty_rows(self) -> dict[str, dict]:
        with self._lock:
            return {k: self._data[k] for k in self._dirty if k in self._data}

    def clear_dirty(self) -> None:
        with self._lock:
            self._dirty.clear()


def _client() -> Optional[Any]:
    """The Supabase client durable_checkpoint already manages, or None when not configured."""
    try:
        import durable_checkpoint as dc

        return dc._client()
    except Exception as exc:
        _log.warning("adaptive store: database client unavailable (%s)", type(exc).__name__)
        return None


def _read_rows(host: str) -> dict[str, dict]:
    client = _client()
    if client is None or not host:
        return {}
    try:
        cutoff = (datetime.now(timezone.utc) - timedelta(days=MAX_AGE_DAYS)).isoformat()
        res = (client.table(TABLE).select("identifier,element_data").eq("host", host)
               .gte("updated_at", cutoff).limit(MAX_IDENTIFIERS_PER_HOST).execute())
        return {r["identifier"]: r["element_data"] for r in (res.data or []) if isinstance(r.get("element_data"), dict)}
    except Exception as exc:
        _log.warning("adaptive store: read failed for %s (%s)", host, type(exc).__name__)
        return {}


def _write_rows(host: str, rows: dict[str, dict]) -> None:
    client = _client()
    if client is None or not host or not rows:
        return
    try:
        now = datetime.now(timezone.utc)
        client.table(TABLE).upsert(
            [{"host": host, "identifier": k, "element_data": v, "updated_at": now.isoformat()} for k, v in rows.items()],
            on_conflict="host,identifier",
        ).execute()
        # Keep the table small: drop anything nobody has refreshed in MAX_AGE_DAYS.
        client.table(TABLE).delete().lt("updated_at", (now - timedelta(days=MAX_AGE_DAYS)).isoformat()).execute()
    except Exception as exc:
        _log.warning("adaptive store: write failed for %s (%s)", host, type(exc).__name__)


async def load_store(website_url: str) -> SupabaseAdaptiveStorage:
    """The store for a website, loaded off the event loop. Always returns a usable store."""
    host = host_key(website_url)
    rows = await asyncio.to_thread(_read_rows, host) if os.environ.get("SUPABASE_URL") else {}
    return SupabaseAdaptiveStorage(f"https://{host}/" if host else None, rows)


def flush_store(store: Optional[SupabaseAdaptiveStorage]) -> None:
    """Write what changed during extraction on the background thread. Returns at once."""
    if store is None:
        return
    rows = store.dirty_rows()
    if not rows:
        return
    store.clear_dirty()
    try:
        _WRITER.submit(_write_rows, store.host, rows)
    except Exception as exc:
        # The worker is shutting down: the elements stay in memory for this crawl but will not be remembered.
        _log.warning("adaptive store: flush not queued for %s (%s)", store.host, type(exc).__name__)
