"""Quick, Deep and Complete discovery against one deterministic fixture site: what each reads, and what data each returns.

The site is a plumber with a linked About and Services page, a second-level service page only the Services page links to, pages that only the
sitemap lists (Gallery, FAQ), JSON-LD on the home page and a stylesheet that carries the brand colours and fonts. No network: the HTTP layer is faked.
"""
import asyncio
import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import crawler as crawler_mod  # noqa: E402
from crawler import CrawlConfig, ScraplingCrawler  # noqa: E402

BASE = "https://plumb.example"
LD = json.dumps({"@context": "https://schema.org", "@type": "Plumber", "name": "Acme Plumbing", "telephone": "+1 555 0100",
                 "makesOffer": [{"@type": "Offer", "itemOffered": {"@type": "Service", "name": "Drain cleaning"}}]})
HOME = f"""<html><head><title>Acme Plumbing</title><meta name="description" content="Honest plumbing for the whole city.">
<link rel="stylesheet" href="/theme.css"><script type="application/ld+json">{LD}</script></head>
<body><h1>Plumbing you can trust</h1><img src="{BASE}/img/hero.jpg" width="1200" height="600" alt="van">
<a href="/about">About</a> <a href="/services">Services</a></body></html>"""
PAGES = {
    f"{BASE}/": HOME,
    f"{BASE}/about": '<html><body><h2>About us</h2><p>Family owned since 1987.</p><img src="/img/team.jpg" width="900" height="600" alt="our team"></body></html>',
    f"{BASE}/services": '<html><body><h2>Services</h2><a href="/services/drain-cleaning">Drain cleaning</a><img src="/img/svc.jpg" width="900" height="600" alt="service"></body></html>',
    f"{BASE}/services/drain-cleaning": '<html><body><h1>Drain cleaning</h1><p>We clear blocked drains.</p><img src="/img/drain.jpg" width="900" height="600" alt="drain cleaning"></body></html>',
    f"{BASE}/gallery": '<html><body><h1>Gallery</h1><img src="/img/job1.jpg" width="900" height="600" alt="finished job"></body></html>',
    f"{BASE}/faq": '<html><body><h1>FAQ</h1><h3>Do you work weekends?</h3><p>Yes, every weekend.</p></body></html>',
}
SITEMAP = f"<urlset><url><loc>{BASE}/gallery</loc></url><url><loc>{BASE}/faq</loc></url></urlset>"
CSS = ":root{--primary:#8B272D} h1{font-family:'Oswald',sans-serif;color:#264638} body{font-family:'Inter',sans-serif}"


def crawl(depth, monkeypatch):
    asked: list[str] = []

    def fake_get(url, max_bytes=None, html_only=False):
        asked.append(url)
        if url in PAGES:
            return 200, PAGES[url]
        if url.endswith("/sitemap.xml"):
            return 200, SITEMAP
        if url.endswith("/theme.css"):
            return 200, CSS
        return 404, ""
    monkeypatch.setattr(crawler_mod, "validate_url", lambda u: None)
    cfg = {"quick": 8, "deep": 24, "complete_profile": 40}[depth]
    c = ScraplingCrawler(CrawlConfig(per_domain_delay_ms=0, checkpoint_dir=f"/tmp/_t_depth_{depth}", depth=depth, max_pages=cfg))
    c._http_get = fake_get  # type: ignore[method-assign]
    c._is_allowed_by_robots = lambda url: True  # type: ignore[method-assign]
    out = asyncio.new_event_loop().run_until_complete(c.crawl(f"{BASE}/"))
    return out, asked


def test_quick_reads_the_home_page_and_what_it_links_to_and_returns_no_profile(monkeypatch):
    out, asked = crawl("quick", monkeypatch)
    assert f"{BASE}/about" in asked and f"{BASE}/services" in asked
    assert f"{BASE}/services/drain-cleaning" not in asked       # one level only
    assert not any(u.endswith("/sitemap.xml") for u in asked)   # no sitemap
    assert not any(u.endswith(".css") for u in asked)           # no stylesheet
    assert out.pages_crawled == 3
    assert out.business_profile is None
    assert {a.source_url.rsplit("/", 1)[-1] for a in out.assets} == {"hero.jpg", "team.jpg", "svc.jpg"}


def test_deep_follows_second_level_links_and_the_sitemap_and_builds_the_business_profile_without_brand_css(monkeypatch):
    out, asked = crawl("deep", monkeypatch)
    for page in ("/services/drain-cleaning", "/gallery", "/faq"):
        assert f"{BASE}{page}" in asked, page
    assert any(u.endswith("/sitemap.xml") for u in asked)
    assert not any(u.endswith(".css") for u in asked)           # brand CSS is the complete profile's work
    assert out.pages_crawled == 6
    prof = out.business_profile
    assert prof is not None and prof.name == "Acme Plumbing"
    assert [s.name for s in prof.services] == ["Drain cleaning"]
    assert [f.question for f in prof.faqs] == ["Do you work weekends?"]
    assert prof.brand.primary_color in (None, "") and not (prof.brand.typography or "")
    assert "job1.jpg" in {a.source_url.rsplit("/", 1)[-1] for a in out.assets}


def test_complete_adds_the_brand_colours_and_fonts_read_from_the_stylesheet(monkeypatch):
    out, asked = crawl("complete_profile", monkeypatch)
    assert any(u.endswith("/theme.css") for u in asked)
    prof = out.business_profile
    assert prof.brand.primary_color == "#8b272d" and "#264638" in prof.brand.palette
    assert "Oswald" in prof.brand.typography and "Inter" in prof.brand.typography
    assert out.pages_crawled == 6                                # same pages as deep on this small site


def test_each_deeper_mode_returns_strictly_more_than_the_one_before(monkeypatch):
    quick, _ = crawl("quick", monkeypatch)
    deep, _ = crawl("deep", monkeypatch)
    complete, _ = crawl("complete_profile", monkeypatch)
    assert quick.pages_crawled < deep.pages_crawled == complete.pages_crawled
    assert len(quick.assets) < len(deep.assets)
    assert quick.business_profile is None and deep.business_profile is not None
    assert not deep.business_profile.brand.palette and complete.business_profile.brand.palette
