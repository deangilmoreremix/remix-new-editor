"""CAPTCHA / auth-wall detection must recognise real challenge pages, not pages that merely mention the words; per-job usage metering."""
import asyncio
import os
import sys
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import crawler as crawler_mod  # noqa: E402
from crawler import CrawlConfig, ScraplingCrawler  # noqa: E402
from schemas import JobUsage  # noqa: E402
from security import detect_challenge, is_captcha_or_block  # noqa: E402

LOREM = "We repair boilers, fit bathrooms and unblock drains across Austin. " * 30

# A normal, content-rich page that mentions every trigger word the old check used.
NORMAL = f"""<html><head><title>Acme Plumbing | Blocked drains, 403 Forbidden Street</title>
<script src="https://cdnjs.cloudflare.com/ajax/libs/jquery/3.7.1/jquery.min.js"></script></head><body>
<nav><a href="/login">Sign in to continue your booking</a><a href="/account">Login</a></nav>
<h1>Blocked drains? Access denied to clean water? We fix it.</h1>
<p>Our site is protected by Cloudflare. Our shop is at 403 Forbidden Street. Rate limit your water use. Unauthorized pipework is dangerous.</p>
<p>Please verify you are human-friendly: we answer the phone, 24/7. Captcha-free booking, no bots, no 429 errors.</p>
<form action="/contact"><div class="g-recaptcha" data-sitekey="x"></div><input type="submit"></form>
<p>{LOREM}</p></body></html>"""

CLOUDFLARE_INTERSTITIAL = """<!DOCTYPE html><html lang="en-US"><head><title>Just a moment...</title>
<meta http-equiv="refresh" content="390"></head><body class="no-js"><div class="main-wrapper" role="main"><h1>example.com</h1>
<h2 id="challenge-running">Checking if the site connection is secure</h2><div id="challenge-form"></div></div>
<script>(function(){window._cf_chl_opt={cvId:'3'};var a=document.createElement('script');a.src='/cdn-cgi/challenge-platform/h/b/orchestrate/chl_page/v1';})();</script></body></html>"""

CLOUDFLARE_BLOCK = """<html><head><title>Attention Required! | Cloudflare</title></head><body><h1>Sorry, you have been blocked</h1>
<p>You are unable to access example.com</p><p>Cloudflare Ray ID: 8abc</p></body></html>"""

RECAPTCHA_WALL = '<html><head><title>Verify</title></head><body><p>Please verify you are human.</p><div class="g-recaptcha" data-sitekey="k"></div></body></html>'
LOGIN_WALL = '<html><body><h1>Sign in to continue</h1><form><input type="password" name="p"></form></body></html>'
DATADOME = '<html><body><iframe src="https://geo.captcha-delivery.com/captcha/?initialCid=x"></iframe></body></html>'


def test_normal_page_mentioning_cloudflare_403_blocked_and_captcha_is_not_a_challenge():
    assert detect_challenge(NORMAL) is None
    assert detect_challenge(NORMAL, 200) is None
    assert is_captcha_or_block(NORMAL) is False


def test_normal_page_with_recaptcha_contact_form_and_login_link_is_fine():
    page = f'<html><body><a href="/login">Log in to view your orders</a><div class="g-recaptcha"></div><p>{LOREM}</p></body></html>'
    assert detect_challenge(page, 200) is None


def test_real_challenge_pages_are_detected():
    assert detect_challenge(CLOUDFLARE_INTERSTITIAL, 403).startswith("challenge-")
    assert detect_challenge(CLOUDFLARE_INTERSTITIAL, 200).startswith("challenge-")  # even a 200 interstitial
    assert detect_challenge(CLOUDFLARE_BLOCK, 403) is not None
    assert detect_challenge(CLOUDFLARE_BLOCK, 200) is not None  # vendor title on a tiny body
    assert detect_challenge(DATADOME, 200) is not None
    assert detect_challenge(RECAPTCHA_WALL, 200) is not None


def test_auth_walls_and_status_codes():
    assert detect_challenge(LOGIN_WALL, 200) == "auth-wall"
    assert detect_challenge(NORMAL, 401) == "http-401"  # a 401 is an auth wall whatever the body says
    assert detect_challenge("", 403) == "http-403-empty-body"
    assert detect_challenge("<html><body>Forbidden</body></html>", 403) is not None
    assert detect_challenge("<html><body>Too many requests, slow down.</body></html>", 429) is not None
    # A big real page served with an odd status is not called a challenge by status alone.
    assert detect_challenge(NORMAL, 403) is None


def test_legacy_behaviour_kept_for_stub_pages():
    assert is_captcha_or_block("<html>captcha verification required</html>") is True
    assert is_captcha_or_block("<html>access denied</html>") is True
    assert is_captcha_or_block("<html>welcome to our business</html>") is False
    assert is_captcha_or_block("") is False


