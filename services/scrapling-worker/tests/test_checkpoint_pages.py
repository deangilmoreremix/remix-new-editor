"""A resumed crawl must not lose facts that were only on pages visited before the restart."""
import asyncio
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import durable_checkpoint  # noqa: E402
from crawler import CrawlConfig, ScraplingCrawler  # noqa: E402

HOME = '<html><body><a href="/about">About</a><a href="/services">Services</a><img src="https://a.example/hero.jpg" width="900" height="500" alt="hero"></body></html>'
ABOUT = '<html><body><h1>About us</h1><p>We have fixed boilers since 1998. Call us on 555-010-2299 today for a quote on your heating.</p></body></html>'
SERVICES = "<html><body><h1>Services</h1><p>Boiler repair and gas safety checks for homes and landlords across the county.</p></body></html>"
PAGES = {"https://a.example/": HOME, "https://a.example/about": ABOUT, "https://a.example/services": SERVICES}


def make(tmp, fetched):
    def fake_get(url, max_bytes=None, html_only=False):
        fetched.append(url)
        return (200, PAGES[url]) if url in PAGES else (404, "")
    c = ScraplingCrawler(CrawlConfig(per_domain_delay_ms=0, checkpoint_dir=str(tmp), job_id=None))
    c._http_get = fake_get  # type: ignore[method-assign]
    c._is_allowed_by_robots = lambda url: True  # type: ignore[method-assign]
    return c


def run(coro):
    return asyncio.new_event_loop().run_until_complete(coro)


def test_checkpoint_carries_the_pages_and_resume_keeps_them(tmp_path, monkeypatch):
    monkeypatch.setattr(durable_checkpoint, "_write", lambda *a, **k: None)
    fetched: list[str] = []
    first = make(tmp_path, fetched)
    first._checkpoint_path = str(tmp_path / "ckpt.json")
    first._pages = {u: h for u, h in PAGES.items()}
    for u, h in PAGES.items():
        first._pack_page(u, h)
    first._visited = set(PAGES)
    from crawler import CrawlResult
    first._save_checkpoint(CrawlResult(website_url="https://a.example/"))

    import json
    data = json.loads((tmp_path / "ckpt.json").read_text())
    assert set(data["pages"]) == set(PAGES)

    second = make(tmp_path, fetched)
    second._visited = set(data["visited"])
    second._restore_pages(data)
    assert set(second._pages) == set(PAGES)  # the pages are back, so their facts are too
    assert second._visited == set(PAGES)


def test_a_visited_page_whose_content_was_not_kept_is_fetched_again(tmp_path):
    c = make(tmp_path, [])
    c._visited = {"https://a.example/", "https://a.example/about", "https://a.example/services"}
    import base64, zlib
    blob = base64.b64encode(zlib.compress(HOME.encode())).decode()
    c._restore_pages({"pages": {"https://a.example/": blob}})
    assert c._visited == {"https://a.example/"}  # /about and /services are no longer 'visited', so they are crawled again


def test_an_old_checkpoint_without_pages_behaves_as_before(tmp_path):
    c = make(tmp_path, [])
    c._visited = {"https://a.example/", "https://a.example/about"}
    c._restore_pages({"visited": ["x"]})
    assert c._visited == {"https://a.example/", "https://a.example/about"}


def test_pages_beyond_the_budget_are_left_out_not_truncated(tmp_path):
    c = make(tmp_path, [])
    c.CHECKPOINT_PAGE_BUDGET = 400
    import os as _os
    noisy = "<html><body>" + "".join(_os.urandom(2000).hex() for _ in range(3)) + "</body></html>"
    c._pack_page("https://a.example/big", noisy)
    assert "https://a.example/big" not in c._packed_pages


def test_a_page_fetched_again_after_a_resume_is_really_downloaded(tmp_path):
    """The omitted pages are un-visited, but their fingerprints used to stay, so _fetch skipped them without a request."""
    import base64, zlib
    fetched: list[str] = []
    c = make(tmp_path, fetched)
    urls = ["https://a.example/", "https://a.example/about", "https://a.example/services"]
    c._visited = set(urls)
    c._fingerprints = {c._fingerprint(u) for u in urls}  # the checkpoint recorded all three as fetched
    blob = base64.b64encode(zlib.compress(HOME.encode())).decode()
    c._restore_pages({"pages": {"https://a.example/": blob}})
    assert c._fingerprint("https://a.example/about") not in c._fingerprints
    assert c._fingerprint("https://a.example/") in c._fingerprints  # a page that was kept stays blocked
    html = run(c._fetch("https://a.example/about"))
    assert html == ABOUT
    assert "https://a.example/about" in fetched  # a request was made, not skipped
    assert run(c._fetch("https://a.example/")) is None  # the kept page is still not fetched twice
