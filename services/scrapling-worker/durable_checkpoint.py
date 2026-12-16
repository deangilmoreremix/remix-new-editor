"""
Durable crawl checkpoints stored in Supabase.

Checkpoints go to their own table, `scrapling_crawl_checkpoints` (one row per worker job id), so they survive a
Beam container restart or scale-to-zero. The worker's job ids are not rows of `personalization_discovery_jobs`
(that table has two incompatible definitions in the migrations and is keyed by the Netlify job id), so this table
is separate and its shape is fixed by supabase/migrations/20261210000000_scrapling_crawl_checkpoints.sql.

All access uses the service-role key (server to server only). Best-effort: every call swallows its own errors and
writes run on a background thread, so a slow or unavailable database can never slow down or fail a crawl.
"""

from __future__ import annotations

import os
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from typing import Any, Optional

try:
    from supabase import create_client
except Exception:  # pragma: no cover - supabase-py may not be installed in tests
    create_client = None  # type: ignore[assignment]

CHECKPOINT_TABLE = "scrapling_crawl_checkpoints"

# One writer thread keeps checkpoint writes in order and off the crawl's event loop.
_WRITER = ThreadPoolExecutor(max_workers=1, thread_name_prefix="checkpoint")
_client_cache: Any = None


def _client() -> Optional[Any]:
    """A Supabase service-role client, or None when not configured."""
    global _client_cache
    if create_client is None:
        return None
    url = os.environ.get("SUPABASE_URL", "")
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")
    if not url or not key:
        return None
    if _client_cache is None:
        try:
            from supabase.lib.client_options import ClientOptions

            # A database that stops answering must not hold the single writer thread (or a crawl) forever.
            _client_cache = create_client(url, key, options=ClientOptions(postgrest_client_timeout=10))
        except Exception:
            return None
    return _client_cache


def is_configured() -> bool:
    return _client() is not None


def _write(job_id: str, data: dict) -> None:
    client = _client()
    if client is None:
        return
    try:
        client.table(CHECKPOINT_TABLE).upsert(
            {
                "job_id": job_id,
                "website_url": str(data.get("website_url", ""))[:2048],
                "payload": data,
                "updated_at": datetime.now(timezone.utc).isoformat(),
            },
            on_conflict="job_id",
        ).execute()
    except Exception:
        pass


def save_checkpoint(job_id: str, data: dict) -> None:
    """Persist a crawl checkpoint. Returns at once; the write happens on the background thread."""
    if not job_id or _client() is None:
        return
    try:
        _WRITER.submit(_write, job_id, data)
    except Exception:
        pass


def load_checkpoint(job_id: str) -> Optional[dict]:
    """The stored checkpoint for a job id, or None when there is none."""
    client = _client()
    if client is None or not job_id:
        return None
    try:
        res = client.table(CHECKPOINT_TABLE).select("payload").eq("job_id", job_id).limit(1).execute()
        rows = res.data or []
        if rows and isinstance(rows[0].get("payload"), dict):
            return rows[0]["payload"]
    except Exception:
        pass
    return None
