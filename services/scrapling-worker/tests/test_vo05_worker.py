"""VO-05: extracted-vs-inferred labels, the shared per-host throttle, the result cache, progress in the checkpoint row, the browser limit."""
import asyncio
import os
import sys
import time

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import app as worker  # noqa: E402
import crawler as crawler_mod  # noqa: E402
import result_cache  # noqa: E402
from provenance import basis_of  # noqa: E402
from scenario_sites import PLUMBER, PLUMBER_PAGES, TEA, TEA_PAGES, crawl  # noqa: E402
from throttle import HostThrottle  # noqa: E402


# -- provenance ---------------------------------------------------------------------------------------------------------------

def test_basis_of_methods_and_confidence():
    assert basis_of("json-ld") == "extracted"
    assert basis_of("page-text", 0.99) == "inferred"
    assert basis_of(None, 0.9) == "extracted"
    assert basis_of(None, 0.6) == "inferred"
    assert basis_of("something-new", 0.3) == "inferred"


def test_a_crawl_labels_every_section_and_names_its_source():
    out = crawl(PLUMBER, PLUMBER_PAGES)
    bp = out["business_profile"]
    prov = bp["provenance"]
    assert set(prov) >= {"business_name", "description", "logos", "brand_colors", "products", "product_images", "product_prices", "services",
                         "service_images", "people", "locations", "videos", "offers", "testimonials", "contact", "headlines", "ctas",
                         "booking_purchase_links", "other_assets"}
    assert bp["name"] == "Riverside Plumbing" and bp["name_source_url"].startswith(PLUMBER) and bp["name_method"] == "json-ld"
    assert prov["business_name"]["basis"] == "extracted"
    # Nothing was published about videos or products on this site: the section says none, it is not invented.
    assert prov["videos"] == {"count": 0, "basis": "none", "methods": [], "source_urls": []}
    assert prov["products"]["count"] == 0
    # A picture's category is decided by a rule; the offer text is ordinary page text.
    assert prov["logos"]["basis"] == "inferred"
    assert prov["offers"]["basis"] == "inferred"
    assert all(a["basis"] in ("extracted", "inferred") for a in out["discovered_assets"])
    for section, row in prov.items():
        assert row["count"] == 0 or row["source_urls"], f"{section} has facts but no source address"


def test_rows_carry_their_own_basis_and_a_product_site_has_priced_products():
    bp = crawl(TEA, TEA_PAGES)["business_profile"]
    for p in bp["products"]:
        assert p["basis"] in ("extracted", "inferred") and p["source_url"]
    prov = bp["provenance"]
    assert prov["products"]["count"] == len(bp["products"])
    assert prov["product_prices"]["count"] == len([p for p in bp["products"] if p["price"] or p["amount"]])


def test_quick_depth_has_no_profile_and_no_provenance_invented():
    out = crawl(PLUMBER, PLUMBER_PAGES, depth="quick")
    assert out["business_profile"] is None


def test_a_section_limited_profile_still_labels_what_it_kept():
    c = crawler_mod.ScraplingCrawler(crawler_mod.CrawlConfig(per_domain_delay_ms=0, checkpoint_dir="/tmp/_t_vo05", depth="deep", max_pages=6, profile_sections=["offers"]))
    c._http_get = lambda url, max_bytes=None, html_only=False: (200, PLUMBER_PAGES[url]) if url in PLUMBER_PAGES else (404, "")  # type: ignore[method-assign]
    c._is_allowed_by_robots = lambda url: True  # type: ignore[method-assign]
    out = asyncio.new_event_loop().run_until_complete(c.crawl(PLUMBER + "/"))
    assert out.business_profile.name is None and out.business_profile.provenance["business_name"]["basis"] == "none"


# -- per-host throttle ----------------------------------------------------------------------------------------------------------

