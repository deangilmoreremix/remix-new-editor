"""
Native Scrapling-powered crawler for the Beam discovery worker.

Implements:
1. Native HTTP fetching (Scrapling CoreEngine)
2. Concurrent crawling
3. Dynamic browser rendering (Scrapling Playwright engine when needed)
4. Sitemap traversal
5. Link classification
6. Request fingerprinting
7. Response caching
8. Persistent crawl checkpoints
9. Incremental result extraction
10. Controlled retries
11. Per-domain throttling
12. Crawl cancellation
13. Failed-task recovery

Respects robots.txt; stops on CAPTCHA / auth walls / explicit blocks.
CPU-only. No proxy rotation, no fingerprint spoofing, no access-control bypass.
"""

from __future__ import annotations

import asyncio
import base64
import hashlib
import zlib
import json
import os
import re
import threading
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Optional
from urllib.parse import urljoin, urlparse, urlsplit, urlunsplit, parse_qsl, urlencode

from security import (
    SSRFError,
    is_blocked_address,
    is_blocked_hostname,
    detect_challenge,
    is_captcha_or_block,
    validate_redirect,
    validate_url,
    validate_url_pinned,
)
from typing import Callable
from schemas import DiscoveredAsset, BusinessProfile, BrandProfile, FaqItem, FaqQuestion, ProductCatalogItem, PublishedEvent
from asset_intel import describe_asset, score_asset
from adaptive_store import flush_store, load_store
from business_extractor import associate_assets, extract_business_profile, restrict_profile
from structured_facts import structured_facts
from site_signals import extract_site_signals, merge_rows
from robots import RobotsRules, robots_from_response
from sitemap import parse_sitemap
import brand_style
import shopify
from provenance import annotate
from throttle import THROTTLE
from image_filter import is_junk_image
from scrapling.parser import Selector
from durable_checkpoint import save_checkpoint as _durable_save, load_checkpoint as _durable_load

import httpx



def _site_key(host: str | None) -> str:
    """A host for same-site checks: lower case, without a leading www. A site that redirects example.com to www.example.com
    (or back) still publishes links on the other name, and those are the same site."""
    h = (host or "").lower()
    return h[4:] if h.startswith("www.") else h


# Query parameters that only say where a visitor came from. They never change the page, so they are not part of its identity.
_TRACKING_PARAMS = ("utm_", "gclid", "gad_", "fbclid", "msclkid", "mc_", "_hs", "ref", "referrer", "source", "sessionid", "sid", "phpsessid")
_INDEX_FILES = ("index.html", "index.htm", "index.php", "default.html", "default.aspx")


def canonical_page_url(url: str) -> str:
    """One name for one page, used to tell whether a page was already read.

    http and https, a leading www, letter case in the host, a fragment, tracking parameters, the order of the remaining
    parameters, a trailing slash and an index file name all point at the same page, so they map to the same string.
    The page that is actually fetched stays the first address that was found; this is only the comparison key."""
    try:
        u = urlparse(url.strip())
    except Exception:
        return url
    host = _site_key(u.hostname)
    port = u.port
    netloc = host if port in (None, 80, 443) else f"{host}:{port}"
    path = u.path or "/"
    low = path.lower()
    for name in _INDEX_FILES:
        if low.endswith("/" + name):
            path = path[: -len(name)]
            break
    if len(path) > 1:
        path = path.rstrip("/") or "/"
    pairs = [(k, v) for k, v in parse_qsl(u.query, keep_blank_values=False) if not k.lower().startswith(_TRACKING_PARAMS)]
    query = urlencode(sorted(pairs))
    return f"{netloc}{path}" + (f"?{query}" if query else "")


def _max_browsers() -> int:
    try:
        return max(1, int(os.environ.get("SCRAPLING_MAX_BROWSERS", "1")))
    except ValueError:
        return 1


# Headless browsers running at once in this process. StealthyFetcher.fetch opens and closes its own browser for every call (no
# process outlives the call), so this bound is also the bound on Chromium processes the worker can hold.
_BROWSER_SLOTS = threading.BoundedSemaphore(_max_browsers())


@dataclass
class CrawlConfig:
    max_pages: int = 8
    max_assets: int = 60
    depth: str = "quick"  # quick | deep | complete_profile
    categories: list[str] = field(default_factory=list)
    profile_sections: list[str] = field(default_factory=list)  # empty = the whole profile
    include_assets: bool = True
    cache_reuse: bool = True
    per_domain_delay_ms: int = 500
    max_concurrent: int = 4
    navigation_timeout_ms: int = 10_000
    render_js: bool = field(default_factory=lambda: os.environ.get("SCRAPLING_RENDER_JS", "").lower() in ("1", "true", "yes"))
    # render_js: when on, a page whose static HTML looks like a JS shell is fetched once more in a headless browser.
    checkpoint_dir: str = "/tmp/scrapling_checkpoints"
    job_id: Optional[str] = None  # durable checkpoint key in Supabase
    include_sections: list[str] = field(default_factory=list)  # path fragments; empty = all
    exclude_sections: list[str] = field(default_factory=list)


@dataclass
class CrawlResult:
    website_url: str
    pages_crawled: int = 0
    raw_candidates: int = 0
    assets: list[DiscoveredAsset] = field(default_factory=list)
    business_profile: Optional[BusinessProfile] = None
    duration_ms: int = 0
    cache_hit: bool = False
    error: Optional[str] = None
    checkpoint_id: Optional[str] = None
    bytes_fetched: int = 0
    pages_blocked: int = 0
    blocked_reason: Optional[str] = None


_LOGO_HINT = re.compile(r"logo|wordmark|brandmark|site-?brand|navbar-?brand", re.I)


def _logo_region(img: Any) -> str | None:
    """'header-logo' / 'footer-logo' for an <img> that looks like the site's logo AND sits in the header (or nav) / footer; otherwise None.
    Only a logo-looking picture gets a region, so ordinary pictures in a header keep their old classification."""
    try:
        attrs = img.attrib
        mine = " ".join(str(attrs.get(k) or "") for k in ("class", "id", "alt", "src", "data-src"))
        if not _LOGO_HINT.search(mine):
            return None
        node = img
        for _ in range(8):
            node = getattr(node, "parent", None)
            if node is None:
                break
            tag = str(getattr(node, "tag", "") or "").lower()
            nattrs = getattr(node, "attrib", {}) or {}
            tail = f"{nattrs.get('class') or ''} {nattrs.get('id') or ''}".lower()
            if tag == "footer" or re.search(r"\bfooter\b", tail):
                return "footer-logo"
            if tag in ("header", "nav") or re.search(r"\b(header|masthead|navbar|site-header)\b", tail):
                return "header-logo"
    except Exception:
        return None
    return None



def stable_asset_id(source_url: str) -> str:
    """`disc_` plus a hash of the picture's address (fragment ignored): stable across crawls, distinct per picture."""
    return "disc_" + hashlib.sha256(source_url.split("#", 1)[0].encode("utf-8")).hexdigest()[:12]


