"""A site that redirects example.com to www.example.com publishes links on the other name; they are the same site."""
from crawler import ScraplingCrawler, CrawlConfig, _site_key


def _crawler() -> ScraplingCrawler:
    return ScraplingCrawler(CrawlConfig())


def test_site_key_ignores_www_and_case():
    assert _site_key("WWW.Example.com") == "example.com"
    assert _site_key("example.com") == "example.com"
    assert _site_key(None) == ""


def test_links_on_the_www_name_are_kept_when_the_bare_name_was_entered():
    html = '<a href="https://www.example.com/services">S</a><a href="/about">A</a><a href="https://other.com/x">X</a>'
    links = _crawler()._extract_links("https://example.com/", html)
    assert "https://www.example.com/services" in links
    assert "https://example.com/about" in links
    assert not any("other.com" in u for u in links)


def test_links_on_the_bare_name_are_kept_when_www_was_entered():
    html = '<a href="https://example.com/contact">C</a><a href="https://sub.example.com/x">X</a>'
    links = _crawler()._extract_links("https://www.example.com/", html)
    assert links == ["https://example.com/contact"]
