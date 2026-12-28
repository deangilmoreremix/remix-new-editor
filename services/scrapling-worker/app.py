"""
Scrapling-powered Beam Cloud discovery worker.

HTTP entry point for on-demand website discovery. Scales to zero when idle.
CPU-only. No GPU.

Endpoints:
  POST /discover          - Start a discovery job
  GET  /discover/status   - Poll job status
  POST /discover/cancel   - Cancel a running job
  GET  /health            - Health check
"""

from __future__ import annotations

import asyncio
from urllib.parse import urlparse
import time
import uuid
from typing import Optional

import hmac
import os

from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel
from fastapi.responses import JSONResponse

from schemas import (
    DiscoverAssetsRequest,
    DiscoveryResponse,
    JobStatusResponse,
    DiscoveredAsset,
    BusinessProfile,
    BrandProfile,
    JobUsage,
)
from crawler import ScraplingCrawler, CrawlConfig, CrawlResult
from security import SSRFError, validate_url
import durable_checkpoint
import result_cache

# What is deployed. WORKER_VERSION changes when the worker's contract changes; the build id comes from the deploy
# (`--env WORKER_BUILD_SHA=$(git rev-parse HEAD)`), so a later check can tell which commit is actually running.
WORKER_VERSION = "2026.12.28"
# What this worker returns beyond the first version. A client or a deploy check can look for these to know it is current.
WORKER_FEATURES = ("usage", "job_usage", "microdata_facts", "compute_budget", "faqs", "events", "rating_summary", "asset_subtype", "catalog_detail", "adaptive_elements", "concurrency_gate", "job_time_limit", "product_benefits", "history", "background_color", "offer_season", "item_videos", "people", "page_dedup", "gallery_subtypes", "offer_items", "faq_markup", "business_category", "catalog_options", "buy_book_links", "asset_ranking", "secondary_color", "tagline", "offer_terms", "cta_detail", "selling_reasons", "meta_summary", "filename_kinds", "site_signals", "challenge_detection", "unanswered_questions", "provenance", "result_cache", "host_throttle", "progress_state", "browser_limit")


def _stamp() -> dict:
    """The build stamp written at deploy time (stamp_build.sh) next to this file, if there is one."""
    try:
        import json
        from pathlib import Path
        data = json.loads((Path(__file__).parent / "build_info.json").read_text())
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def build_info() -> dict:
    """Version, build id and features. Contains no secret and nothing about any user."""
    stamp = _stamp()
    sha = os.environ.get("WORKER_BUILD_SHA") or stamp.get("sha") or ""
    return {
        "version": WORKER_VERSION,
        "build_sha": str(sha)[:40] or None,
        "built_at": os.environ.get("WORKER_BUILT_AT") or stamp.get("at") or None,
        "features": list(WORKER_FEATURES),
    }


app = FastAPI(title="SmartVideo Personalization Discovery", version=WORKER_VERSION)

# In-memory job store (persisted via checkpoints on disk). In production this
# would be backed by Redis/Supabase; checkpoints survive worker restarts.
JOBS: dict[str, dict] = {}
CRAWLERS: dict[str, ScraplingCrawler] = {}
# A second request for the same site with the same settings, while the first is still running, reads the first one's crawl
# instead of fetching the site again. INFLIGHT maps that request's key to the job doing the work; ALIASES maps the second
# request's job id to it.
INFLIGHT: dict[tuple, str] = {}
ALIASES: dict[str, str] = {}
# Requests that started a crawl, were then cancelled by their requester, while another request still shares it. The crawl keeps
# running for the others; this requester sees it as cancelled and the crawl stops once the last one still using it cancels too.
DETACHED: set[str] = set()

CHECKPOINT_DIR = "/tmp/scrapling_checkpoints"

# How many crawls may run at once on this worker. Past it a new job is refused with 503 + Retry-After instead of
# slowing every crawl down; the caller (the Netlify routes and the bulk drainer) already retries. Each crawl is
# CPU-light but holds a browser page when JS rendering is on, so keep it modest. Not benchmarked: tune on real runs.
DEFAULT_MAX_CONCURRENT_JOBS = 3
RETRY_AFTER_SECONDS = 15


