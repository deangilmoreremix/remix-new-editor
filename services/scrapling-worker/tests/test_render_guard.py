"""The JavaScript renderer must not let the browser open its own connections: every request is fetched here, to the
address that was validated for it, and handed to the browser."""
import sys
import types

import httpx

import crawler
from crawler import ScraplingCrawler  # noqa: F401  (name of the crawler class is resolved below)


def _crawler(transport=None):
    cls = [v for v in vars(crawler).values() if isinstance(v, type) and hasattr(v, "_render_sync")][0]
    obj = cls.__new__(cls)
    obj._rendered_pages = 0
    obj._transport = transport
    return obj


class FakeRoute:
    def __init__(self, url, method="GET", headers=None):
        self.request = types.SimpleNamespace(url=url, method=method, headers=headers or {})
        self.action = None
        self.fulfilled = None

    def fallback(self):
        self.action = "continue"

    def abort(self, reason):
        self.action = "abort"

    def fulfill(self, status=None, headers=None, body=None):
        self.action = "fulfill"
        self.fulfilled = (status, headers, body)


class FakePage:
    def __init__(self):
        self.handler = None
        self.ws_handler = None

    def route(self, pattern, handler):
        assert pattern == "**/*"
        self.handler = handler

    def route_web_socket(self, pattern, handler):
        assert pattern == "**/*"
        self.ws_handler = handler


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


def _pinned(monkeypatch, answers):
    """validate_url_pinned stand-in: `answers` maps a host to the address it resolves to (None = refused as unsafe)."""
    seen = []

    def fake(url):
        host = url.split("/")[2].split(":")[0]
        seen.append(host)
        addr = answers[host]
        if addr is None:
            raise crawler.SSRFError("unsafe")
        return url, host, addr

    monkeypatch.setattr(crawler, "validate_url_pinned", fake)
    return seen


def _ok_transport(log):
    def handler(request: httpx.Request) -> httpx.Response:
        log.append((str(request.url), request.headers.get("host"), request.headers.get("cookie")))
        return httpx.Response(200, headers={"content-type": "text/css", "set-cookie": "a=b"}, content=b"body{}")
    return httpx.MockTransport(handler)


def test_public_requests_are_fetched_here_private_and_non_http_ones_are_refused(monkeypatch):
    monkeypatch.setattr(crawler, "validate_url", lambda u: u)
    _pinned(monkeypatch, {"cdn.example": "93.184.216.34", "169.254.169.254": None, "10.0.0.5": None, "shop.example": "93.184.216.34"})
    log = []
    holder = _install(monkeypatch)
    assert _crawler(_ok_transport(log))._render_sync("https://shop.example/") is not None
    h = holder["page"].handler
    outcomes = {}
    for u in ("https://cdn.example/app.css", "http://169.254.169.254/latest/meta-data/", "http://10.0.0.5:8080/admin", "data:image/png;base64,AAAA"):
        r = FakeRoute(u)
        h(r)
        outcomes[u] = r
    ok = outcomes["https://cdn.example/app.css"]
    assert ok.action == "fulfill" and ok.fulfilled[0] == 200 and ok.fulfilled[2] == b"body{}"
    assert "set-cookie" not in {k.lower() for k in ok.fulfilled[1]}  # nothing is stored in the browser from a fetched response
    assert outcomes["http://169.254.169.254/latest/meta-data/"].action == "abort"
    assert outcomes["http://10.0.0.5:8080/admin"].action == "abort"
    assert outcomes["data:image/png;base64,AAAA"].action == "continue"  # never touches the network
    assert [u for u, _, _ in log] == ["https://93.184.216.34/app.css"]  # connected to the validated address, never to the name


def test_every_request_is_checked_again_and_connects_to_the_address_it_was_checked_for(monkeypatch):
    monkeypatch.setattr(crawler, "validate_url", lambda u: u)
    answers = {"rebind.example": "93.184.216.34", "shop.example": "93.184.216.34"}
    seen = _pinned(monkeypatch, answers)
    log = []
    holder = _install(monkeypatch)
    c = _crawler(_ok_transport(log))
    c._render_sync("https://shop.example/")
    first = FakeRoute("https://rebind.example/a.js")
    holder["page"].handler(first)
    answers["rebind.example"] = None  # the name now points somewhere private
    second = FakeRoute("https://rebind.example/b.js")
    holder["page"].handler(second)
    assert first.action == "fulfill" and second.action == "abort"
    assert seen.count("rebind.example") == 2  # no cached approval for the origin
    assert [u for u, _, _ in log] == ["https://93.184.216.34/a.js"]


def test_only_get_and_head_are_allowed_and_cookies_and_credentials_are_not_forwarded(monkeypatch):
    monkeypatch.setattr(crawler, "validate_url", lambda u: u)
    _pinned(monkeypatch, {"shop.example": "93.184.216.34"})
    log = []
    holder = _install(monkeypatch)
    _crawler(_ok_transport(log))._render_sync("https://shop.example/")
    post = FakeRoute("https://shop.example/api", method="POST")
    holder["page"].handler(post)
    assert post.action == "abort" and log == []
    get = FakeRoute("https://shop.example/x.css", headers={"Cookie": "session=1", "Authorization": "Bearer t", "Accept": "text/css"})
    holder["page"].handler(get)
    assert get.action == "fulfill" and log[0][2] is None


def test_a_response_that_is_too_large_is_refused_not_cut(monkeypatch):
    monkeypatch.setattr(crawler, "validate_url", lambda u: u)
    _pinned(monkeypatch, {"shop.example": "93.184.216.34"})
    holder = _install(monkeypatch)
    c = _crawler(httpx.MockTransport(lambda r: httpx.Response(200, content=b"x" * 50)))
    c.MAX_BROWSER_RESPONSE_BYTES = 10
    c._render_sync("https://shop.example/")
    r = FakeRoute("https://shop.example/big.js")
    holder["page"].handler(r)
    assert r.action == "abort"


def test_web_sockets_are_closed_without_connecting(monkeypatch):
    monkeypatch.setattr(crawler, "validate_url", lambda u: u)
    holder = _install(monkeypatch)
    _crawler()._render_sync("https://shop.example/")
    closed = []
    holder["page"].ws_handler(types.SimpleNamespace(close=lambda: closed.append(True)))
    assert closed == [True]


def test_a_render_whose_guard_never_installed_is_not_used(monkeypatch):
    monkeypatch.setattr(crawler, "validate_url", lambda u: u)
    _install(monkeypatch, run_setup=False)  # Scrapling only logs a failed page_setup
    assert _crawler()._render_sync("https://shop.example/") is None
