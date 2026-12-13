"""
Unit tests for the Scrapling Beam discovery worker.
Run with: pytest tests/
"""

import sys
import os

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from security import (
    validate_url,
    validate_redirect,
    is_blocked_hostname,
    is_blocked_address,
    is_captcha_or_block,
    SSRFError,
)
from crawler import ScraplingCrawler, CrawlConfig


# ── SSRF tests ──────────────────────────────────────────────────────────────

def test_validate_url_rejects_private_ip():
    for url in [
        "http://127.0.0.1/",
        "http://10.0.0.1/",
        "http://192.168.1.1/",
        "http://172.16.0.1/",
        "http://169.254.169.254/",
        "http://0.0.0.0/",
    ]:
        try:
            validate_url(url)
            assert False, f"should have rejected {url}"
        except SSRFError:
            pass


def test_validate_url_rejects_private_hostnames():
    for host in ["localhost", "metadata.google.internal", "intranet", "router"]:
        assert is_blocked_hostname(host) is True


def _resolves_to_a_public_address(monkeypatch):
    """These two tests are about the rules, not about the network: answer every host name with a public address so they behave the same offline."""
    import ipaddress
    import socket

    def fake(host, *a, **k):
        try:
            ipaddress.ip_address(host)
            ip = host  # an address written as a number resolves to itself, exactly as the real resolver does
        except ValueError:
            ip = "93.184.216.34"
        return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", (ip, 0))]

    monkeypatch.setattr(socket, "getaddrinfo", fake)


def test_validate_url_allows_public_https(monkeypatch):
    _resolves_to_a_public_address(monkeypatch)
    assert validate_url("https://example.com/") == "https://example.com/"
    assert validate_url("http://example.com/page") == "http://example.com/page"


def test_validate_redirect_blocks_private_target(monkeypatch):
    _resolves_to_a_public_address(monkeypatch)
    assert validate_redirect("http://127.0.0.1/admin", "https://example.com/") is None
    assert validate_redirect("/about", "https://example.com/") == "https://example.com/about"


def test_is_captcha_or_block():
    assert is_captcha_or_block("<html>captcha verification required</html>") is True
    assert is_captcha_or_block("<html>access denied</html>") is True
    assert is_captcha_or_block("<html>welcome to our business</html>") is False


# ── Crawler config tests ────────────────────────────────────────────────────

def test_crawler_defaults():
    crawler = ScraplingCrawler(CrawlConfig())
    assert crawler.config.max_pages == 8
    assert crawler.config.depth == "quick"
    assert crawler._cancelled is False


def test_crawler_fingerprint_dedup():
    crawler = ScraplingCrawler(CrawlConfig())
    fp1 = crawler._fingerprint("https://example.com/page")
    fp2 = crawler._fingerprint("https://example.com/page")
    assert fp1 == fp2
    fp3 = crawler._fingerprint("https://example.com/other")
    assert fp1 != fp3


# ── Category classification (deterministic, credit-free) ────────────────────

def test_classify_by_url():
    crawler = ScraplingCrawler(CrawlConfig())
    assert crawler._classify_by_url("/images/logo.png", "", "") == "logo"
    assert crawler._classify_by_url("/team/jane.jpg", "", "") == "team"
    assert crawler._classify_by_url("/products/widget.jpg", "", "") == "product"
    assert crawler._classify_by_url("/services/plumbing.jpg", "", "") == "service"
    assert crawler._classify_by_url("/storefront/front.jpg", "", "") == "storefront"
    assert crawler._classify_by_url("/about/team.jpg", "", "") == "team"


def test_block_check_looks_at_visible_content_not_every_substring():
    body = "We fix every kind of blocked drain across the county. " * 40
    legit = f'<html><head><script src="https://cdnjs.cloudflare.com/x.js"></script><title>Smith Plumbing</title></head><body><p>{body}</p><p>Boiler service from $429.</p></body></html>'
    assert is_captcha_or_block(legit) is False
    form = f'<html><head><title>Contact</title></head><body><div class="g-recaptcha"></div><p>{body}</p></body></html>'
    assert is_captcha_or_block(form) is False  # a contact form with a CAPTCHA is still a real page


def test_block_check_still_catches_challenge_and_error_pages():
    cf = '<html><head><title>Just a moment...</title></head><body><div id="cf-chl-widget"></div></body></html>'
    assert is_captcha_or_block(cf) is True
    short = "<html><body><h1>Error 403</h1><p>You have been blocked.</p></body></html>"
    assert is_captcha_or_block(short) is True
    assert is_captcha_or_block('<html><head><title>Access Denied</title></head><body>' + 'x ' * 3000 + '</body></html>') is True
    assert is_captcha_or_block("<html><body>Please verify you are human</body></html>") is True


def test_ipv6_unspecified_and_discard_are_rejected():
    import pytest
    import security
    for url in ("http://[::]:80/", "http://[::]/", "http://[100::1]/"):
        with pytest.raises(security.SSRFError):
            security.validate_url_pinned(url)
