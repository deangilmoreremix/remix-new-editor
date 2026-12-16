"""Regression tests for the Kilo review findings: IPv4-mapped IPv6, cancel stickiness, request validation, link rounds."""
import asyncio
import pytest
from pydantic import ValidationError

from security import is_blocked_address
from schemas import DiscoverAssetsRequest
import app as worker_app
import crawler as crawler_mod
from crawler import CrawlConfig, ScraplingCrawler


def test_ipv4_mapped_ipv6_is_judged_by_embedded_ipv4():
    assert is_blocked_address("::ffff:169.254.169.254")
    assert is_blocked_address("::ffff:127.0.0.1")
    assert is_blocked_address("::ffff:10.0.0.5")
    assert not is_blocked_address("::ffff:93.184.216.34")


def test_request_rejects_unknown_depth_and_categories():
    with pytest.raises(ValidationError):
        DiscoverAssetsRequest(website_url="https://a.example", depth="deeep")
    with pytest.raises(ValidationError):
        DiscoverAssetsRequest(website_url="https://a.example", categories=["logo", "nope"])
    ok = DiscoverAssetsRequest(website_url="https://a.example", depth="deep", categories=["logo", "product"])
    assert ok.depth == "deep"


def test_cancel_before_start_is_not_overwritten(monkeypatch):
    class FakeCrawler:
        config = CrawlConfig(depth="deep")
        async def crawl(self, url, job_id=None):
            from crawler import CrawlResult
            return CrawlResult(website_url=url, pages_crawled=2)

    job = {"status": "cancelled"}
    worker_app.JOBS["j-cancel"] = job
    worker_app.CRAWLERS["j-cancel"] = FakeCrawler()
    asyncio.run(worker_app._run_crawl("j-cancel", "https://a.example"))
    assert job["status"] == "cancelled"
    assert job["result"]["pages_crawled"] == 2  # partial result is kept
    worker_app.JOBS.pop("j-cancel", None)


def test_pages_found_while_crawling_are_visited(monkeypatch):
    pages = {
        "https://a.example/": '<a href="/shop">s</a>',
        "https://a.example/shop": '<a href="/shop/widget">w</a>',
        "https://a.example/shop/widget": '<img src="https://a.example/w.jpg" width="800" height="600" alt="Widget">',
    }
    c = ScraplingCrawler(CrawlConfig(depth="deep", max_pages=8))
    fetched = []

    async def fake_fetch(url):
        fetched.append(url)
        return pages.get(url)

    monkeypatch.setattr(crawler_mod, "validate_url", lambda u: None)
    monkeypatch.setattr(c, "_fetch", fake_fetch)
    monkeypatch.setattr(c, "_is_allowed_by_robots", lambda u: True)
    monkeypatch.setattr(c, "_crawl_delay_s", lambda u: 0)
    asyncio.run(c.crawl("https://a.example/"))
    assert "https://a.example/shop/widget" in fetched
