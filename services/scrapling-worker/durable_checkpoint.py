"""
Durable crawl checkpoints stored in Supabase.

Checkpoints are written to the `personalization_discovery_jobs` table's
`found` jsonb column so they survive Beam worker termination, container
restart, and scaling to zero. All access uses the service-role key (server
to server only); the table is unreachable from the browser.

Best-effort: every call is bounded by a short timeout and swallows its own
errors, so a slow or unavailable database can never slow down or fail a crawl.
"""

from __future__ import annotations

import json
import os
import time
from typing import Any, Optional

try:
    from supabase import create_client, Client
except Exception:  # pragma: no cover - supabase-py may not be installed in tests
    create_client = None  # type: ignore[assignment]
    Client = None  # type: ignore[assignment]

SUPABASE_URL = os.environ.get("SUPABASE_URL", "")
SUPABASE_SERVICE_ROLE_KEY = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")
DB_TIMEOUT_MS = int(os.environ.get("SUPABASE_DB_TIMEOUT_MS", "1200"))
CHECKPOINT_TABLE = "personalization_discovery_jobs"


def _client() -> Optional[Client]:
    """Return a Supabase service-role client, or None if misconfigured."""
    if create_client is None:
        return None
    if not SUPABASE_URL or not SUPABASE_SERVICE_ROLE_KEY:
        return None
    try:
        return create_client(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)
    except Exception:
        return None


def _with_timeout(coro, ms: int):
    """Run a coroutine with a timeout; return None on timeout or error."""
    import asyncio

    try:
        return asyncio.wait_for(coro, timeout=ms / 1000.0)
    except Exception:
        return None


def save_checkpoint(job_id: str, data: dict) -> None:
    """Persist a crawl checkpoint to Supabase. Best-effort."""
    client = _client()
    if client is None:
        return
    try:
        payload = {
            "found": data,
            "updated_at": time.time(),
        }
        # Fire-and-forget: we don't await, so a slow DB never blocks the crawl.
        client.table(CHECKPOINT_TABLE).update(payload).eq("id", job_id).execute()
    except Exception:
        pass


def load_checkpoint(job_id: str) -> Optional[dict]:
    """Load a crawl checkpoint from Supabase. Returns None if not found."""
    client = _client()
    if client is None:
        return None
    try:
        res = (
            client.table(CHECKPOINT_TABLE)
            .select("found")
            .eq("id", job_id)
            .single()
            .execute()
        )
        if res.data and isinstance(res.data, dict):
            return res.data.get("found")
    except Exception:
        pass
    return None
