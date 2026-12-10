"""The JavaScript renderer must check every request the browser makes, not only the first and last address."""
import sys
import types

import crawler
from crawler import ScraplingCrawler  # noqa: F401  (name of the crawler class is resolved below)


def _crawler():
    cls = [v for v in vars(crawler).values() if isinstance(v, type) and hasattr(v, "_render_sync")][0]
    obj = cls.__new__(cls)
    obj._rendered_pages = 0
    return obj


class FakeRoute:
    def __init__(self, url):
        self.request = types.SimpleNamespace(url=url)
        self.action = None

    def fallback(self):
        self.action = "continue"

    def abort(self, reason):
        self.action = "abort"


class FakePage:
    def __init__(self):
        self.handler = None

    def route(self, pattern, handler):
        assert pattern == "**/*"
        self.handler = handler


def _install(monkeypatch, run_setup=True, final_url="https://shop.example/"):
    holder = {}

    class FakeFetcher:
        @staticmethod
        def fetch(url, **kw):
            if run_setup:
                page = FakePage()
                kw["page_setup"](page)
                holder["page"] = page
            return types.SimpleNamespace(url=final_url, status=200, html_content="<html><body>" + "x" * 700 + "</body></html>")

    mod = types.ModuleType("scrapling.fetchers")
    mod.StealthyFetcher = FakeFetcher
    monkeypatch.setitem(sys.modules, "scrapling.fetchers", mod)
    return holder


def test_private_and_non_http_requests_are_aborted_public_ones_continue(monkeypatch):
    monkeypatch.setattr(crawler, "validate_url", lambda u: u if "169.254" not in u and "10.0.0.5" not in u else (_ for _ in ()).throw(ValueError("unsafe")))
    holder = _install(monkeypatch)
    assert _crawler()._render_sync("https://shop.example/") is not None
    h = holder["page"].handler
    outcomes = {}
    for u in ("https://cdn.example/app.js", "http://169.254.169.254/latest/meta-data/", "http://10.0.0.5:8080/admin", "data:image/png;base64,AAAA"):
        r = FakeRoute(u)
        h(r)
        outcomes[u] = r.action
    assert outcomes["https://cdn.example/app.js"] == "continue"
    assert outcomes["http://169.254.169.254/latest/meta-data/"] == "abort"
    assert outcomes["http://10.0.0.5:8080/admin"] == "abort"
    assert outcomes["data:image/png;base64,AAAA"] == "continue"  # never touches the network


def test_an_origin_is_only_checked_once(monkeypatch):
    calls = []
    monkeypatch.setattr(crawler, "validate_url", lambda u: calls.append(u) or u)
    holder = _install(monkeypatch)
    _crawler()._render_sync("https://shop.example/")
    for path in ("a.js", "b.js", "c.png"):
        holder["page"].handler(FakeRoute(f"https://cdn.example/{path}"))
    assert sum(1 for u in calls if u.startswith("https://cdn.example")) == 1


def test_a_render_whose_guard_never_installed_is_not_used(monkeypatch):
    monkeypatch.setattr(crawler, "validate_url", lambda u: u)
    _install(monkeypatch, run_setup=False)  # Scrapling only logs a failed page_setup
    assert _crawler()._render_sync("https://shop.example/") is None
