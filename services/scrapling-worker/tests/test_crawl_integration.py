"""End-to-end crawl against a faked HTTP layer (no network): Shopify catalog, brand CSS, junk filter, 429 backoff."""
import asyncio
import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import crawler as crawler_mod  # noqa: E402
from crawler import CrawlConfig, ScraplingCrawler  # noqa: E402

HOME = """<html><head><title>Acme</title>
<link rel="stylesheet" href="/theme.css"><link rel="stylesheet" href="https://evil.example/x.css">
<style>:root{--primary:#8B272D} body{font-family:'Playfair Display',serif}</style>
<script src="https://cdn.shopify.com/s/files/x.js"></script></head>
<body><img src="https://a.example/hero.jpg" width="900" height="500" alt="hero">
<img src="https://a.example/1x1.gif" width="1" height="1"><img src="https://www.google-analytics.com/collect?v=1">
</body></html>"""
CATALOG = json.dumps({"products": [{"title": "Brass Faucet", "handle": "brass-faucet", "variants": [{"price": "49.00"}], "images": [{"src": "https://cdn.shopify.com/f.jpg"}]}]})
CSS = "h1{font-family:'Inter',sans-serif;color:#264638} a{color:#264638}"


def make(fake_get, **cfg):
    c = ScraplingCrawler(CrawlConfig(per_domain_delay_ms=0, checkpoint_dir="/tmp/_t_ckpt", **cfg))
    c._http_get = fake_get  # type: ignore[method-assign]
    c._is_allowed_by_robots = lambda url: True  # type: ignore[method-assign]
    return c


def run(coro):
    return asyncio.new_event_loop().run_until_complete(coro)


def test_shopify_catalog_brand_css_and_junk_filter(monkeypatch):
    seen = []
    def fake_get(url, max_bytes=None, html_only=False):
        seen.append(url)
        if url.endswith("/products.json?limit=60"):
            return 200, CATALOG
        if url.endswith("/theme.css"):
            return 200, CSS
        if url == "https://a.example/":
            return 200, HOME
        return 404, ""
    monkeypatch.setattr(crawler_mod, "validate_url", lambda u: None)
    c = make(fake_get, depth="complete_profile")
    out = run(c.crawl("https://a.example/"))
    prof = out.business_profile
    assert [p.name for p in prof.products][:1] == ["Brass Faucet"] and prof.products[0].price == "49.00"
    shop = [a for a in out.assets if a.extraction_method == "shopify_products_json"]
    assert shop and shop[0].related_name == "Brass Faucet" and shop[0].source_page == "https://a.example/products/brass-faucet"
    urls = {a.source_url for a in out.assets}
    assert "https://a.example/hero.jpg" in urls
    assert "https://a.example/1x1.gif" not in urls and not any("google-analytics" in u for u in urls)
    assert prof.brand.typography.startswith("Playfair Display") and "Inter" in prof.brand.typography
    assert prof.brand.primary_color == "#8b272d" and "#264638" in prof.brand.palette
    assert "https://evil.example/x.css" not in seen  # another host's stylesheet is never fetched


def test_quick_depth_never_fetches_catalog_or_css(monkeypatch):
    seen = []
    def fake_get(url, max_bytes=None, html_only=False):
        seen.append(url)
        return (200, HOME) if url == "https://a.example/" else (404, "")
    monkeypatch.setattr(crawler_mod, "validate_url", lambda u: None)
    out = run(make(fake_get, depth="quick").crawl("https://a.example/"))
    assert not any("products.json" in u or u.endswith(".css") for u in seen)
    assert out.business_profile is None


def test_429_backs_off_once_and_slows_the_rest(monkeypatch):
    calls = {"n": 0}
    sleeps = []
    def fake_get(url, max_bytes=None, html_only=False):
        calls["n"] += 1
        return (429, "") if calls["n"] == 1 else (200, "<html>ok</html>")
    monkeypatch.setattr(crawler_mod.time, "sleep", lambda s: sleeps.append(s))
    c = make(fake_get)
    c._retry_after = 3.0
    assert c._fetch_sync("https://a.example/") == "<html>ok</html>"
    assert sleeps == [3.0] and calls["n"] == 2
    assert c._throttle_s == 1.0
    assert c._crawl_delay_s("https://a.example/x") >= 1.0


def test_retry_after_is_capped(monkeypatch):
    sleeps = []
    monkeypatch.setattr(crawler_mod.time, "sleep", lambda s: sleeps.append(s))
    c = make(lambda *a, **k: (503, ""))
    c._retry_after = 3600.0
    assert c._fetch_sync("https://a.example/") is None
    assert sleeps == [ScraplingCrawler.MAX_RETRY_AFTER_S]
