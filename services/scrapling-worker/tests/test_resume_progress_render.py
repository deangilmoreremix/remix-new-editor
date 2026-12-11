"""Resume keeps its state, Deep returns its profile, progress is reported while crawling, JS pages are rendered (no network)."""
import asyncio
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import crawler as crawler_mod  # noqa: E402
import durable_checkpoint  # noqa: E402
from crawler import CrawlConfig, CrawlResult, ScraplingCrawler  # noqa: E402
from schemas import BusinessProfile, DiscoveredAsset  # noqa: E402

HOME = """<html><body><a href="/about">About</a><a href="/services">Services</a>
<img src="https://a.example/hero.jpg" width="900" height="500" alt="hero"></body></html>"""
ABOUT = "<html><body><h1>About us</h1><p>We have fixed boilers since 1998.</p></body></html>"
SERVICES = "<html><body><h1>Services</h1><img src='https://a.example/s.jpg' width='800' height='500' alt='boiler service'></body></html>"
PAGES = {"https://a.example/": HOME, "https://a.example/about": ABOUT, "https://a.example/services": SERVICES}


def make(seen, **cfg):
    def fake_get(url, max_bytes=None, html_only=False):
        seen.append(url)
        return (200, PAGES[url]) if url in PAGES else (404, "")
    c = ScraplingCrawler(CrawlConfig(per_domain_delay_ms=0, checkpoint_dir="/tmp/_t_ckpt2", **cfg))
    c._http_get = fake_get  # type: ignore[method-assign]
    c._is_allowed_by_robots = lambda url: True  # type: ignore[method-assign]
    return c


def run(coro):
    return asyncio.new_event_loop().run_until_complete(coro)


def test_deep_returns_business_profile(monkeypatch):
    monkeypatch.setattr(crawler_mod, "validate_url", lambda u: None)
    out = run(make([], depth="deep").crawl("https://a.example/"))
    assert out.business_profile is not None


def test_quick_has_no_profile(monkeypatch):
    monkeypatch.setattr(crawler_mod, "validate_url", lambda u: None)
    assert run(make([], depth="quick").crawl("https://a.example/")).business_profile is None


def test_resume_skips_visited_pages_and_keeps_counts_and_assets(monkeypatch):
    monkeypatch.setattr(crawler_mod, "validate_url", lambda u: None)
    seen: list[str] = []
    c = make(seen, depth="deep")
    earlier = DiscoveredAsset(source_url="https://a.example/earlier.jpg", preview_url="https://a.example/earlier.jpg", category="product")
    c._visited = {"https://a.example/", "https://a.example/about"}
    c._fingerprints = {c._fingerprint(u) for u in c._visited}
    base = CrawlResult(website_url="https://a.example/", pages_crawled=2, raw_candidates=5, assets=[earlier])
    out = run(c._continue_crawl(base))
    assert seen.count("https://a.example/about") == 0          # already visited: not fetched again
    assert "https://a.example/services" in seen                 # the page that was left is fetched
    assert out.pages_crawled == 3                               # 2 earlier + 1 new, the homepage is not counted twice
    assert "https://a.example/earlier.jpg" in {a.source_url for a in out.assets}


def test_resume_fills_profile_gaps_from_the_earlier_run(monkeypatch):
    monkeypatch.setattr(crawler_mod, "validate_url", lambda u: None)
    c = make([], depth="deep")
    c._visited = {"https://a.example/", "https://a.example/about"}
    c._fingerprints = {c._fingerprint(u) for u in c._visited}
    earlier = BusinessProfile(name="Acme Boilers", about_text="Since 1998")
    base = CrawlResult(website_url="https://a.example/", pages_crawled=2, business_profile=earlier)
    out = run(c._continue_crawl(base))
    assert out.business_profile.name == "Acme Boilers"


def test_progress_is_reported_while_crawling(monkeypatch):
    monkeypatch.setattr(crawler_mod, "validate_url", lambda u: None)
    c = make([], depth="deep")
    reports = []
    c.on_progress = lambda r, known: reports.append((r.pages_crawled, known, len(r.assets)))
    run(c.crawl("https://a.example/"))
    assert reports and reports[0][0] == 1                       # reported straight after the homepage
    assert max(r[0] for r in reports) >= 2                      # and again as more pages arrive
    assert all(known >= pages for pages, known, _ in reports)


def test_progress_hook_failure_never_breaks_the_crawl(monkeypatch):
    monkeypatch.setattr(crawler_mod, "validate_url", lambda u: None)
    c = make([], depth="quick")
    def boom(*a): raise RuntimeError("x")
    c.on_progress = boom
    assert run(c.crawl("https://a.example/")).pages_crawled >= 1