def max_concurrent_jobs() -> int:
    try:
        return max(1, int(os.environ.get("SCRAPLING_MAX_CONCURRENT_JOBS", DEFAULT_MAX_CONCURRENT_JOBS)))
    except ValueError:
        return DEFAULT_MAX_CONCURRENT_JOBS


# Longest a single crawl may run. Past it the crawl is stopped and whatever was found so far is kept. A cost guard,
# not a measured limit: tune it on real runs.
DEFAULT_MAX_JOB_SECONDS = 300


def max_job_seconds() -> float:
    try:
        return max(5.0, float(os.environ.get("SCRAPLING_MAX_JOB_SECONDS", DEFAULT_MAX_JOB_SECONDS)))
    except ValueError:
        return float(DEFAULT_MAX_JOB_SECONDS)


# What this worker process has spent since it started (it scales to zero, so this resets). The app's own billing and
# the Beam dashboard are the source of truth for money; this only shows the work done and the time held.
USAGE: dict[str, float] = {"jobs_started": 0, "jobs_finished": 0, "jobs_timed_out": 0, "pages_crawled": 0, "pages_fetched": 0, "bytes_fetched": 0, "busy_seconds": 0.0}


def _env_float(name: str) -> float:
    try:
        return max(0.0, float(os.environ.get(name, "0") or 0))
    except ValueError:
        return 0.0


def busy_seconds_now() -> float:
    """Time held by finished crawls plus the time the running ones have used so far."""
    running = sum(max(0.0, time.time() - float(j.get("created_at", time.time()))) for j in JOBS.values() if j.get("status") in ("pending", "running"))
    return float(USAGE["busy_seconds"]) + running


def budget_state() -> dict:
    """The compute cap, from SCRAPLING_BUSY_SECONDS_BUDGET (0 or unset = no cap). It guards against runaway use of this worker process;
    it resets when the worker scales to zero, so the app's own limits and the Beam dashboard stay the source of truth for money.
    A cost figure appears only when the operator sets SCRAPLING_COST_PER_BUSY_SECOND: no price is assumed."""
    budget = _env_float("SCRAPLING_BUSY_SECONDS_BUDGET")
    spent = busy_seconds_now()
    rate = _env_float("SCRAPLING_COST_PER_BUSY_SECOND")
    out: dict = {
        "busy_seconds_total": round(spent, 1),
        "budget_seconds": budget or None,
        "budget_remaining_seconds": round(max(0.0, budget - spent), 1) if budget else None,
        "budget_exhausted": bool(budget and spent >= budget),
    }
    if rate:
        out["estimated_cost"] = round(spent * rate, 4)
        out["cost_basis"] = "busy seconds x the rate this deployment was configured with; an estimate, not a bill"
    return out


# Pages read per depth: what is used when the caller gives none, and the most a caller may ask for. A number given is the whole page
# budget (it is never multiplied by the depth), so a person's limit on pages, compute and load on the site is honoured.
DEPTH_DEFAULT_PAGES = {"quick": 8, "deep": 24, "complete_profile": 40}
DEPTH_MAX_PAGES = {"quick": 50, "deep": 24, "complete_profile": 40}


def effective_max_pages(req: DiscoverAssetsRequest) -> int:
    if req.max_pages is None:
        return DEPTH_DEFAULT_PAGES[req.depth]
    return max(1, min(req.max_pages, DEPTH_MAX_PAGES[req.depth]))


def _entry_of(url: str) -> tuple:
    """The page a crawl starts from. The crawler reads this very URL first, so two different starting pages are two different crawls.
    Only the host's www prefix, its case, a trailing slash and a fragment are ignored."""
    u = urlparse(url)
    scheme = (u.scheme or "https").lower()
    host = (u.hostname or "").lower()
    host = host[4:] if host.startswith("www.") else host
    try:
        port = u.port
    except ValueError:
        port = None
    port = port or (443 if scheme == "https" else 80)
    return (scheme, host, port, u.path.rstrip("/") or "/", u.query)