def test_throttle_spaces_requests_to_one_host_across_callers():
    now = [100.0]
    t = HostThrottle(clock=lambda: now[0])
    waits = [t.reserve("A.example", 0.5) for _ in range(4)]
    assert waits == [0.0, 0.5, 1.0, 1.5]
    assert t.reserve("b.example", 0.5) == 0.0  # another host is not held up
    now[0] = 110.0
    assert t.reserve("a.example", 0.5) == 0.0  # slots in the past are free again


def test_throttle_is_bounded():
    t = HostThrottle(clock=lambda: 1.0)
    for i in range(2000):
        t.reserve(f"h{i}.example", 1.0)
    assert len(t._next) <= 600


def test_the_crawl_loop_uses_the_shared_throttle(monkeypatch):
    seen = []
    from throttle import THROTTLE
    monkeypatch.setattr(THROTTLE, "reserve", lambda host, interval: seen.append((host, interval)) or 0.0)
    crawl(PLUMBER, PLUMBER_PAGES)
    assert seen and all(h == "riverside.example" for h, _ in seen)


# -- result cache -----------------------------------------------------------------------------------------------------------------

def _request(**kw):
    return worker.DiscoverAssetsRequest(website_url="https://cache.example/", depth="deep", **kw)


def test_cache_round_trip_and_ttl(monkeypatch):
    monkeypatch.setenv("SCRAPLING_RESULT_CACHE_TTL_SECONDS", "60")
    key = worker.crawl_key(_request())
    assert result_cache.get(key) is None
    result_cache.put(key, "https://cache.example/", {"job_id": "a", "status": "complete", "pages_crawled": 3})
    hit = result_cache.get(key)
    assert hit["cache_hit"] is True and hit["cached_at"] and hit["pages_crawled"] == 3
    assert result_cache.get(worker.crawl_key(_request(max_assets=10))) is None  # a different request is a different crawl
    monkeypatch.setenv("SCRAPLING_RESULT_CACHE_TTL_SECONDS", "0")
    assert result_cache.get(key) is None


def test_failed_blocked_and_partial_results_are_not_cached(monkeypatch):
    monkeypatch.setenv("SCRAPLING_RESULT_CACHE_TTL_SECONDS", "60")
    key = worker.crawl_key(_request())
    for bad in ({"status": "error", "error": "x"}, {"status": "complete", "blocked_reason": "captcha"}, {"status": "running"}):
        result_cache.put(key, "https://cache.example/", bad)
    assert result_cache.get(key) is None


def test_second_identical_request_is_served_from_cache_without_a_crawl(monkeypatch):
    monkeypatch.setenv("SCRAPLING_RESULT_CACHE_TTL_SECONDS", "60")
    monkeypatch.setenv("BEAM_DISCOVERY_SECRET", "s")
    monkeypatch.setattr(worker, "validate_url", lambda u: None)
    worker.JOBS.clear(); worker.CRAWLERS.clear(); worker.INFLIGHT.clear(); worker.ALIASES.clear()
    started = []

    class Fake:
        def __init__(self, config):
            self.config = config
            self.on_progress = None

        async def crawl(self, url, job_id=None):
            started.append(url)
            return crawler_mod.CrawlResult(website_url=url, pages_crawled=2, duration_ms=5)

        def cancel(self):
            pass

        def save_terminal(self, status):
            pass

    monkeypatch.setattr(worker, "ScraplingCrawler", Fake)
    h = {"x-internal-service-token": "s"}
    body = {"website_url": "https://cache.example/", "depth": "deep"}
    with TestClient(worker.app) as client:
        first = client.post("/discover", json={**body, "job_id": "job_one"}, headers=h).json()
        assert first["status"] == "pending"
        for _ in range(100):
            st = client.get("/discover/status", params={"job_id": "job_one"}, headers=h).json()
            if st["status"] == "complete":
                break
            time.sleep(0.02)
        assert st["status"] == "complete" and st["result"]["cache_hit"] is False
        second = client.post("/discover", json={**body, "job_id": "job_two"}, headers=h).json()
        assert second["status"] == "complete" and second["result"]["cache_hit"] is True and second["result"]["job_id"] == "job_two"
        fresh = client.post("/discover", json={**body, "job_id": "job_three", "cache_reuse": False}, headers=h).json()
        assert fresh["status"] == "pending"  # cache_reuse=false always reads the site
    assert len(started) == 2