def test_js_shell_is_rendered_only_when_enabled(monkeypatch):
    shell = '<html><body><div id="root"></div></body></html>'
    calls = []
    c = make([], depth="quick", render_js=True)
    c._http_get = lambda url, max_bytes=None, html_only=False: (200, shell)  # type: ignore[method-assign]
    c._render_sync = lambda url: calls.append(url) or "<html><body>rendered content " + "x" * 600 + "</body></html>"  # type: ignore[method-assign]
    assert "rendered content" in c._fetch_sync("https://a.example/")
    off = make([], depth="quick", render_js=False)
    off._http_get = c._http_get  # type: ignore[method-assign]
    off._render_sync = lambda url: calls.append("never") or "x"  # type: ignore[method-assign]
    assert off._fetch_sync("https://a.example/") == shell
    assert calls == ["https://a.example/"]


def test_render_failure_falls_back_to_static_html():
    shell = '<html><body><div id="root"></div></body></html>'
    c = make([], depth="quick", render_js=True)
    c._http_get = lambda url, max_bytes=None, html_only=False: (200, shell)  # type: ignore[method-assign]
    c._render_sync = lambda url: None  # type: ignore[method-assign]
    assert c._fetch_sync("https://a.example/") == shell


def test_render_is_capped_per_crawl():
    c = make([], depth="quick", render_js=True)
    c._rendered_pages = ScraplingCrawler.MAX_RENDERED_PAGES
    assert c._render_sync("https://a.example/") is None


def test_durable_save_upserts_a_row_keyed_by_job_id(monkeypatch):
    written = {}
    class Table:
        def upsert(self, row, on_conflict=None): written.update(row=row, on_conflict=on_conflict); return self
        def execute(self): return self
    class Client:
        def table(self, name): written["table"] = name; return Table()
    monkeypatch.setattr(durable_checkpoint, "_client", lambda: Client())
    durable_checkpoint._write("job_1", {"website_url": "https://a.example/", "pages_crawled": 2})
    assert written["table"] == "scrapling_crawl_checkpoints" and written["on_conflict"] == "job_id"
    assert written["row"]["job_id"] == "job_1" and written["row"]["payload"]["pages_crawled"] == 2
    assert isinstance(written["row"]["updated_at"], str)        # an ISO timestamp, not the old float


def test_durable_load_returns_payload(monkeypatch):
    class Q:
        def select(self, *_): return self
        def eq(self, *_): return self
        def limit(self, *_): return self
        def execute(self):
            class R: data = [{"payload": {"visited": ["u"]}}]
            return R()
    class Client:
        def table(self, name): return Q()
    monkeypatch.setattr(durable_checkpoint, "_client", lambda: Client())
    assert durable_checkpoint.load_checkpoint("job_1") == {"visited": ["u"]}
    monkeypatch.setattr(durable_checkpoint, "_client", lambda: None)
    assert durable_checkpoint.load_checkpoint("job_1") is None


CATALOG_HOME = "<html><body><a href='/shop'>Shop</a></body></html>"
CATALOG = "<html><body><h1>Shop</h1><a href='/products/boiler-one'>Boiler One</a></body></html>"
PRODUCT = "<html><body><h1>Boiler One</h1><img src='https://a.example/boiler.jpg' width='800' height='600' alt='Boiler One'></body></html>"


def test_resume_schedules_pages_linked_only_from_a_page_already_read(monkeypatch):
    """After a restart the catalog page is restored but its links were never saved: the product page must still be fetched."""
    monkeypatch.setattr(crawler_mod, "validate_url", lambda u: None)
    seen: list[str] = []
    pages = {"https://a.example/": CATALOG_HOME, "https://a.example/shop": CATALOG, "https://a.example/products/boiler-one": PRODUCT}

    def fake_get(url, max_bytes=None, html_only=False):
        seen.append(url)
        return (200, pages[url]) if url in pages else (404, "")

    c = ScraplingCrawler(CrawlConfig(per_domain_delay_ms=0, checkpoint_dir="/tmp/_t_ckpt3", depth="deep"))
    c._http_get = fake_get  # type: ignore[method-assign]
    c._is_allowed_by_robots = lambda url: True  # type: ignore[method-assign]
    c._visited = {"https://a.example/", "https://a.example/shop"}
    c._pages = {"https://a.example/shop": CATALOG}
    c._fingerprints = {c._fingerprint(u) for u in c._visited}
    base = CrawlResult(website_url="https://a.example/", pages_crawled=2)
    run(c._continue_crawl(base))
    assert seen.count("https://a.example/shop") == 0                        # not read twice
    assert "https://a.example/products/boiler-one" in seen                  # reached through the restored page's link