def crawl_key(req: DiscoverAssetsRequest) -> tuple:
    """What makes two requests the same crawl: the same starting page on the same site (www ignored), read the same way."""
    return (_entry_of(str(req.website_url)), req.depth, effective_max_pages(req), req.max_assets, req.include_assets, tuple(sorted(req.categories or [])),
            tuple(sorted(req.profile_sections or [])), tuple(sorted(req.include_sections or [])), tuple(sorted(req.exclude_sections or [])))


def _running_owner(key: tuple) -> str | None:
    owner = INFLIGHT.get(key)
    job = JOBS.get(owner) if owner else None
    return owner if job and job.get("status") in ("pending", "running") else None


def active_jobs() -> int:
    return sum(1 for j in JOBS.values() if j.get("status") in ("pending", "running"))


def _new_job_id() -> str:
    return f"job_{uuid.uuid4().hex[:16]}"


def _secret() -> str:
    return os.environ.get("BEAM_DISCOVERY_SECRET") or os.environ.get("INTERNAL_FUNCTION_SECRET") or ""


async def require_service_token(x_internal_service_token: str = Header(default="")) -> None:
    """Server-to-server auth. Fails closed: with no secret configured every call is refused."""
    expected = _secret()
    if not expected or not hmac.compare_digest(x_internal_service_token.encode(), expected.encode()):
        raise HTTPException(status_code=401, detail="Unauthorized")


def _usage_of(crawler) -> dict:
    """What a crawl has used so far (pages read, bytes, seconds, mode). Accounting must never fail a crawl, so any problem reads as nothing."""
    try:
        return crawler.usage_snapshot()
    except Exception:
        return {}


@app.get("/health")
async def health():
    return {"status": "ok", "worker": "scrapling_beam", "cpu_only": True, "active_jobs": active_jobs(), "max_concurrent_jobs": max_concurrent_jobs(), **build_info()}


@app.get("/usage", dependencies=[Depends(require_service_token)])
async def usage():
    return {**USAGE, "active_jobs": active_jobs(), "max_concurrent_jobs": max_concurrent_jobs(), "max_job_seconds": max_job_seconds(), **budget_state()}