# -- progress in the checkpoint row ----------------------------------------------------------------------------------------------

def test_checkpoint_payload_carries_progress_and_the_last_save_says_complete(monkeypatch):
    saved = []
    monkeypatch.setattr(crawler_mod, "_durable_save", lambda job_id, payload: saved.append((job_id, payload)))
    c = crawler_mod.ScraplingCrawler(crawler_mod.CrawlConfig(per_domain_delay_ms=0, checkpoint_dir="/tmp/_t_vo05", depth="deep", max_pages=6, job_id="job_p"))
    c._http_get = lambda url, max_bytes=None, html_only=False: (200, PLUMBER_PAGES[url]) if url in PLUMBER_PAGES else (404, "")  # type: ignore[method-assign]
    c._is_allowed_by_robots = lambda url: True  # type: ignore[method-assign]
    asyncio.new_event_loop().run_until_complete(c.crawl(PLUMBER + "/", job_id="job_p"))
    assert saved and all(j == "job_p" for j, _ in saved)
    statuses = [p["progress"]["status"] for _, p in saved]
    assert statuses[0] == "running" and statuses[-1] == "complete"
    last = saved[-1][1]["progress"]
    assert last["pages_crawled"] >= 2 and last["max_pages"] == 6 and last["depth"] == "deep" and last["updated_at"]
    c.save_terminal("timed_out")
    assert saved[-1][1]["progress"]["status"] == "timed_out"


def test_a_cancelled_crawl_records_cancelled(monkeypatch):
    saved = []
    monkeypatch.setattr(crawler_mod, "_durable_save", lambda job_id, payload: saved.append(payload))
    c = crawler_mod.ScraplingCrawler(crawler_mod.CrawlConfig(per_domain_delay_ms=0, checkpoint_dir="/tmp/_t_vo05", depth="deep", max_pages=6, job_id="job_c"))
    c._http_get = lambda url, max_bytes=None, html_only=False: (200, PLUMBER_PAGES[url]) if url in PLUMBER_PAGES else (404, "")  # type: ignore[method-assign]
    c._is_allowed_by_robots = lambda url: True  # type: ignore[method-assign]
    c.on_progress = lambda partial, known: c.cancel()
    asyncio.new_event_loop().run_until_complete(c.crawl(PLUMBER + "/", job_id="job_c"))
    assert saved[-1]["progress"]["status"] == "cancelled"


# -- browser limit ----------------------------------------------------------------------------------------------------------------

def test_a_render_that_cannot_get_a_browser_slot_falls_back_to_static_html(monkeypatch):
    c = crawler_mod.ScraplingCrawler(crawler_mod.CrawlConfig())
    c.BROWSER_SLOT_WAIT_S = 0.05
    assert crawler_mod._BROWSER_SLOTS.acquire(timeout=1)
    try:
        assert c._render_sync("https://x.example/") is None
        assert c._rendered_pages == 0  # no browser was started, so the per-crawl count is untouched
    finally:
        crawler_mod._BROWSER_SLOTS.release()


def test_worker_reports_the_new_features():
    info = worker.build_info()
    assert {"provenance", "result_cache", "host_throttle", "progress_state", "browser_limit"} <= set(info["features"])
    assert info["version"] == "2026.12.28"


# -- stable asset ids ------------------------------------------------------------------------------------------------------------

def test_asset_ids_are_the_same_on_every_read_of_the_site():
    first = {a["source_url"]: a["id"] for a in crawl(PLUMBER, PLUMBER_PAGES)["discovered_assets"]}
    second = {a["source_url"]: a["id"] for a in crawl(PLUMBER, PLUMBER_PAGES)["discovered_assets"]}
    assert first and first == second and len(set(first.values())) == len(first)
    assert all(i == crawler_mod.stable_asset_id(u) for u, i in first.items())
