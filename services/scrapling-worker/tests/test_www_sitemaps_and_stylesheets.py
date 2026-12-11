"""A site that answers on both example.com and www.example.com is one site: its sitemap entries and stylesheets on either name are read,
and a different domain is still refused. Nothing here touches the network: every fetch is a fake."""
from crawler import CrawlConfig, ScraplingCrawler

SITEMAP = (
    "<urlset>"
    "<url><loc>https://www.example.com/services</loc></url>"
    "<url><loc>https://example.com/about</loc></url>"
    "<url><loc>https://other.com/x</loc></url>"
    "<url><loc>https://blog.example.com/post</loc></url>"
    "</urlset>"
)


def _crawler(responses: dict[str, tuple[int | None, str]]) -> tuple[ScraplingCrawler, list[str]]:
    crawler = ScraplingCrawler(CrawlConfig())
    asked: list[str] = []

    def fake_get(url: str, max_bytes: int | None = None, html_only: bool = False):
        asked.append(url)
        return responses.get(url, (404, ""))

    crawler._http_get = fake_get  # type: ignore[method-assign]
    return crawler, asked


def test_sitemap_entries_on_either_name_are_kept_and_other_domains_are_not():
    for entered in ("https://example.com/", "https://www.example.com/"):
        origin = entered.rstrip("/")
        crawler, _ = _crawler({origin + "/sitemap.xml": (200, SITEMAP)})
        found = crawler._sitemap_urls(entered)
        assert "https://www.example.com/services" in found, entered
        assert "https://example.com/about" in found, entered
        assert not any("other.com" in u for u in found), entered
        assert not any("blog.example.com" in u for u in found), entered


def test_a_sitemap_declared_on_the_other_name_is_followed():
    # robots.txt on the bare name points at the www sitemap: same site, so it is read.
    robots = "User-agent: *\nAllow: /\nSitemap: https://www.example.com/sitemap.xml\n"
    crawler, asked = _crawler({
        "https://example.com/robots.txt": (200, robots),
        "https://www.example.com/sitemap.xml": (200, SITEMAP),
    })
    found = crawler._sitemap_urls("https://example.com/")
    assert "https://www.example.com/sitemap.xml" in asked
    assert "https://www.example.com/services" in found


def test_a_sitemap_on_another_domain_is_never_fetched():
    robots = "User-agent: *\nAllow: /\nSitemap: https://other.com/sitemap.xml\n"
    crawler, asked = _crawler({"https://example.com/robots.txt": (200, robots), "https://other.com/sitemap.xml": (200, SITEMAP)})
    assert crawler._sitemap_urls("https://example.com/") == []
    assert "https://other.com/sitemap.xml" not in asked


def test_stylesheets_on_either_name_are_read_and_other_domains_are_not():
    html = (
        '<link rel="stylesheet" href="https://www.example.com/a.css">'
        '<link rel="stylesheet" href="https://cdn.other.com/b.css">'
        '<link rel="stylesheet" href="/c.css">'
    )
    responses = {
        "https://example.com/robots.txt": (404, ""),
        "https://www.example.com/robots.txt": (404, ""),
        "https://www.example.com/a.css": (200, "h1{font-family:Cinzel}"),
        "https://example.com/c.css": (200, "p{font-family:Lato}"),
        "https://cdn.other.com/b.css": (200, "body{font-family:Evil}"),
    }
    crawler, asked = _crawler(responses)
    css = crawler._site_css("https://example.com/", html)
    assert "Cinzel" in css and "Lato" in css
    assert "Evil" not in css
    assert "https://cdn.other.com/b.css" not in asked
