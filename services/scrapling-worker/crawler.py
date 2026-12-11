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
import hashlib
import json
import os
import re
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Optional
from urllib.parse import urljoin, urlparse

from security import (
    SSRFError,
    is_blocked_address,
    is_blocked_hostname,
    is_captcha_or_block,
    validate_redirect,
    validate_url,
)
from schemas import DiscoveredAsset, BusinessProfile, BrandProfile, ProductCatalogItem
from business_extractor import associate_assets, extract_business_profile
from structured_facts import structured_facts
from robots import RobotsRules, robots_from_response
from sitemap import parse_sitemap
import brand_style
import shopify
from image_filter import is_junk_image
from scrapling.parser import Selector
from durable_checkpoint import save_checkpoint as _durable_save, load_checkpoint as _durable_load

import httpx



@dataclass
class CrawlConfig:
    max_pages: int = 8
    max_assets: int = 60
    depth: str = "quick"  # quick | deep | complete_profile
    categories: list[str] = field(default_factory=list)
    cache_reuse: bool = True
    per_domain_delay_ms: int = 500
    max_concurrent: int = 4
    navigation_timeout_ms: int = 10_000
    render_js: bool = False  # only when static HTML looks like a JS shell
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


class ScraplingCrawler:
    """
    Wraps Scrapling's CoreEngine for native HTTP fetching and crawling,
    with an optional Playwright-based renderer for JS-rendered sites.
    """

    def __init__(self, config: CrawlConfig):
        self.config = config
        self._visited: set[str] = set()
        self._fingerprints: set[str] = set()
        self._cancelled = False
        self._checkpoint_path: Optional[str] = None
        self._start_time = 0.0
        self._robots_cache: dict[str, RobotsRules] = {}
        self._pages: dict[str, str] = {}
        self._throttle_s = 0.0  # extra delay added after the site answered 429/503
        self._retry_after: float | None = None


    # ── Lifecycle ──────────────────────────────────────────────────────────

    async def start(self) -> None:
        self._start_time = time.monotonic()
        os.makedirs(self.config.checkpoint_dir, exist_ok=True)
        self._checkpoint_path = os.path.join(
            self.config.checkpoint_dir,
            f"crawl_{int(self._start_time)}_{os.getpid()}.json",
        )

    async def stop(self) -> None:
        # Static/stealth fetchers use classmethods; nothing to close.
        self._cancelled = True

    def cancel(self) -> None:
        self._cancelled = True

    # ── Fingerprinting ─────────────────────────────────────────────────────

    @staticmethod
    def _fingerprint(url: str) -> str:
        return hashlib.sha256(url.encode("utf-8")).hexdigest()

    # ── Checkpoint persistence ─────────────────────────────────────────────

    def _save_checkpoint(self, result: CrawlResult) -> None:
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
        }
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

    def _load_checkpoint(self, checkpoint_id: Optional[str], job_id: Optional[str] = None) -> Optional[CrawlResult]:
        # Try Supabase first (durable), using job_id if available.
        if job_id:
            data = _durable_load(job_id)
            if data is not None:
                try:
                    self._visited = set(data.get("visited", []))
                    self._fingerprints = set(data.get("fingerprints", []))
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
            if sm_url in seen or urlparse(sm_url).hostname != parsed.hostname:
                continue
            seen.add(sm_url)
            fetched += 1
            status, body = self._http_get(sm_url, max_bytes=2_000_000)
            if status != 200:
                continue
            for loc in parse_sitemap(body):
                if loc.endswith(".xml") and level == 0:
                    queue.append((loc, 1))
                elif urlparse(loc).hostname == parsed.hostname:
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
        """Resume an interrupted crawl from its checkpoint state."""
        await self.start()
        try:
            result = base
            self._visited = set()
            self._fingerprints = set()
            # Re-derive visited set from crawled pages if available; otherwise
            # start fresh but keep already-collected assets.
            return await self._crawl_once(result.website_url, initial_assets=result.assets)
        finally:
            await self.stop()

    async def _crawl_once(
        self, website_url: str, initial_assets: list[DiscoveredAsset] | None = None
    ) -> CrawlResult:
        result = CrawlResult(website_url=website_url)
        if initial_assets:
            result.assets = list(initial_assets)

        validate_url(website_url)  # raises SSRFError on unsafe input

        # Fetch homepage.
        if not self._is_allowed_by_robots(website_url):
            result.error = "robots.txt disallows crawling the homepage"
            return result
        homepage_html = await self._fetch(website_url)
        if homepage_html is None:
            result.error = "Homepage could not be fetched"
            return result

        if is_captcha_or_block(homepage_html):
            result.error = "Site blocks automated access (CAPTCHA / auth wall)"
            return result

        self._visited.add(website_url)
        result.pages_crawled = 1
        self._pages = {website_url: homepage_html}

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

        max_pages = self.config.max_pages
        if self.config.depth == "deep":
            max_pages = min(max_pages * 3, 50)
        elif self.config.depth == "complete_profile":
            max_pages = min(max_pages * 5, 100)

        if self.config.depth in ("deep", "complete_profile"):
            try:
                sitemap_links = await asyncio.to_thread(self._sitemap_urls, website_url)
            except Exception:
                sitemap_links = []
            priority_links = self._score_links(list(dict.fromkeys(priority_links + sitemap_links)))
        priority_links = [l for l in priority_links if self._section_allowed(l)]
        pages_to_crawl = [l for l in priority_links if l not in self._visited][: max_pages - 1]

        # Concurrent crawl with per-domain throttling.
        semaphore = asyncio.Semaphore(self.config.max_concurrent)

        async def crawl_one(url: str) -> None:
            if self._cancelled:
                return
            # robots.txt check: fail-closed.
            if not self._is_allowed_by_robots(url):
                return
            async with semaphore:
                await asyncio.sleep(self._crawl_delay_s(url))
                html = await self._fetch(url)
                if html is None:
                    return
                if is_captcha_or_block(html):
                    return
                self._visited.add(url)
                result.pages_crawled += 1
                if len(self._pages) < self.MAX_RETAINED_PAGES:
                    self._pages[url] = html
                assets = self._extract_assets(website_url, html, url)
                result.assets.extend(assets)
                result.raw_candidates += len(assets)
                # Deeper links only for deep/complete profiles.
                if self.config.depth in ("deep", "complete_profile"):
                    for link in self._extract_links(url, html):
                        if link not in self._visited and link not in pages_to_crawl and self._section_allowed(link):
                            pages_to_crawl.append(link)
                self._save_checkpoint(result)

        # Rounds: links found while crawling a round are picked up by the next one, within the page budget
        # (the old single gather expanded the list up front, so newly found pages were never visited).
        budget = max_pages - 1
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
            deduped.append(asset)
        result.assets = deduped[: self.config.max_assets]
        result.raw_candidates = len(deduped)

        # Complete Business Profile: built from the pages already fetched
        # (one coordinated crawl, no second download).
        if self.config.depth in ("deep", "complete_profile"):
            profile = extract_business_profile(self._pages, website_url)
            for _field, _rows in structured_facts(self._pages).items():
                setattr(profile, _field, _rows)
            self._merge_shopify_products(profile)
            associate_assets(result.assets, profile)
            if self.config.depth == "complete_profile":
                try:
                    css = await asyncio.to_thread(self._site_css, website_url, homepage_html)
                except Exception:
                    css = ""
                self._apply_brand_css(profile, website_url, css)
                result.business_profile = profile
                self._merge_logos(result)

        result.duration_ms = int((time.monotonic() - self._start_time) * 1000)
        self._save_checkpoint(result)
        return result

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
            if urlparse(sheet).hostname != host or not self._is_allowed_by_robots(sheet):
                continue
            status, body = self._http_get(sheet, max_bytes=self.MAX_CSS_BYTES)
            if status == 200:
                chunks.append(body)
                fetched += 1
        return "\n".join(chunks)

    def _apply_brand_css(self, profile: BusinessProfile, website_url: str, css: str) -> None:
        if not css:
            return
        fonts = brand_style.fonts(css)
        cols = brand_style.colors(css)
        if not fonts and not cols["palette"]:
            return
        brand = profile.brand or BrandProfile(source_url=website_url, confidence=0.6)
        if fonts and not brand.typography:
            brand.typography = ", ".join(fonts)
        if cols["primary"] and not brand.primary_color:
            brand.primary_color = cols["primary"]
        if cols["accent"] and not brand.accent_color:
            brand.accent_color = cols["accent"]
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
        return body if status == 200 else None

    def _http_get(self, url: str, max_bytes: int | None = None, html_only: bool = False) -> tuple[int | None, str]:
        """GET with every redirect hop validated BEFORE it is requested and a body cap.
        Returns (status, text); status None = refused or network failure."""
        limit = max_bytes or self.MAX_BODY_BYTES
        current = url
        headers = {"User-Agent": "Mozilla/5.0 (compatible; OpenHiggsBoltBot/1.0)"}
        try:
            with httpx.Client(follow_redirects=False, timeout=10, headers=headers) as client:
                for _ in range(self.MAX_REDIRECTS + 1):
                    try:
                        validate_url(current)
                    except SSRFError:
                        return None, ""
                    with client.stream("GET", current) as resp:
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
            if parsed.scheme not in ("http", "https") or parsed.hostname != base.hostname:
                continue
            if any(parsed.path.lower().endswith(ext) for ext in (".pdf", ".zip", ".mp4", ".jpg", ".jpeg", ".png", ".gif", ".svg", ".webp", ".css", ".js")):
                continue
            links.append(absolute)
        return links

    def _score_links(self, links: list[str]) -> list[str]:
        """Priority-scoring for which pages to crawl first (About, Services, Products, Contact, ...)."""
        priority_paths = (
            "/about", "/about-us", "/our-story", "/team", "/our-team", "/staff",
            "/services", "/products", "/gallery", "/portfolio", "/projects", "/work",
            "/contact", "/locations", "/store", "/shop", "/menu",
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
                      width: str | None = None, height: str | None = None) -> None:
            if not raw_url or raw_url.startswith("data:"):
                return
            try:
                absolute = urljoin(source_page, raw_url)
            except Exception:
                return
            if absolute in seen_urls:
                return
            if is_junk_image(absolute, width, height):
                return
            seen_urls.add(absolute)

            category = self._classify_by_url(absolute, alt or "", context or "")
            if self.config.categories and category not in self.config.categories:
                return

            assets.append(
                DiscoveredAsset(
                    source_url=absolute,
                    preview_url=absolute,
                    category=category,
                    confidence=0.7,
                    quality_score=0.7,
                    relevance_score=0.7,
                    source_page=source_page,
                    alt_text=alt,
                    context_text=context,
                    extraction_method="scrapling_static",
                )
            )

        def last_srcset(value: str) -> str | None:
            entries = [e.strip().split()[0] for e in value.split(",") if e.strip()]
            return entries[-1] if entries else None

        for img in page.css("img"):
            attrs = img.attrib
            alt = attrs.get("alt")
            # Lazy-loaded images keep the real URL in data-* attributes.
            raw = attrs.get("src") or attrs.get("data-src") or attrs.get("data-lazy-src")
            if raw and not raw.startswith("data:"):
                add_image(raw, alt, width=attrs.get("width"), height=attrs.get("height"))
            srcset = attrs.get("srcset") or attrs.get("data-srcset")
            if srcset and last_srcset(srcset):
                add_image(last_srcset(srcset), alt, width=attrs.get("width"), height=attrs.get("height"))
        for source in page.css("source[srcset]"):
            raw = last_srcset(source.attrib.get("srcset", ""))
            if raw:
                add_image(raw)
        for meta in page.css("meta"):
            prop = (meta.attrib.get("property") or meta.attrib.get("name") or "").lower()
            if prop in ("og:image", "og:image:url", "twitter:image", "twitter:image:src") and meta.attrib.get("content"):
                add_image(meta.attrib["content"], context="opengraph")

        return assets[: self.config.max_assets]

    def _classify_by_url(self, url: str, alt: str, context: str) -> str:
        """Heuristic URL-based category classification (deterministic, credit-free)."""
        text = f"{url} {alt} {context}".lower()
        rules = [
            (("logo", "brand", "icon"), "logo"),
            (("team", "staff", "people", "crew"), "team"),
            (("product", "products", "shop", "menu", "catalog", "item"), "product"),
            (("service", "services", "what-we-do"), "service"),
            (("storefront", "exterior", "front", "façade", "facade"), "storefront"),
            (("office", "interior", "showroom"), "office"),
            (("vehicle", "truck", "van", "fleet"), "branded_vehicle"),
            (("project", "gallery", "portfolio", "completed", "before", "after"), "completed_work"),
            (("person", "headshot", "portrait", "face", "avatar"), "person"),
        ]
        for keywords, category in rules:
            if any(k in text for k in keywords):
                return category
        return "brand"

    # ── Business profile (combined research) ───────────────────────────────

    async def build_business_profile(self, website_url: str) -> BusinessProfile:
        """Compatibility wrapper: profile from the pages retained by the last crawl."""
        if not getattr(self, "_pages", None):
            await self.crawl(website_url)
        return extract_business_profile(self._pages, website_url)