def test_crawl_does_not_stop_on_a_normal_page_that_mentions_cloudflare(monkeypatch):
    monkeypatch.setattr(crawler_mod, "validate_url", lambda u: None)
    c = ScraplingCrawler(CrawlConfig(per_domain_delay_ms=0, checkpoint_dir="/tmp/_t_ckpt2"))
    c._http_get = lambda url, max_bytes=None, html_only=False: (200, NORMAL) if url == "https://a.example/" else (404, "")  # type: ignore[method-assign]
    c._is_allowed_by_robots = lambda url: True  # type: ignore[method-assign]
    out = asyncio.new_event_loop().run_until_complete(c.crawl("https://a.example/"))
    assert out.error is None and out.pages_crawled == 1 and out.blocked_reason is None


def test_crawl_stops_on_a_real_challenge_and_says_why(monkeypatch):
    monkeypatch.setattr(crawler_mod, "validate_url", lambda u: None)
    c = ScraplingCrawler(CrawlConfig(per_domain_delay_ms=0, checkpoint_dir="/tmp/_t_ckpt2"))
    c._http_get = lambda url, max_bytes=None, html_only=False: (403, CLOUDFLARE_INTERSTITIAL)  # type: ignore[method-assign]
    c._is_allowed_by_robots = lambda url: True  # type: ignore[method-assign]
    out = asyncio.new_event_loop().run_until_complete(c.crawl("https://a.example/"))
    assert out.error == "Site blocks automated access (CAPTCHA / auth wall)"
    assert out.blocked_reason and out.blocked_reason.startswith("challenge-") and out.pages_blocked == 1


def test_plain_unreachable_homepage_is_still_reported_as_a_fetch_failure(monkeypatch):
    monkeypatch.setattr(crawler_mod, "validate_url", lambda u: None)
    c = ScraplingCrawler(CrawlConfig(per_domain_delay_ms=0, checkpoint_dir="/tmp/_t_ckpt2"))
    c._http_get = lambda url, max_bytes=None, html_only=False: (404, "<html><body>Not found</body></html>")  # type: ignore[method-assign]
    c._is_allowed_by_robots = lambda url: True  # type: ignore[method-assign]
    out = asyncio.new_event_loop().run_until_complete(c.crawl("https://a.example/"))
    assert out.error == "Homepage could not be fetched" and out.blocked_reason is None


# ── Usage metering ───────────────────────────────────────────────────────────

class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        body = (b"<html><body>" + b"x" * 1000 + b"</body></html>")
        self.send_response(200)
        self.send_header("Content-Type", "text/html")
        self.end_headers()
        self.wfile.write(body)


def test_bytes_fetched_counts_real_response_bytes(monkeypatch):
    server = HTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    real = crawler_mod.validate_url_pinned
    # Allow only the loopback fixture itself; every other hop uses the real check (the fetch is pinned to a validated address).
    monkeypatch.setattr(crawler_mod, "validate_url_pinned",
                        lambda u: (u, "127.0.0.1", "127.0.0.1") if u.startswith("http://127.0.0.1:") else real(u))
    c = ScraplingCrawler(CrawlConfig())
    base = f"http://127.0.0.1:{server.server_port}"
    assert c._fetch_sync(base + "/a") is not None
    assert c._bytes_fetched == len(b"<html><body>") + 1000 + len(b"</body></html>")
    c._fetch_sync(base + "/b")
    assert c._bytes_fetched == 2 * (12 + 1000 + 14)
    server.shutdown()


def test_job_usage_model_defaults_and_crawl_result_usage(monkeypatch):
    assert JobUsage().model_dump() == {"pages_crawled": 0, "bytes_fetched": 0, "duration_ms": 0, "pages_blocked": 0, "pages_fetched": 0, "elapsed_seconds": 0.0, "mode": ""}  # the last three are the remix-new-editor names, kept (VO-05 parity)
    monkeypatch.setattr(crawler_mod, "validate_url", lambda u: None)
    c = ScraplingCrawler(CrawlConfig(per_domain_delay_ms=0, checkpoint_dir="/tmp/_t_ckpt2"))
    c._bytes_fetched = 4321  # what _http_get would have accumulated
    c._http_get = lambda url, max_bytes=None, html_only=False: (200, NORMAL) if url == "https://a.example/" else (404, "")  # type: ignore[method-assign]
    c._is_allowed_by_robots = lambda url: True  # type: ignore[method-assign]
    out = asyncio.new_event_loop().run_until_complete(c.crawl("https://a.example/"))
    assert out.bytes_fetched == 4321 and out.pages_crawled == 1 and out.duration_ms >= 0