def _best_in_order(assets: list[DiscoveredAsset], limit: int) -> list[DiscoveredAsset]:
    """At most `limit` pictures: the best by quality and relevance, kept in the order they were found (not just the first ones met)."""
    if len(assets) <= limit:
        return assets
    best = sorted(range(len(assets)), key=lambda i: (-((assets[i].quality_score or 0) + (assets[i].relevance_score or 0)), i))[:limit]
    return [assets[i] for i in sorted(best)]


class ScraplingCrawler:
    """
    Wraps Scrapling's CoreEngine for native HTTP fetching and crawling,
    with an optional Playwright-based renderer for JS-rendered sites.
    """

    def __init__(self, config: CrawlConfig):
        self.config = config
        self._visited: set[str] = set()
        self._packed_pages: dict[str, str] = {}  # url -> compressed page, kept so a checkpoint can carry the pages
        self._fingerprints: set[str] = set()
        self._content_hashes: set[str] = set()  # pages already read, by what they say, so one page under two addresses is read once
        self._cancelled = False
        self._checkpoint_path: Optional[str] = None
        self._start_time = 0.0
        self._robots_cache: dict[str, RobotsRules] = {}
        self._pages: dict[str, str] = {}
        self._throttle_s = 0.0  # extra delay added after the site answered 429/503
        self._retry_after: float | None = None
        self._bytes_fetched = 0  # usage metering: response bytes read for this job
        self._bytes_lock = threading.Lock()
        self._challenges: dict[str, str] = {}  # url -> why a non-200 response was a real challenge/block page
        # Called after the homepage and after every page, with the result so far (partial results while running).
        self.on_progress: Optional[Callable[[CrawlResult, int], None]] = None
        self._rendered_pages = 0
        self._pages_known = 0
        self._last_payload: dict | None = None
        self._pages_fetched = 0  # documents read at _http_get (VO-05 parity: from the RNE usage counters)
        # What a browser actually showed for the first page it rendered (see _render_sync). None when no page was rendered.
        self._rendered_style: dict | None = None


    # ── Lifecycle ──────────────────────────────────────────────────────────

    async def start(self) -> None:
        self._start_time = time.monotonic()
        os.makedirs(self.config.checkpoint_dir, exist_ok=True)
        self._checkpoint_path = os.path.join(
            self.config.checkpoint_dir,
            f"crawl_{int(self._start_time)}_{os.getpid()}.json",
        )

    def usage_snapshot(self) -> dict:
        """Pages fetched, bytes read, seconds since start and the mode. Counts only."""
        with self._bytes_lock:
            pages, size = self._pages_fetched, self._bytes_fetched
        elapsed = round(time.monotonic() - self._start_time, 2) if self._start_time else 0.0
        return {"pages_fetched": pages, "bytes_fetched": size, "elapsed_seconds": elapsed,
                "mode": self.config.depth + ("+render" if self.config.render_js else "")}

    async def stop(self) -> None:
        # Static/stealth fetchers use classmethods; nothing to close.
        self._cancelled = True

    def cancel(self) -> None:
        self._cancelled = True

    # ── Fingerprinting ─────────────────────────────────────────────────────

    @staticmethod
    def _fingerprint(url: str) -> str:
        return hashlib.sha256(canonical_page_url(url).encode("utf-8")).hexdigest()

    def _seen_content(self, html: str) -> bool:
        """True when a page with this very text was already read. Whitespace is ignored, so a reformatted copy is the same page."""
        digest = hashlib.sha256(" ".join(html.split()).encode("utf-8", "ignore")).hexdigest()
        if digest in self._content_hashes:
            return True
        self._content_hashes.add(digest)
        return False

    # ── Checkpoint persistence ─────────────────────────────────────────────

    # Compressed pages carried in a checkpoint. A page that does not fit is simply fetched again after a resume.
    CHECKPOINT_PAGE_BUDGET = 1_500_000

    def _pack_page(self, url: str, html: str) -> None:
        if url in self._packed_pages:
            return
        try:
            blob = base64.b64encode(zlib.compress(html.encode("utf-8"), 6)).decode("ascii")
        except Exception:
            return
        if sum(len(v) for v in self._packed_pages.values()) + len(blob) <= self.CHECKPOINT_PAGE_BUDGET:
            self._packed_pages[url] = blob

    def _restore_pages(self, data: dict) -> None:
        """Puts a checkpoint's pages back. Pages that were visited but whose content was not kept are un-visited, so
        they are fetched again and their facts are not lost. A checkpoint from before pages were stored keeps the old behaviour."""
        packed = data.get("pages")
        if not isinstance(packed, dict):
            return
        restored: dict[str, str] = {}
        for url, blob in packed.items():
            try:
                restored[url] = zlib.decompress(base64.b64decode(blob)).decode("utf-8")
            except Exception:
                continue
        self._packed_pages = {u: b for u, b in packed.items() if u in restored}
        self._pages.update(restored)
        # A page that is fetched again must also lose its fingerprint: _fetch refuses a URL whose fingerprint is
        # present, so a page left in _fingerprints would be scheduled again and then skipped without a request.
        for url in self._visited - set(restored):
            self._fingerprints.discard(self._fingerprint(url))
        self._visited = {u for u in self._visited if u in restored}

    def _save_checkpoint(self, result: CrawlResult, final: str | None = None) -> None:
        if not self._checkpoint_path:
            return
        payload = {
            "website_url": result.website_url,
            "visited": sorted(self._visited),
            "fingerprints": sorted(self._fingerprints),
            "assets": [a.model_dump() for a in result.assets],
            "pages_crawled": result.pages_crawled,
            "raw_candidates": result.raw_candidates,
            "business_profile": result.business_profile.model_dump() if result.business_profile else None,
            # The pages the business profile is built from. Without them a resumed crawl would skip these pages and
            # build the profile from only the pages fetched after the restart, losing facts found on the earlier ones.
            "pages": dict(self._packed_pages),
            # Read from the Supabase row (payload->progress) to show progress without asking the worker; see progress_state().
            "progress": self.progress_state(result, final),
        }
        self._last_payload = payload
        # File-based checkpoint (local/dev).
        try:
            with open(self._checkpoint_path, "w", encoding="utf-8") as f:
                json.dump(payload, f)
        except Exception:
            pass
        # Durable Supabase checkpoint (survives worker termination / scale to zero).
        try:
            _durable_save(self.config.job_id or result.website_url, payload)
        except Exception:
            pass

    def progress_state(self, result: CrawlResult, status: str | None = None) -> dict:
        """What a status screen needs, small enough to read straight from the checkpoint row. `status` is running while the crawl
        goes on; the last save says complete / error / cancelled, and the worker adds timed_out when its time limit stops a crawl."""
        if status is None:
            status = "cancelled" if self._cancelled else "running"
        return {
            "status": status,
            "depth": self.config.depth,
            "pages_crawled": result.pages_crawled,
            "pages_known": max(self._pages_known, result.pages_crawled),
            "max_pages": self.config.max_pages,
            "assets_found": len(result.assets),
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }

    def save_terminal(self, status: str) -> None:
        """Record how a crawl ended when it did not reach its own final save (the worker's time limit): the last payload, new status."""
        payload = getattr(self, "_last_payload", None)
        if not isinstance(payload, dict):
            return
        payload = {**payload, "progress": {**(payload.get("progress") or {}), "status": status, "updated_at": datetime.now(timezone.utc).isoformat()}}
        try:
            _durable_save(self.config.job_id or payload.get("website_url", ""), payload)
        except Exception:
            pass

    def _load_checkpoint(self, checkpoint_id: Optional[str], job_id: Optional[str] = None) -> Optional[CrawlResult]:
        # Try Supabase first (durable), using job_id if available.
        if job_id:
            data = _durable_load(job_id)
            if data is not None:
                try:
                    self._visited = set(data.get("visited", []))
                    self._fingerprints = set(data.get("fingerprints", []))
                    self._restore_pages(data)
                    assets = [DiscoveredAsset(**a) for a in data.get("assets", [])]
                    bp = None
                    if data.get("business_profile"):
                        bp = BusinessProfile(**data["business_profile"])
                    return CrawlResult(
                        website_url=data["website_url"],
                        pages_crawled=data.get("pages_crawled", 0),
                        raw_candidates=data.get("raw_candidates", 0),
                        assets=assets,
                        business_profile=bp,
                        checkpoint_id=job_id,
                    )
                except Exception:
                    pass
        # Fall back to file-based checkpoint (local/dev).
        if checkpoint_id:
            path = os.path.join(self.config.checkpoint_dir, checkpoint_id)
            if not os.path.exists(path):
                return None
            try:
                with open(path, "r", encoding="utf-8") as f:
                    data = json.load(f)
            except Exception:
                return None
        else:
            return None
        try:
            self._visited = set(data.get("visited", []))
            self._fingerprints = set(data.get("fingerprints", []))
            self._restore_pages(data)
            assets = [DiscoveredAsset(**a) for a in data.get("assets", [])]
            bp = None
            if data.get("business_profile"):
                bp = BusinessProfile(**data["business_profile"])
            return CrawlResult(
                website_url=data["website_url"],
                pages_crawled=data.get("pages_crawled", 0),
                raw_candidates=data.get("raw_candidates", 0),
                assets=assets,
                business_profile=bp,
                checkpoint_id=checkpoint_id,
            )
        except Exception:
            return None

    # ── URL safety ─────────────────────────────────────────────────────────

    def _is_safe(self, url: str) -> bool:
        try:
            validate_url(url)
        except SSRFError:
            return False
        return True

    # ── robots.txt ──────────────────────────────────────────────────────────

    def _robots(self, origin: str) -> RobotsRules:
        """Cached rules for an origin. 404 = allow all; unreachable/5xx/401/403 = disallow all."""
        if origin not in self._robots_cache:
            status, body = self._http_get(origin.rstrip("/") + "/robots.txt", max_bytes=200_000)
            self._robots_cache[origin] = robots_from_response(status, body)
        return self._robots_cache[origin]

    def _is_allowed_by_robots(self, url: str) -> bool:
        try:
            parsed = urlparse(url)
            origin = f"{parsed.scheme}://{parsed.netloc}"
        except Exception:
            return False
        path = parsed.path or "/"
        if parsed.query:
            path += "?" + parsed.query
        return self._robots(origin).is_allowed(path)

    def _crawl_delay_s(self, url: str) -> float:
        parsed = urlparse(url)
        rules = self._robots(f"{parsed.scheme}://{parsed.netloc}")
        base = self.config.per_domain_delay_ms / 1000.0
        # Auto-throttle: every 429/503 the site has sent slows the rest of this crawl down.
        return min(max(base, rules.crawl_delay or 0.0) + self._throttle_s, 10.0)

    # ── Sitemaps ────────────────────────────────────────────────────────────

    MAX_SITEMAP_URLS = 500

    def _sitemap_urls(self, website_url: str) -> list[str]:
        """Same-host page URLs from robots-declared sitemaps or /sitemap.xml (index files followed 1 level)."""
        parsed = urlparse(website_url)
        origin = f"{parsed.scheme}://{parsed.netloc}"
        roots = list(self._robots(origin).sitemaps) or [origin + "/sitemap.xml"]
        found: list[str] = []
        seen: set[str] = set()
        queue = [(u, 0) for u in roots[:3]]
        fetched = 0
        while queue and len(found) < self.MAX_SITEMAP_URLS and fetched < 6:
            sm_url, level = queue.pop(0)
            if sm_url in seen or _site_key(urlparse(sm_url).hostname) != _site_key(parsed.hostname):
                continue
            seen.add(sm_url)
            fetched += 1
            status, body = self._http_get(sm_url, max_bytes=2_000_000)
            if status != 200:
                continue
            for loc in parse_sitemap(body):
                if loc.endswith(".xml") and level == 0:
                    queue.append((loc, 1))
                elif _site_key(urlparse(loc).hostname) == _site_key(parsed.hostname):
                    found.append(loc)
        return found[: self.MAX_SITEMAP_URLS]

    def _section_allowed(self, url: str) -> bool:
        path = urlparse(url).path.lower()
        if any(p in path for p in self.config.exclude_sections):
            return False
        if self.config.include_sections:
            return any(p in path for p in self.config.include_sections) or path in ("", "/")
        return True

    async def crawl(
        self, website_url: str, resume_from: Optional[str] = None, job_id: Optional[str] = None
    ) -> CrawlResult:
        # Resume from checkpoint if requested.
        if resume_from:
            resumed = self._load_checkpoint(resume_from, job_id=job_id)
            if resumed is not None:
                return await self._continue_crawl(resumed)
        elif job_id:
            # Try durable checkpoint by job_id even without a resume_from path.
            resumed = self._load_checkpoint(None, job_id=job_id)
            if resumed is not None:
                return await self._continue_crawl(resumed)

        await self.start()
        try:
            return await self._crawl_once(website_url)
        finally:
            await self.stop()

    async def _continue_crawl(self, base: CrawlResult) -> CrawlResult:
        """Resume an interrupted crawl: pages the checkpoint already visited are skipped, its assets and counts are kept."""
        await self.start()
        try:
            # The homepage is fetched again for its links, so its fingerprint must not block that fetch.
            self._fingerprints.discard(self._fingerprint(base.website_url))
            return await self._crawl_once(base.website_url, base=base)
        finally:
            await self.stop()

    async def _crawl_once(self, website_url: str, base: CrawlResult | None = None) -> CrawlResult:
        result = CrawlResult(website_url=website_url)
        previous_profile: Optional[BusinessProfile] = None
        already_visited = 0
        if base is not None:
            result.assets = list(base.assets)
            result.pages_crawled = base.pages_crawled
            result.raw_candidates = base.raw_candidates
            previous_profile = base.business_profile
            already_visited = len(self._visited - {website_url})

        validate_url(website_url)  # raises SSRFError on unsafe input

        # Fetch homepage.
        if not self._is_allowed_by_robots(website_url):
            result.error = "robots.txt disallows crawling the homepage"
            return result
        homepage_html = await self._fetch(website_url)
        if homepage_html is None:
            if website_url in self._challenges:
                result.blocked_reason = self._challenges[website_url]
                result.pages_blocked = 1
                result.error = "Site blocks automated access (CAPTCHA / auth wall)"
            else:
                result.error = "Homepage could not be fetched"
            result.bytes_fetched = self._bytes_fetched
            result.duration_ms = int((time.monotonic() - self._start_time) * 1000)
            return result

        homepage_block = detect_challenge(homepage_html, 200)
        if homepage_block:
            result.blocked_reason = homepage_block
            result.pages_blocked = 1
            result.error = "Site blocks automated access (CAPTCHA / auth wall)"
            result.bytes_fetched = self._bytes_fetched
            result.duration_ms = int((time.monotonic() - self._start_time) * 1000)
            return result

        if website_url not in self._visited:
            result.pages_crawled += 1
        self._visited.add(website_url)
        # A resumed crawl keeps the pages its checkpoint carried; a fresh one starts from the homepage alone.
        self._seen_content(homepage_html)  # a later address that returns this same page is not read again
        self._pages = {**self._pages, website_url: homepage_html} if base is not None else {website_url: homepage_html}
        self._pack_page(website_url, homepage_html)

        # Extract assets from homepage.
        homepage_assets = self._extract_assets(website_url, homepage_html, website_url)
        result.assets.extend(homepage_assets)
        result.raw_candidates += len(homepage_assets)

        # Shopify stores publish their whole catalog; use it for exact products/prices/images (deep and complete only).
        self._shopify_items = []
        if self.config.depth in ("deep", "complete_profile") and shopify.looks_like_shopify(homepage_html):
            try:
                self._shopify_items = await asyncio.to_thread(self._shopify_products, website_url)
            except Exception:
                self._shopify_items = []
            if self._shopify_items and (not self.config.categories or "product" in self.config.categories):
                shop_assets = [
                    DiscoveredAsset(
                        source_url=it["image_url"], preview_url=it["image_url"], category="product", confidence=0.9,
                        quality_score=0.8, relevance_score=0.9, source_page=it["source_url"], alt_text=it["name"],
                        extraction_method="shopify_products_json", related_name=it["name"], related_kind="product",
                    )
                    for it in self._shopify_items if it.get("image_url") and not is_junk_image(it["image_url"])
                ]
                # First, so the catalog's own named image wins over the same picture found as plain markup.
                result.assets = shop_assets + result.assets
                result.raw_candidates += len(shop_assets)

        # Discover linked pages.
        links = self._extract_links(website_url, homepage_html)
        priority_links = self._score_links(links)

        # The total page budget: the caller's number, or the depth's default resolved by the API (app.effective_max_pages). Not multiplied here.
        max_pages = self.config.max_pages

        if self.config.depth in ("deep", "complete_profile"):
            try:
                sitemap_links = await asyncio.to_thread(self._sitemap_urls, website_url)
            except Exception:
                sitemap_links = []
            priority_links = self._score_links(list(dict.fromkeys(priority_links + sitemap_links)))
        # A resumed crawl: the pages its checkpoint carried were read before the restart, but the links found on them were never saved.
        # Read those links from the restored pages, so a product page reachable only from a catalog page that was already read is still scheduled.
        if base is not None and self.config.depth in ("deep", "complete_profile"):
            restored_links: list[str] = []
            for url, html in list(self._pages.items()):
                if url != website_url and url in self._visited:
                    restored_links.extend(self._extract_links(url, html))
            if restored_links:
                priority_links = self._score_links(list(dict.fromkeys(priority_links + restored_links)))
        priority_links = [l for l in priority_links if self._section_allowed(l)]
        pages_to_crawl = self._unique_pages(priority_links, self._visited)[: max_pages - 1]
        self._notify(result, len(pages_to_crawl) + 1)

        # Concurrent crawl with per-domain throttling.
        semaphore = asyncio.Semaphore(self.config.max_concurrent)

        async def crawl_one(url: str) -> None:
            if self._cancelled:
                return
            # robots.txt check: fail-closed.
            if not self._is_allowed_by_robots(url):
                return
            async with semaphore:
                # One slot at a time per host, shared by every job on this worker (throttle.py): the pool above is only an upper bound.
                await asyncio.sleep(THROTTLE.reserve(urlparse(url).hostname or "", self._crawl_delay_s(url)))
                if self._cancelled:
                    return
                html = await self._fetch(url)
                if html is None:
                    return
                if detect_challenge(html, 200):
                    result.pages_blocked += 1
                    return
                if self._seen_content(html):
                    self._visited.add(url)  # not fetched again, and not counted as another page
                    return
                self._visited.add(url)
                result.pages_crawled += 1
                if len(self._pages) < self.MAX_RETAINED_PAGES:
                    self._pages[url] = html
                    self._pack_page(url, html)
                assets = self._extract_assets(website_url, html, url)
                result.assets.extend(assets)
                result.raw_candidates += len(assets)
                # Deeper links only for deep/complete profiles.
                if self.config.depth in ("deep", "complete_profile"):
                    for link in self._unique_pages(self._extract_links(url, html), self._visited | set(pages_to_crawl)):
                        if self._section_allowed(link):
                            pages_to_crawl.append(link)
                self._save_checkpoint(result)
                self._notify(result, len(pages_to_crawl) + 1)

        # Rounds: links found while crawling a round are picked up by the next one, within the page budget
        # (the old single gather expanded the list up front, so newly found pages were never visited).
        budget = max(0, max_pages - 1 - already_visited)
        attempted: set[str] = set()
        while not self._cancelled:
            batch = [u for u in pages_to_crawl if u not in attempted][: max(0, budget - len(attempted))]
            if not batch:
                break
            attempted.update(batch)
            await asyncio.gather(*(crawl_one(u) for u in batch))

        # Deduplicate assets by source URL.
        seen: set[str] = set()
        deduped: list[DiscoveredAsset] = []
        for asset in result.assets:
            if asset.source_url in seen:
                continue
            seen.add(asset.source_url)
            # The same picture gets the same id on every read of the site, so a caller can keep an approval or a rejection it already
            # recorded when part of the site is read again (the random id used to change on every crawl).
            asset.id = stable_asset_id(asset.source_url)
            deduped.append(asset)
        result.assets = _best_in_order(deduped, self.config.max_assets)
        result.raw_candidates = len(deduped)

        # Complete Business Profile: built from the pages already fetched
        # (one coordinated crawl, no second download).
        if self.config.depth in ("deep", "complete_profile"):
            store = await load_store(website_url)
            profile = await asyncio.to_thread(extract_business_profile, self._pages, website_url, store)
            flush_store(store)
            structured_faqs: list[dict] = []
            for _field, _rows in structured_facts(self._pages).items():
                if _field == "faqs":
                    structured_faqs = _rows  # FAQs are merged with the extractor's and the signals' below
                    continue
                setattr(profile, _field, _rows)
            try:  # Phase 26 signals: additive, and never allowed to fail the crawl
                self._merge_site_signals(profile, structured_faqs)
            except Exception:  # noqa: BLE001
                pass
            if previous_profile is not None:
                profile = self._backfill_profile(profile, previous_profile)
            self._merge_shopify_products(profile)
            associate_assets(result.assets, profile)
            if self.config.depth == "complete_profile":
                try:
                    css = await asyncio.to_thread(self._site_css, website_url, homepage_html)
                except Exception:
                    css = ""
                self._apply_rendered_style(profile, website_url)
                self._apply_brand_css(profile, website_url, css)
            result.business_profile = profile
            if self.config.depth == "complete_profile":
                self._merge_logos(result)
            if self.config.profile_sections:
                result.business_profile = restrict_profile(profile, self.config.profile_sections)
        if result.business_profile is not None:
            annotate(result.business_profile, result.assets)  # extracted vs inferred, per fact and per section (provenance.py)
        if not self.config.include_assets:
            result.assets = []

        result.duration_ms = int((time.monotonic() - self._start_time) * 1000)
        result.bytes_fetched = self._bytes_fetched
        self._save_checkpoint(result, final="cancelled" if self._cancelled else "complete")
        return result

    def _notify(self, result: CrawlResult, pages_known: int) -> None:
        """Tell the job store how far the crawl is. Never lets a reporting failure break the crawl."""
        self._pages_known = pages_known
        if self.on_progress is None:
            return
        try:
            self.on_progress(result, pages_known)
        except Exception:
            pass

    def _merge_site_signals(self, profile: BusinessProfile, structured_faqs: list[dict]) -> None:
        """One FAQ list and one events list: what the extractor found, the schema.org facts and the Phase 26 signals, one row per
        question or event (the higher-confidence row wins). A FAQ row with no answer never enters `faqs` (it needs both); it goes to
        `unanswered_questions` instead, so the customer can see the question was found and supply the answer. No answer text is invented."""
        signals = extract_site_signals(self._pages)
        all_rows = [f.model_dump() for f in profile.faqs] + list(structured_faqs) + list(signals.pop("faqs", []))
        # Split BEFORE merging: a high-confidence question with no answer must not displace a lower-confidence row that has one.
        faq_rows = merge_rows("faqs", [r for r in all_rows if r.get("answer")])
        profile.faqs = [
            FaqItem(question=r["question"], answer=r["answer"], source_url=r["source_url"], method=r.get("method") or "page-markup",
                    confidence=r.get("confidence") if r.get("confidence") is not None else 0.5)
            for r in faq_rows if r.get("question")
        ]
        answered = {f.question.strip().lower() for f in profile.faqs}
        open_rows = merge_rows("faqs", [r for r in all_rows if r.get("question") and not r.get("answer") and r.get("source_url")])
        profile.unanswered_questions = [
            FaqQuestion(question=r["question"].strip(), source_url=r["source_url"], method=r.get("method") or "page-markup",
                        confidence=r.get("confidence") if r.get("confidence") is not None else 0.5)
            for r in open_rows if r["question"].strip().lower() not in answered
        ]
        event_rows = merge_rows("events", [e.model_dump() for e in profile.events], signals.pop("events", []))
        events: list[PublishedEvent] = []
        for r in event_rows:
            try:
                events.append(PublishedEvent(**{k: r.get(k) for k in PublishedEvent.model_fields if k in r}))
            except Exception:  # noqa: BLE001
                continue
        profile.events = events
        for _field, _rows in signals.items():
            setattr(profile, _field, _rows)

    @staticmethod
    def _backfill_profile(new: BusinessProfile, old: BusinessProfile) -> BusinessProfile:
        """A resumed crawl only re-reads some pages, so facts from the earlier run fill whatever this run found nothing for."""
        for name in BusinessProfile.model_fields:
            if name in ("extracted_at", "content_hash", "extraction_method", "provenance"):
                continue
            if not getattr(new, name) and getattr(old, name):
                setattr(new, name, getattr(old, name))
        return new

    # ── Shopify catalog and brand CSS ────────────────────────────────────────

    def _shopify_products(self, website_url: str) -> list[dict]:
        url = shopify.products_json_url(website_url)
        if not self._is_allowed_by_robots(url):
            return []
        status, body = self._http_get(url, max_bytes=1_500_000)
        return shopify.parse_products(body, website_url) if status == 200 else []

    def _merge_shopify_products(self, profile: BusinessProfile) -> None:
        items = getattr(self, "_shopify_items", [])
        if not items:
            return
        have = {p.name.strip().lower() for p in profile.products}
        added = [
            ProductCatalogItem(name=i["name"], price=i["price"], image_url=i["image_url"], source_url=i["source_url"], confidence=0.95)
            for i in items if i["name"].strip().lower() not in have
        ]
        # The store's own catalog is the most exact source, so it leads.
        profile.products = (added + profile.products)[: shopify.MAX_PRODUCTS]

    MAX_CSS_BYTES = 400_000
    MAX_STYLESHEETS = 2

    def _site_css(self, website_url: str, homepage_html: str) -> str:
        """Inline <style> text plus up to two same-site stylesheets (each robots-checked, size-capped, SSRF-validated)."""
        chunks = re.findall(r"<style[^>]*>(.*?)</style>", homepage_html, flags=re.S | re.I)
        host = urlparse(website_url).hostname
        try:
            page = Selector(homepage_html, url=website_url)
            hrefs = [h for h in page.css('link[rel~="stylesheet"]::attr(href)').getall() if h]
        except Exception:
            hrefs = []
        fetched = 0
        for href in hrefs:
            if fetched >= self.MAX_STYLESHEETS:
                break
            sheet = urljoin(website_url, href)
            if _site_key(urlparse(sheet).hostname) != _site_key(host) or not self._is_allowed_by_robots(sheet):
                continue
            status, body = self._http_get(sheet, max_bytes=self.MAX_CSS_BYTES)
            if status == 200:
                chunks.append(body)
                fetched += 1
        return "\n".join(chunks)

    def _apply_rendered_style(self, profile: BusinessProfile, website_url: str) -> None:
        """Fonts as a browser showed them, for a page the worker had to render (a page with no content until JavaScript runs).
        Filled first, so it wins over the stylesheet rules; a page that was only fetched as HTML has nothing here."""
        raw = self._rendered_style
        if not raw:
            return
        got = brand_style.from_computed(raw.get("heading"), raw.get("body"))
        if not any(v is not None for v in got.values()):
            return
        brand = profile.brand or BrandProfile(source_url=website_url, confidence=0.6)
        if got["heading"] and not brand.heading_font:
            brand.heading_font = got["heading"]
        if got["body"] and not brand.body_font:
            brand.body_font = got["body"]
        for key in ("heading_weight", "body_weight", "heading_style", "body_style"):
            if got[key] is not None and getattr(brand, key) is None:
                setattr(brand, key, got[key])
        profile.brand = brand

    def _apply_brand_css(self, profile: BusinessProfile, website_url: str, css: str) -> None:
        if not css:
            return
        fonts = brand_style.fonts(css)
        role_fonts = brand_style.roles(css)
        role_styles = brand_style.role_styles(css)
        cols = brand_style.colors(css)
        page_bg = brand_style.background(css)
        if not fonts and not page_bg and not cols["palette"] and not any(role_fonts.values()) and not any(v is not None for v in role_styles.values()):
            return
        brand = profile.brand or BrandProfile(source_url=website_url, confidence=0.6)
        if fonts and not brand.typography:
            brand.typography = ", ".join(fonts)
        if role_fonts["heading"] and not brand.heading_font:
            brand.heading_font = role_fonts["heading"]
        if role_fonts["body"] and not brand.body_font:
            brand.body_font = role_fonts["body"]
        for key, value in role_styles.items():
            if value is not None and getattr(brand, key) is None:
                setattr(brand, key, value)
        if cols["primary"] and not brand.primary_color:
            brand.primary_color = cols["primary"]
        if page_bg and not brand.background_color:
            brand.background_color = page_bg
        if cols["accent"] and not brand.accent_color:
            brand.accent_color = cols["accent"]
        if cols.get("secondary") and not brand.secondary_color:
            brand.secondary_color = cols["secondary"]
        for c in cols["palette"]:
            if c not in brand.palette:
                brand.palette.append(c)
        brand.palette = brand.palette[:5]
        profile.brand = brand

    def _merge_logos(self, result: CrawlResult) -> None:
        profile = result.business_profile
        if profile is None:
            return
        logos = [a.source_url for a in result.assets if a.category == "logo"]
        if logos:
            if profile.brand is None:
                profile.brand = BrandProfile(source_url=result.website_url, confidence=0.5)
            for u in logos:
                if u not in profile.brand.logo_variants:
                    profile.brand.logo_variants.append(u)

    # ── Fetching ───────────────────────────────────────────────────────────

    MAX_REDIRECTS = 5
    MAX_RETAINED_PAGES = 40
    MAX_BODY_BYTES = 3_000_000

    async def _fetch(self, url: str) -> str | None:
        if self._cancelled:
            return None
        fp = self._fingerprint(url)
        if fp in self._fingerprints:
            return None
        self._fingerprints.add(fp)
        try:
            return await asyncio.to_thread(self._fetch_sync, url)
        except Exception:
            return None

    # Retry-After is honoured up to this long; beyond that the page is skipped rather than stalling the job.
    MAX_RETRY_AFTER_S = 8.0

    def _fetch_sync(self, url: str) -> str | None:
        status, body = self._http_get(url, html_only=True)
        if status in (429, 503):
            # The site asked us to slow down: wait what it asked (capped), try once more, and be slower from now on.
            wait = min(self._retry_after or 2.0, self.MAX_RETRY_AFTER_S)
            self._throttle_s = min(self._throttle_s + 1.0, 5.0)
            time.sleep(wait)
            status, body = self._http_get(url, html_only=True)
        if status != 200 and status is not None and body:
            reason = detect_challenge(body, status)
            if reason:
                self._challenges[url] = reason
        if status != 200:
            return None
        if self.config.render_js and self._looks_js_shell(body):
            rendered = self._render_sync(url)
            if rendered:
                return rendered
        return body

    # A browser is slow and heavy, so only a few pages per crawl are rendered.
    MAX_RENDERED_PAGES = 6
    COMPUTED_STYLE_JS = (
        "() => { const pick = (el) => { if (!el) return null; const s = getComputedStyle(el);"
        " return { family: s.fontFamily, weight: s.fontWeight, style: s.fontStyle }; };"
        " return { heading: pick(document.querySelector('h1') || document.querySelector('h2')), body: pick(document.body) }; }"
    )
    RENDER_TIMEOUT_MS = 20_000

    def _render_sync(self, url: str) -> str | None:
        """Scrapling's StealthyFetcher (headless Chromium) for pages that are empty without JavaScript.
        Every request the browser makes is fetched by this class to an address it validated and pinned (see _fetch_for_browser),
        so the browser cannot be sent to a private address by a name that resolves differently the second time. The final
        address is checked once more after. Any failure returns None so the static HTML is used instead."""
        if self._rendered_pages >= self.MAX_RENDERED_PAGES:
            return None
        # Browsers are the heaviest thing this worker runs: at most SCRAPLING_MAX_BROWSERS at once across all jobs (default 1).
        # A page that cannot get a slot in time is read from its static HTML instead of queueing a job behind a browser.
        if not _BROWSER_SLOTS.acquire(timeout=self.BROWSER_SLOT_WAIT_S):
            return None
        try:
            return self._render_guarded(url)
        finally:
            _BROWSER_SLOTS.release()

    BROWSER_SLOT_WAIT_S = 30.0

    def _render_guarded(self, url: str) -> str | None:
        self._rendered_pages += 1
        try:
            from scrapling.fetchers import StealthyFetcher

            guard_ready = {"set": False}

            def _guard(page_obj: Any) -> None:
                # Runs before navigation. The browser never opens a connection of its own: every request it makes (redirects and
                # subresources included) is fetched here, to the address that was just validated, and handed back. Letting
                # Chromium resolve the name itself would let a host answer with a public address for the check and a private one
                # for the connection. Nothing is remembered between requests, so each one is checked again.
                def _handler(route: Any) -> None:
                    req = route.request
                    if req.url.split(":", 1)[0].lower() in ("data", "blob", "about"):
                        route.fallback()  # never touches the network
                        return
                    got = self._fetch_for_browser(req.url, str(getattr(req, "method", "GET") or "GET"), dict(getattr(req, "headers", {}) or {}))
                    if got is None:
                        route.abort("blockedbyclient")
                    else:
                        status, headers, body = got
                        route.fulfill(status=status, headers=headers, body=body)

                page_obj.route("**/*", _handler)
                # Sockets are not requests the route above sees, so they are refused outright.
                page_obj.route_web_socket("**/*", lambda ws: ws.close())
                guard_ready["set"] = True

            def _read_style(page_obj: Any) -> Any:
                # Runs after the page loaded. Reads only what the browser computed for the first heading and the body.
                try:
                    got = page_obj.evaluate(self.COMPUTED_STYLE_JS)
                    if self._rendered_style is None and isinstance(got, dict):
                        self._rendered_style = got
                except Exception:
                    pass
                return page_obj

            page = StealthyFetcher.fetch(url, headless=True, network_idle=True, timeout=self.RENDER_TIMEOUT_MS, page_setup=_guard, page_action=_read_style)
            if not guard_ready["set"]:
                return None  # the guard did not install (Scrapling only logs a failed setup): never use an unguarded render
            final_url = str(getattr(page, "url", "") or url)
            validate_url(final_url)  # raises SSRFError, caught below: an unsafe final address is dropped
            if getattr(page, "status", 200) != 200:
                return None
            html = getattr(page, "html_content", None) or ""
            return html[: self.MAX_BODY_BYTES] if html and not is_captcha_or_block(html) else None
        except Exception:
            return None

    _transport: Any = None  # tests only: a stand-in for the network

    # What one browser request may carry back. Larger responses are refused rather than cut, because a cut file breaks the page.
    MAX_BROWSER_RESPONSE_BYTES = 8_000_000
    _HOP_HEADERS = frozenset({"content-encoding", "content-length", "transfer-encoding", "connection", "keep-alive", "set-cookie", "set-cookie2"})

    def _fetch_for_browser(self, url: str, method: str, request_headers: dict[str, str]) -> tuple[int, dict[str, str], bytes] | None:
        """One request the headless browser asked for, made here to the address validated for it (same pinning as _http_get).
        Only GET and HEAD are allowed. A redirect is passed back as it is, so the browser asks again and the new address is
        validated the same way. None means refuse the request."""
        if method.upper() not in ("GET", "HEAD"):
            return None
        try:
            _, host_name, address = validate_url_pinned(url)
        except SSRFError:
            return None
        try:
            pinned_url, hop_headers, hop_ext = self._pin_request(url, host_name, address)
            send = {k: v for k, v in request_headers.items() if k.lower() not in ("host", "cookie", "authorization", "proxy-authorization", "content-length")}
            send.update(hop_headers)
            with httpx.Client(follow_redirects=False, timeout=10, transport=self._transport,
                              limits=httpx.Limits(max_keepalive_connections=0)) as client:
                with client.stream(method.upper(), pinned_url, headers=send, extensions=hop_ext) as resp:
                    body = bytearray()
                    for chunk in resp.iter_bytes():
                        body.extend(chunk)
                        if len(body) > self.MAX_BROWSER_RESPONSE_BYTES:
                            return None
                    out = {k: v for k, v in resp.headers.items() if k.lower() not in self._HOP_HEADERS}
                    return resp.status_code, out, bytes(body)
        except Exception:
            return None

    @staticmethod
    def _pin_request(url: str, host_name: str, address: str) -> tuple[str, dict, dict]:
        """The request to send so it connects to `address` while still being for `url`: the address replaces the host in the
        URL, the Host header keeps the real name, and TLS is told the real name (certificate check and SNI)."""
        parts = urlsplit(url)
        netloc = f"[{address}]" if ":" in address else address
        if parts.port:
            netloc += f":{parts.port}"
        try:
            ascii_host = host_name.encode("idna").decode("ascii")
        except Exception:
            ascii_host = host_name
        host_header = ascii_host + (f":{parts.port}" if parts.port else "")
        pinned = urlunsplit((parts.scheme, netloc, parts.path or "/", parts.query, ""))
        return pinned, {"Host": host_header}, {"sni_hostname": ascii_host}

    def _http_get(self, url: str, max_bytes: int | None = None, html_only: bool = False) -> tuple[int | None, str]:
        """GET with every redirect hop validated BEFORE it is requested and a body cap.
        Returns (status, text); status None = refused or network failure."""
        limit = max_bytes or self.MAX_BODY_BYTES
        current = url
        headers = {"User-Agent": "Mozilla/5.0 (compatible; OpenHiggsBoltBot/1.0)"}
        try:
            # No kept-alive connections: every hop connects to its own validated address, so a connection opened for one
            # host name must never be reused for another that happens to share the address.
            with httpx.Client(follow_redirects=False, timeout=10, headers=headers, transport=self._transport,
                              limits=httpx.Limits(max_keepalive_connections=0)) as client:
                for _ in range(self.MAX_REDIRECTS + 1):
                    try:
                        # One name lookup per hop: it is checked, and the request connects to that very address.
                        _, host_name, address = validate_url_pinned(current)
                    except SSRFError:
                        return None, ""
                    pinned_url, hop_headers, hop_ext = self._pin_request(current, host_name, address)
                    with client.stream("GET", pinned_url, headers=hop_headers, extensions=hop_ext) as resp:
                        if resp.is_redirect:
                            nxt = resp.headers.get("location")
                            if not nxt:
                                return None, ""
                            current = urljoin(current, nxt)
                            continue
                        ctype = resp.headers.get("content-type", "").lower()
                        if html_only and ctype and "html" not in ctype and "xml" not in ctype and "text" not in ctype:
                            return None, ""
                        if resp.status_code in (429, 503):
                            ra = resp.headers.get("retry-after", "")
                            self._retry_after = float(ra) if ra.strip().isdigit() else None
                        body = bytearray()
                        for chunk in resp.iter_bytes():
                            body.extend(chunk)
                            if len(body) > limit:
                                break
                        with self._bytes_lock:
                            self._pages_fetched += 1
                            self._bytes_fetched += min(len(body), limit)
                        return resp.status_code, bytes(body[:limit]).decode(resp.encoding or "utf-8", errors="replace")
        except Exception:
            return None, ""
        return None, ""

    def _looks_js_shell(self, html: str) -> bool:
        """Heuristic: empty or script-heavy body suggests JS rendering needed."""
        if not html or len(html.strip()) < 500:
            return True
        return "<div id=\"__next\"" in html or "<div id=\"root\"" in html

    # ── Extraction ─────────────────────────────────────────────────────────

    def _extract_links(self, base_url: str, html: str) -> list[str]:
        """Same-site, crawlable page links (Scrapling Selector)."""
        try:
            page = Selector(html, url=base_url)
        except Exception:
            return []
        base = urlparse(base_url)
        links: list[str] = []
        for href in page.css("a::attr(href)").getall():
            try:
                absolute = urljoin(base_url, href.strip()).split("#")[0]
            except Exception:
                continue
            parsed = urlparse(absolute)
            if parsed.scheme not in ("http", "https") or _site_key(parsed.hostname) != _site_key(base.hostname):
                continue
            if any(parsed.path.lower().endswith(ext) for ext in (".pdf", ".zip", ".mp4", ".jpg", ".jpeg", ".png", ".gif", ".svg", ".webp", ".css", ".js")):
                continue
            links.append(absolute)
        return self._unique_pages(links)

    @staticmethod
    def _unique_pages(links: list[str], exclude: "set[str] | None" = None) -> list[str]:
        """The links with each page once (the first address found for it), skipping pages named in `exclude` (URLs already read or queued)."""
        taken = {canonical_page_url(u) for u in (exclude or ())}
        out: list[str] = []
        for link in links:
            key = canonical_page_url(link)
            if key in taken:
                continue
            taken.add(key)
            out.append(link)
        return out

    def _score_links(self, links: list[str]) -> list[str]:
        """Priority-scoring for which pages to crawl first (About, Services, Products, Contact, ...)."""
        priority_paths = (
            "/about", "/about-us", "/our-story", "/team", "/our-team", "/staff",
            "/services", "/products", "/gallery", "/portfolio", "/projects", "/work",
            "/contact", "/locations", "/store", "/shop", "/menu",
            # Task 04 (VP-010, VP-011): branch / store-locator pages and testimonial pages are worth reading early.
            "/branches", "/stores", "/store-locator", "/find-us", "/our-locations", "/testimonials", "/reviews", "/customer-stories",
        )

        def score(url: str) -> int:
            path = url.lower()
            return max((len(p) for p in priority_paths if p in path), default=0)

        scored = sorted(links, key=score, reverse=True)
        return scored

    def _extract_assets(
        self, website_url: str, html: str, source_page: str
    ) -> list[DiscoveredAsset]:
        """Extract image assets from HTML using Scrapling's parsing."""
        try:
            page = Selector(html, url=source_page)
        except Exception:
            return []

        assets: list[DiscoveredAsset] = []
        seen_urls: set[str] = set()

        def add_image(raw_url: str, alt: str | None = None, context: str | None = None,
                      width: str | None = None, height: str | None = None,
                      as_logo: bool = False) -> None:
            if not raw_url or raw_url.startswith("data:"):
                return
            try:
                absolute = urljoin(source_page, raw_url)
            except Exception:
                return
            if absolute in seen_urls:
                return
            # A site icon / apple-touch icon is a deliberate brand picture, not a tracking favicon: it skips the junk filter
            # (only a clearly bad address still goes) and is always a logo candidate. Backward-compatible: nothing else changes.
            if is_junk_image(absolute, width, height) and not (as_logo and not re.search(r"(?:pixel|beacon|tracking|spacer|1x1)", absolute, re.I)):
                return
            seen_urls.add(absolute)

            category = "logo" if as_logo else self._classify_by_url(absolute, alt or "", context or "")
            if self.config.categories and category not in self.config.categories:
                return

            detail = describe_asset(absolute, alt, context, category, width, height, source_page)
            assets.append(
                DiscoveredAsset(
                    source_url=absolute,
                    preview_url=absolute,
                    category=category,
                    confidence=0.7,
                    source_page=source_page,
                    alt_text=alt,
                    context_text=context,
                    extraction_method="scrapling_static",
                    **detail,
                    **score_asset(absolute, alt, context, category, detail, source_page, first_on_page=not assets, from_meta=(context == "opengraph")),
                )
            )

        def last_srcset(value: str) -> str | None:
            entries = [e.strip().split()[0] for e in value.split(",") if e.strip()]
            return entries[-1] if entries else None

        for img in page.css("img"):
            attrs = img.attrib
            alt = attrs.get("alt")
            # Where on the page a logo sits: the header or footer of the site. The profile reads this as the logo's source.
            where = _logo_region(img)
            # Lazy-loaded images keep the real URL in data-* attributes.
            raw = attrs.get("src") or attrs.get("data-src") or attrs.get("data-lazy-src")
            if raw and not raw.startswith("data:"):
                add_image(raw, alt, context=where, width=attrs.get("width"), height=attrs.get("height"))
            srcset = attrs.get("srcset") or attrs.get("data-srcset")
            if srcset and last_srcset(srcset):
                add_image(last_srcset(srcset), alt, width=attrs.get("width"), height=attrs.get("height"))
        for source in page.css("source[srcset]"):
            raw = last_srcset(source.attrib.get("srcset", ""))
            if raw:
                add_image(raw)
        for link in page.css("link[rel]"):
            rel = (link.attrib.get("rel") or "").lower().split()
            href = link.attrib.get("href")
            if not href or not rel:
                continue
            if "apple-touch-icon" in rel or "apple-touch-icon-precomposed" in rel:
                add_image(href, context="apple-touch-icon", as_logo=True)
            elif "icon" in rel or "mask-icon" in rel:
                # sizes="32x32" style hints are kept as the picture's width / height when they are plain numbers
                sizes = (link.attrib.get("sizes") or "").lower().split("x")
                w, h = (sizes[0], sizes[1]) if len(sizes) == 2 and all(p.isdigit() for p in sizes) else (None, None)
                add_image(href, context="site-icon", width=w, height=h, as_logo=True)
        for meta in page.css("meta"):
            prop = (meta.attrib.get("property") or meta.attrib.get("name") or "").lower()
            if prop in ("og:image", "og:image:url", "twitter:image", "twitter:image:src") and meta.attrib.get("content"):
                add_image(meta.attrib["content"], context="opengraph")

        return _best_in_order(assets, self.config.max_assets)

    def _classify_by_url(self, url: str, alt: str, context: str) -> str:
        """Heuristic URL-based category classification (deterministic, credit-free)."""
        # Whole words only: "front" must not match "frontend", "van" must not match "advantage".
        words = re.findall(r"[a-z0-9\u00e7]+", f"{url} {alt} {context}".lower())
        text = set(words) | {w[:-1] for w in words if w.endswith("s") and len(w) > 3}
        rules = [
            # "brand" alone is not a logo (brand-story.jpg is a story picture); a logo says logo, or is a favicon / icon file for the site.
            (("logo", "wordmark", "brandmark", "favicon", "apple-touch-icon", "site-icon"), "logo"),
            # A van or truck is a vehicle even when it is "our service van"; this must come before the service and product words.
            (("vehicle", "truck", "van", "fleet"), "branded_vehicle"),
            # Owners, founders and spokespeople are people of the business; they say so in the file name or the caption.
            (("team", "staff", "people", "crew", "owner", "founder", "ceo", "president", "principal", "spokesperson", "ambassador", "presenter", "employee"), "team"),
            (("product", "products", "shop", "menu", "catalog", "item"), "product"),
            (("service", "services", "what-we-do"), "service"),
            (("storefront", "exterior", "front", "facade", "fa\u00e7ade", "location", "branch"), "storefront"),
            (("office", "interior", "showroom", "facility", "warehouse", "factory", "workshop", "lobby"), "office"),
            (("project", "gallery", "portfolio", "completed", "before", "after"), "completed_work"),
            (("person", "headshot", "portrait", "face", "avatar"), "person"),
        ]
        found = next((category for keywords, category in rules if any(k in text for k in keywords)), "brand")
        if found in ("product", "service", "completed_work"):
            # A generic word in the caption ("shop", "item", "gallery") must not outrank a specific kind the file's own name states:
            # storefront.jpg captioned "Our shop on River Rd" is the storefront.
            name = url.rsplit("/", 1)[-1].lower()
            own = set(re.findall(r"[a-z0-9\u00e7]+", name))
            own |= {w[:-1] for w in own if w.endswith("s") and len(w) > 3}
            for keywords, category in rules:
                if category in ("storefront", "office", "team", "person", "branded_vehicle", "logo") and any(k in own for k in keywords):
                    return category
        return found

    # ── Business profile (combined research) ───────────────────────────────

    async def build_business_profile(self, website_url: str) -> BusinessProfile:
        """Compatibility wrapper: profile from the pages retained by the last crawl."""
        if not getattr(self, "_pages", None):
            await self.crawl(website_url)
        store = await load_store(website_url)
        profile = await asyncio.to_thread(extract_business_profile, self._pages, website_url, store)
        flush_store(store)
        return profile