@app.post("/discover", dependencies=[Depends(require_service_token)])
async def discover(req: DiscoverAssetsRequest):
    # Validate URL (SSRF gate).
    try:
        validate_url(str(req.website_url))
    except SSRFError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    job_id = req.job_id or _new_job_id()

    # A request that shared another's crawl before a restart resumes from that crawl's checkpoint. This lookup is the only await in
    # this function, and it comes BEFORE the concurrency, sharing and idempotency checks: with it after them, simultaneous requests
    # all passed the checks before any of them was registered, so the cap was exceeded and identical requests each started a crawl.
    checkpoint_key = job_id
    alias_record = await asyncio.to_thread(durable_checkpoint.load_checkpoint, job_id)
    if isinstance(alias_record, dict) and isinstance(alias_record.get("alias_of"), str) and alias_record["alias_of"]:
        checkpoint_key = alias_record["alias_of"]

    # A finished result for this same crawl key that is still fresh is served without touching the site (result_cache.py). Looked up here,
    # with the other awaits, for the same reason as the checkpoint lookup above. A request that sets cache_reuse=false always reads the site.
    key = crawl_key(req)
    cached = None
    if req.cache_reuse and job_id not in JOBS and _running_owner(key) is None:
        cached = await asyncio.to_thread(result_cache.get, key)

    # Idempotency: same job id returns existing job.
    if job_id in JOBS:
        existing = JOBS[job_id]
        return JobStatusResponse(
            job_id=job_id,
            status=existing["status"],
            result=existing.get("result"),
            error=existing.get("error"),
        )

    if cached is not None:
        served = {**cached, "job_id": job_id}
        JOBS[job_id] = {"status": "complete", "progress": 1.0, "pages_discovered": cached.get("pages_crawled", 0), "pages_completed": cached.get("pages_crawled", 0),
                        "result": served, "error": None, "created_at": time.time(), "partial_results": False, "cache_hit": True}
        USAGE["cache_hits"] = USAGE.get("cache_hits", 0) + 1
        return JobStatusResponse(job_id=job_id, status="complete", progress=1.0, pages_discovered=cached.get("pages_crawled", 0),
                                 pages_completed=cached.get("pages_crawled", 0), result=served)

    # The same site is already being read the same way: share that crawl. Costs no slot and no extra requests to the site.
    owner = _running_owner(key)
    if owner is not None:
        ALIASES[job_id] = owner
        # Remember whose crawl this request shares, so after a restart its status can say "interrupted" and a repeat of this request
        # resumes the owner's checkpoint instead of finding nothing.
        durable_checkpoint.save_checkpoint(job_id, {"alias_of": owner, "website_url": str(req.website_url), "pages_crawled": int(JOBS[owner].get("pages_completed", 0))})
        shared = JOBS[owner]
        return JobStatusResponse(
            job_id=job_id, status=shared["status"], progress=shared.get("progress", 0.0),
            pages_discovered=shared.get("pages_discovered", 0), pages_completed=shared.get("pages_completed", 0),
            shared_crawl=True,
        )

    if budget_state()["budget_exhausted"]:
        raise HTTPException(
            status_code=429,
            detail="The compute budget for this worker is used up. Try again after it scales down and restarts, or raise SCRAPLING_BUSY_SECONDS_BUDGET.",
            headers={"Retry-After": "300"},
        )

    if active_jobs() >= max_concurrent_jobs():
        raise HTTPException(
            status_code=503,
            detail="Busy: too many website reads are running. Try again shortly.",
            headers={"Retry-After": str(RETRY_AFTER_SECONDS)},
        )

    # (The checkpoint lookup was done above, before any check, so nothing awaits between the checks and the registration below.)
    config = CrawlConfig(
        max_pages=effective_max_pages(req),
        max_assets=req.max_assets,
        depth=req.depth,
        categories=req.categories,
        profile_sections=req.profile_sections,
        include_assets=req.include_assets,
        cache_reuse=req.cache_reuse,
        checkpoint_dir=CHECKPOINT_DIR,
        job_id=checkpoint_key,
        include_sections=[x.lower().strip('/ ') and '/' + x.lower().strip('/ ') for x in req.include_sections],
        exclude_sections=[x.lower().strip('/ ') and '/' + x.lower().strip('/ ') for x in req.exclude_sections],
    )
    crawler = ScraplingCrawler(config)
    CRAWLERS[job_id] = crawler
    INFLIGHT[key] = job_id

    JOBS[job_id] = {
        "status": "pending",
        "progress": 0.0,
        "pages_discovered": 0,
        "pages_completed": 0,
        "result": None,
        "error": None,
        "created_at": time.time(),
        "cache_key": key,
    }

    # Run crawl in background.
    asyncio.create_task(_run_crawl(job_id, str(req.website_url)))

    return JobStatusResponse(
        job_id=job_id,
        status="pending",
        progress=0.0,
        pages_discovered=0,
        pages_completed=0,
    )


