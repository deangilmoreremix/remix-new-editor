"""Every request connects to the address that was checked, from one name lookup, and keeps the real host name."""
import socket

import httpx

from crawler import ScraplingCrawler, CrawlConfig


def _lookup(*answers):
    """A getaddrinfo that gives each call the next answer (the last one repeats) and counts the calls."""
    calls = {"n": 0}

    def fake(host, port, *a, **k):
        ip = answers[min(calls["n"], len(answers) - 1)]
        calls["n"] += 1
        return [(socket.AF_INET6 if ":" in ip else socket.AF_INET, socket.SOCK_STREAM, 6, "", (ip, 0))]

    return fake, calls


def _crawler(handler):
    c = ScraplingCrawler(CrawlConfig())
    c._transport = httpx.MockTransport(handler)
    return c


def test_pin_request_keeps_the_host_name_for_headers_and_tls():
    url, headers, ext = ScraplingCrawler._pin_request("https://shop.example.com:8443/a/b?x=1", "shop.example.com", "93.184.216.34")
    assert url == "https://93.184.216.34:8443/a/b?x=1"
    assert headers == {"Host": "shop.example.com:8443"}
    assert ext == {"sni_hostname": "shop.example.com"}


def test_pin_request_brackets_an_ipv6_address():
    url, headers, _ = ScraplingCrawler._pin_request("http://example.com/", "example.com", "2606:2800:220:1::1")
    assert url == "http://[2606:2800:220:1::1]/"
    assert headers == {"Host": "example.com"}


def test_the_request_goes_to_the_checked_address_even_if_dns_changes_afterwards(monkeypatch):
    # First lookup: a public address. Any later lookup: loopback (a rebinding answer). Only one lookup may happen.
    fake, calls = _lookup("93.184.216.34", "127.0.0.1")
    monkeypatch.setattr(socket, "getaddrinfo", fake)
    seen = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append((request.url.host, request.headers["host"], request.extensions.get("sni_hostname")))
        return httpx.Response(200, text="<html>ok</html>", headers={"content-type": "text/html"})

    status, body = _crawler(handler)._http_get("https://shop.example.com/")
    assert status == 200 and "ok" in body
    assert seen == [("93.184.216.34", "shop.example.com", "shop.example.com")]
    assert calls["n"] == 1


def test_a_private_answer_is_refused_before_any_request(monkeypatch):
    fake, _ = _lookup("127.0.0.1")
    monkeypatch.setattr(socket, "getaddrinfo", fake)
    seen = []
    status, body = _crawler(lambda r: seen.append(r) or httpx.Response(200, text="x"))._http_get("https://evil.example.com/")
    assert (status, body) == (None, "") and seen == []


def test_each_redirect_hop_is_looked_up_and_pinned_on_its_own(monkeypatch):
    answers = {"first.example.com": "93.184.216.34", "second.example.com": "93.184.216.35"}

    def fake(host, port, *a, **k):
        return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", (answers[host], 0))]

    monkeypatch.setattr(socket, "getaddrinfo", fake)
    seen = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append((request.url.host, request.headers["host"]))
        if request.headers["host"] == "first.example.com":
            return httpx.Response(302, headers={"location": "https://second.example.com/page"})
        return httpx.Response(200, text="<html>done</html>", headers={"content-type": "text/html"})

    status, body = _crawler(handler)._http_get("https://first.example.com/")
    assert status == 200 and "done" in body
    assert seen == [("93.184.216.34", "first.example.com"), ("93.184.216.35", "second.example.com")]


def test_a_redirect_to_a_private_address_is_refused(monkeypatch):
    answers = {"first.example.com": "93.184.216.34", "inner.example.com": "10.0.0.5"}

    def fake(host, port, *a, **k):
        return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", (answers[host], 0))]

    monkeypatch.setattr(socket, "getaddrinfo", fake)
    seen = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request.headers["host"])
        return httpx.Response(302, headers={"location": "https://inner.example.com/admin"})

    status, body = _crawler(handler)._http_get("https://first.example.com/")
    assert (status, body) == (None, "") and seen == ["first.example.com"]
