"""VP-023 / VP-024: the logo candidates the crawler records (site icon, apple-touch icon, header / footer logo).
Backward compatible: ordinary pictures keep their old classification; a tracking pixel is still dropped."""
from crawler import ScraplingCrawler, CrawlConfig, _logo_region

HTML = """<html><head>
<link rel="icon" href="/favicon-32.png" sizes="32x32">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="shortcut icon" href="/assets/brand/mark.svg">
<link rel="stylesheet" href="/x.css">
<meta property="og:image" content="/og.jpg">
</head><body>
<header><a href="/"><img class="site-logo" src="/img/acme-logo.svg" alt="Acme"></a><img src="/img/hero-banner.jpg" alt="Banner"></header>
<main><img src="/img/team.jpg" alt="Our team"></main>
<footer><img class="footer-logo" src="/img/acme-white.png" alt="Acme white"></footer>
</body></html>"""


def _assets(html=HTML):
    c = ScraplingCrawler(CrawlConfig())
    return c._extract_assets("https://acme.example", html, "https://acme.example/")


def _by_url(assets):
    return {a.source_url.rsplit("/", 1)[-1]: a for a in assets}


def test_site_and_apple_touch_icons_are_logo_candidates():
    a = _by_url(_assets())
    assert a["favicon-32.png"].category == "logo" and a["favicon-32.png"].context_text == "site-icon"
    assert a["apple-touch-icon.png"].category == "logo" and a["apple-touch-icon.png"].context_text == "apple-touch-icon"
    assert a["mark.svg"].context_text == "site-icon"


def test_icon_sizes_hint_is_kept_only_when_plain_numbers():
    a = _by_url(_assets())
    assert str(a["favicon-32.png"].width or "") in ("32", "")


def test_header_and_footer_logos_are_marked_ordinary_pictures_are_not():
    a = _by_url(_assets())
    assert a["acme-logo.svg"].context_text == "header-logo"
    assert a["acme-white.png"].context_text == "footer-logo"
    assert a["hero-banner.jpg"].context_text != "header-logo"
    assert a["team.jpg"].context_text in (None, "")


def test_a_tracking_pixel_link_icon_is_still_dropped():
    html = '<html><head><link rel="icon" href="/tracking/1x1-pixel.gif"></head><body></body></html>'
    assert _assets(html) == []


def test_no_icons_no_regression():
    html = '<html><body><img src="/img/team.jpg" alt="Team"></body></html>'
    assert [a.source_url.rsplit("/", 1)[-1] for a in _assets(html)] == ["team.jpg"]


def test_region_needs_a_logo_looking_picture():
    from scrapling.parser import Selector
    page = Selector('<header><img src="/a.jpg" alt="photo"><img class="logo" src="/b.png"></header>', url="https://x.example/")
    imgs = page.css("img")
    assert _logo_region(imgs[0]) is None
    assert _logo_region(imgs[1]) == "header-logo"