@app.get("/discover/status", response_model=JobStatusResponse, dependencies=[Depends(require_service_token)])
async def discover_status(job_id: str):
    shared = job_id in ALIASES and ALIASES[job_id] in JOBS
    job = JOBS.get(ALIASES[job_id]) if shared else JOBS.get(job_id)
    if job and job_id in DETACHED:
        # This requester cancelled; the crawl itself carries on for the requests still sharing it.
        return JobStatusResponse(job_id=job_id, status="cancelled", progress=job.get("progress", 0.0), pages_discovered=job.get("pages_discovered", 0), pages_completed=job.get("pages_completed", 0))
    if not job:
        # A restart (scale to zero, redeploy) empties JOBS. If a checkpoint was saved, say so: posting the same
        # job id to /discover again resumes from it instead of starting over.
        checkpoint = await asyncio.to_thread(durable_checkpoint.load_checkpoint, job_id)
        if checkpoint is not None:
            if isinstance(checkpoint.get("alias_of"), str):
                # This request shared another's crawl before the restart: the pages read so far are on that crawl's checkpoint.
                owner_checkpoint = await asyncio.to_thread(durable_checkpoint.load_checkpoint, checkpoint["alias_of"])
                checkpoint = owner_checkpoint if isinstance(owner_checkpoint, dict) else checkpoint
            return JobStatusResponse(
                job_id=job_id,
                status="interrupted",
                pages_discovered=int(checkpoint.get("pages_crawled", 0)),
                pages_completed=int(checkpoint.get("pages_crawled", 0)),
                partial_results=True,
                checkpoint_available=True,
            )
        raise HTTPException(status_code=404, detail="Job not found")
    return JobStatusResponse(
        job_id=job_id,
        status=job["status"],
        progress=job.get("progress", 0.0),
        pages_discovered=job.get("pages_discovered", 0),
        pages_completed=job.get("pages_completed", 0),
        partial_results=job.get("partial_results", False),
        checkpoint_available=job.get("checkpoint_available", False),
        result=job.get("result"),
        error=job.get("error"),
        usage=(job.get("result") or {}).get("usage") or job.get("usage"),
        shared_crawl=shared,
    )


class CancelRequest(BaseModel):
    job_id: str


@app.post("/discover/cancel", dependencies=[Depends(require_service_token)])
async def discover_cancel(body: CancelRequest):
    # The Netlify client posts {"job_id": ...} as JSON.
    job_id = body.job_id
    if job_id in ALIASES:
        # This request only shares another request's crawl; stopping it must not stop the one that is doing the work.
        owner = ALIASES.pop(job_id, None)
        _stop_if_unused(owner)
        return {"ok": True, "job_id": job_id, "shared_crawl": True}
    crawler = CRAWLERS.get(job_id)
    if crawler is None:
        raise HTTPException(status_code=404, detail="Job not found")
    if any(owner == job_id for owner in ALIASES.values()):
        # Other requests still depend on this crawl: it keeps running for them, and stops when the last of them cancels.
        DETACHED.add(job_id)
        return {"ok": True, "job_id": job_id, "kept_running_for_others": True}
    crawler.cancel()
    job = JOBS.get(job_id)
    if job:
        job["status"] = "cancelled"
    return {"ok": True, "job_id": job_id}


def _stop_if_unused(owner: str | None) -> None:
    """Stop a crawl whose own requester cancelled earlier once no other request is still sharing it."""
    if owner is None or owner not in DETACHED or any(o == owner for o in ALIASES.values()):
        return
    DETACHED.discard(owner)
    crawler = CRAWLERS.get(owner)
    if crawler is not None:
        crawler.cancel()
    job = JOBS.get(owner)
    if job and job["status"] not in ("complete", "error"):
        job["status"] = "cancelled"


async def _run_crawl(job_id: str, website_url: str) -> None:
    crawler = CRAWLERS.get(job_id)
    job = JOBS.get(job_id)
    if crawler is None or job is None:
        return

    start = time.monotonic()

    def on_progress(partial: CrawlResult, pages_known: int) -> None:
        """Keep what is found so far where the status poll can read it (shown before the crawl ends)."""
        if job["status"] in ("complete", "error"):
            return
        budget = max(1, crawler.config.max_pages)
        job["pages_discovered"] = max(pages_known, partial.pages_crawled)
        job["pages_completed"] = partial.pages_crawled
        job["progress"] = round(min(0.95, partial.pages_crawled / max(budget, job["pages_discovered"])), 3)
        job["partial_results"] = True
        job["usage"] = _usage_of(crawler) or None
        job["checkpoint_available"] = durable_checkpoint.is_configured()
        job["result"] = DiscoveryResponse(
            job_id=job_id,
            status="running",
            depth=crawler.config.depth,
            pages_crawled=partial.pages_crawled,
            raw_candidates=partial.raw_candidates,
            discovered_assets=list(partial.assets)[: crawler.config.max_assets],
            business_profile=None,
            duration_ms=int((time.monotonic() - start) * 1000),
        ).model_dump()

    crawler.on_progress = on_progress

    if job["status"] != "cancelled":  # a cancel that arrives before startup must stick
        job["status"] = "running"
    job["progress"] = 0.0

    USAGE["jobs_started"] += 1
    try:
        try:
            result = await asyncio.wait_for(crawler.crawl(website_url, job_id=getattr(crawler.config, "job_id", None) or job_id), timeout=max_job_seconds())
        except asyncio.TimeoutError:
            crawler.cancel()
            getattr(crawler, "save_terminal", lambda _s: None)("timed_out")  # the Supabase progress row says so too, not only this process's memory
            USAGE["jobs_timed_out"] += 1
            # A crawl can time out before the first progress update, so there may be nothing stored yet. The stored result is
            # read back as a full DiscoveryResponse, so it always carries the required fields.
            kept = job.get("result") or DiscoveryResponse(
                job_id=job_id, status="error", depth=crawler.config.depth,
                duration_ms=int((time.monotonic() - start) * 1000),
            ).model_dump()
            kept = {**kept, "status": "error", "error": "Stopped at the time limit; the pages read so far are kept."}
            if job["status"] != "cancelled":
                job["status"] = "error"
            job["partial_results"] = True
            job["result"] = kept
            job["error"] = kept["error"]
            return

        elapsed_ms = int((time.monotonic() - start) * 1000)
        response = DiscoveryResponse(
            job_id=job_id,
            status="complete" if not result.error else "error",
            depth=crawler.config.depth,
            pages_crawled=result.pages_crawled,
            raw_candidates=result.raw_candidates,
            discovered_assets=result.assets,
            business_profile=result.business_profile,
            duration_ms=result.duration_ms or elapsed_ms,
            cache_hit=result.cache_hit,
            error=result.error,
            blocked_reason=result.blocked_reason,
            usage=JobUsage(
                pages_crawled=result.pages_crawled,
                bytes_fetched=result.bytes_fetched,
                duration_ms=result.duration_ms or elapsed_ms,
                pages_blocked=result.pages_blocked,
                **{k: v for k, v in _usage_of(crawler).items() if k in ("pages_fetched", "elapsed_seconds", "mode")},
            ),
        )

        if response.status == "complete" and job["status"] != "cancelled" and job.get("cache_key") is not None:
            # Stored before the job reads "complete", so a client that sees it finish can already be served from the cache.
            await asyncio.to_thread(result_cache.put, job["cache_key"], website_url, response.model_dump())

        if job["status"] != "cancelled":  # keep an accepted cancellation; the partial result is still stored
            job["status"] = response.status
        job["progress"] = 1.0
        job["pages_discovered"] = result.pages_crawled
        job["pages_completed"] = result.pages_crawled
        job["partial_results"] = False
        job["result"] = response.model_dump()
        job["error"] = result.error
    except Exception as exc:  # noqa: BLE001
        if job["status"] != "cancelled":
            job["status"] = "error"
        job["error"] = str(exc)
    finally:
        USAGE["jobs_finished"] += 1
        job["busy_seconds"] = round(time.monotonic() - start, 1)
        USAGE["busy_seconds"] = round(USAGE["busy_seconds"] + (time.monotonic() - start), 1)
        USAGE["pages_crawled"] += int(job.get("pages_completed") or 0)
        final = _usage_of(crawler)
        if final:
            job["usage"] = final
            USAGE["pages_fetched"] += final["pages_fetched"]
            USAGE["bytes_fetched"] += final["bytes_fetched"]
        CRAWLERS.pop(job_id, None)


@app.on_event("shutdown")
async def _shutdown():
    for crawler in CRAWLERS.values():
        crawler.cancel()
