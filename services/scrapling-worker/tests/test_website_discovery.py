"""Category 1 (Website Discovery): the rows that had no test of their own.

Page priority, structured data, page metadata, incremental results and the caller's limits. No network: the HTTP layer is faked.
"""
import asyncio
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import app as worker  # noqa: E402
import crawler as crawler_mod  # noqa: E402
from business_extractor import extract_business_profile, json_ld_nodes  # noqa: E402
from crawler import CrawlConfig, ScraplingCrawler  # noqa: E402
from schemas import DiscoverAssetsRequest  # noqa: E402
from scrapling.parser import Selector  # noqa: E402


def make(fake_get, **cfg):
    c = ScraplingCrawler(CrawlConfig(per_domain_delay_ms=0, checkpoint_dir="/tmp/_t_ckpt_wd", **cfg))
    c._http_get = fake_get  # type: ignore[method-assign]
    c._is_allowed_by_robots = lambda url: True  # type: ignore[method-assign]
    return c


def run(coro):
    return asyncio.new_event_loop().run_until_complete(coro)


# ── Intelligent navigation (page priority) ────────────────────────────────

def test_pages_that_describe_the_business_are_read_before_the_rest():
    c = ScraplingCrawler(CrawlConfig())
    links = ["https://a.example/blog/post-1", "https://a.example/privacy", "https://a.example/services", "https://a.example/about-us",
             "https://a.example/contact", "https://a.example/news"]
    ranked = c._score_links(links)
    assert set(ranked[:3]) == {"https://a.example/services", "https://a.example/about-us", "https://a.example/contact"}
    assert ranked[-1] in {"https://a.example/blog/post-1", "https://a.example/privacy", "https://a.example/news"}


def test_the_longer_priority_match_wins_so_about_us_outranks_a_deep_blog_path():
    ranked = ScraplingCrawler(CrawlConfig())._score_links(["https://a.example/blog/contact-tips", "https://a.example/about-us"])
    assert ranked[0] == "https://a.example/about-us"


# ── Structured data ───────────────────────────────────────────────────────

def test_json_ld_is_read_from_graphs_lists_and_nested_nodes_and_bad_blocks_are_skipped():
    html = """<html><head>
    <script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"LocalBusiness","name":"Acme Plumbing","telephone":"+1 555 0100"},{"@type":"Product","name":"Faucet"}]}</script>
    <script type="application/ld+json">[{"@type":"Organization","name":"Acme"}]</script>
    <script type="application/ld+json">{ not json </script>
    <script type="application/ld+json"></script></head><body></body></html>"""
    names = [n.get("name") for n in json_ld_nodes(Selector(html, url="https://a.example/"))]
    assert "Acme Plumbing" in names and "Faucet" in names and "Acme" in names


def test_business_details_come_from_json_ld_with_the_method_recorded():
    html = """<html><head><script type="application/ld+json">{"@type":"Plumber","name":"Acme Plumbing","telephone":"+1 555 0100","email":"hi@a.example"}</script></head><body></body></html>"""
    p = extract_business_profile({"https://a.example/": html}, "https://a.example/")
    assert p.name == "Acme Plumbing"
    assert p.phone and p.phone.value == "+1 555 0100" and p.phone.method == "json-ld"
    assert p.email and p.email.value == "hi@a.example" and p.email.source_url == "https://a.example/"


# ── Website metadata ──────────────────────────────────────────────────────

def test_page_metadata_gives_name_description_headline_and_theme_colour():
    html = """<html><head><meta property="og:site_name" content="Acme Plumbing">
    <meta name="description" content="Fast, honest plumbing for the whole city."><meta name="theme-color" content="#264638"></head>
    <body><h1>Plumbing you can trust</h1></body></html>"""
    p = extract_business_profile({"https://a.example/": html}, "https://a.example/")
    assert p.name == "Acme Plumbing"
    assert p.brand.messaging == "Fast, honest plumbing for the whole city."
    assert p.brand.headline == "Plumbing you can trust"
    assert p.brand.primary_color == "#264638"


def test_an_invalid_theme_colour_is_ignored_and_metadata_only_comes_from_the_homepage():
    home = """<html><head><meta name="theme-color" content="blue"></head><body><h1>Home</h1></body></html>"""
    inner = """<html><head><meta name="description" content="Inner page text"></head><body></body></html>"""
    p = extract_business_profile({"https://a.example/": home, "https://a.example/x": inner}, "https://a.example/")
    assert p.brand.primary_color is None
    assert p.brand.messaging != "Inner page text"


# ── Incremental discovery ────────────────────────────────────────────────

def test_progress_is_reported_after_the_homepage_and_after_each_page_with_a_growing_result(monkeypatch):
    pages = {
        "https://a.example/": '<html><body><a href="/about">a</a><a href="/services">s</a><img src="https://a.example/h.jpg" width="800" height="500"></body></html>',
        "https://a.example/about": '<html><body><img src="https://a.example/about.jpg" width="800" height="500"></body></html>',
        "https://a.example/services": '<html><body><img src="https://a.example/svc.jpg" width="800" height="500"></body></html>',
    }
    monkeypatch.setattr(crawler_mod, "validate_url", lambda u: None)
    seen: list[tuple[int, int]] = []
    c = make(lambda url, max_bytes=None, html_only=False: (200, pages[url]) if url in pages else (404, ""), depth="deep", max_pages=8)
    c.on_progress = lambda partial, known: seen.append((partial.pages_crawled, len(partial.assets)))
    out = run(c.crawl("https://a.example/"))
    assert len(seen) >= 3
    assert seen[0][0] == 1  # the homepage is shown before the other pages are read
    assert [s[0] for s in seen] == sorted(s[0] for s in seen)  # pages read never goes down
    assert seen[-1][1] <= len(out.assets) and out.pages_crawled == 3


# ── Custom limits ────────────────────────────────────────────────────────

def test_the_page_budget_is_the_callers_number_clamped_to_the_depths_ceiling():
    def req(**kw):
        return DiscoverAssetsRequest(website_url="https://a.example/", **kw)
    assert worker.effective_max_pages(req(depth="quick")) == 8
    assert worker.effective_max_pages(req(depth="deep")) == 24
    assert worker.effective_max_pages(req(depth="complete_profile")) == 40
    assert worker.effective_max_pages(req(depth="quick", max_pages=3)) == 3
    assert worker.effective_max_pages(req(depth="deep", max_pages=50)) == 24
    assert worker.effective_max_pages(req(depth="complete_profile", max_pages=50)) == 40


def test_the_crawl_never_reads_more_pages_than_its_budget_and_keeps_at_most_max_assets(monkeypatch):
    links = "".join(f'<a href="/about-{i}">p</a>' for i in range(20))
    imgs = "".join(f'<img src="https://a.example/p{i}.jpg" width="800" height="500">' for i in range(30))
    fetched: list[str] = []

    def fake_get(url, max_bytes=None, html_only=False):
        fetched.append(url)
        return 200, f"<html><body>{links}{imgs}</body></html>"
    monkeypatch.setattr(crawler_mod, "validate_url", lambda u: None)
    out = run(make(fake_get, depth="deep", max_pages=4, max_assets=5).crawl("https://a.example/"))
    assert out.pages_crawled <= 4
    assert len([u for u in fetched if u.startswith("https://a.example/about-")]) <= 3
    assert len(out.assets) <= 5


# ── Duplicate page detection ─────────────────────────────────────────────

def test_one_page_under_many_addresses_has_one_name():
    from crawler import canonical_page_url as c
    same = ["https://www.A.example/about", "http://a.example/about/", "https://a.example/about#team", "https://a.example/about?utm_source=x&gclid=1",
            "https://a.example/about/index.html", "https://a.example:443/about"]
    assert len({c(u) for u in same}) == 1
    assert c("https://a.example/shop?b=2&a=1") == c("https://a.example/shop?a=1&b=2")
    assert c("https://a.example/shop?page=2") != c("https://a.example/shop?page=3")
    assert c("https://a.example/") == c("https://a.example") and c("https://a.example/a") != c("https://a.example/b")


def test_repeated_pages_use_one_slot_of_the_budget_and_are_fetched_once(monkeypatch):
    home = ('<html><body><a href="/about">1</a><a href="/about/">2</a><a href="/about?utm_source=mail">3</a><a href="https://www.a.example/about#x">4</a>'
            '<a href="/services">5</a><a href="/contact">6</a></body></html>')
    fetched: list[str] = []

    def fake_get(url, max_bytes=None, html_only=False):
        fetched.append(url)
        if url == "https://a.example/":
            return 200, home
        return 200, f"<html><body>page {url}</body></html>"
    monkeypatch.setattr(crawler_mod, "validate_url", lambda u: None)
    out = run(make(fake_get, depth="deep", max_pages=4).crawl("https://a.example/"))
    about = [u for u in fetched if "about" in u]
    assert len(about) == 1                      # four spellings of one page: one request
    assert out.pages_crawled == 4               # home, about, services, contact: the budget went to different pages


def test_two_addresses_that_return_the_same_page_are_read_once(monkeypatch):
    home = '<html><body><a href="/team?lang=en">1</a><a href="/our-team">2</a><a href="/contact">3</a></body></html>'
    same = "<html><body><h1>Meet the team</h1>  <p>Ann and Bo.</p></body></html>"

    def fake_get(url, max_bytes=None, html_only=False):
        if url == "https://a.example/":
            return 200, home
        if url.endswith("/contact"):
            return 200, "<html><body>Call us</body></html>"
        return 200, same
    monkeypatch.setattr(crawler_mod, "validate_url", lambda u: None)
    out = run(make(fake_get, depth="deep", max_pages=8).crawl("https://a.example/"))
    assert out.pages_crawled == 3               # home, one team page, contact


# ── Structured data: items offered inside an offer or catalogue ──────────

def test_services_and_products_offered_inside_makesoffer_and_catalogs_are_found():
    import json as _json
    ld = {"@context": "https://schema.org", "@type": "LocalBusiness", "name": "Acme",
          "makesOffer": [{"@type": "Offer", "itemOffered": {"@type": "Service", "name": "Drain cleaning", "description": "Clears blocked drains."}}],
          "hasOfferCatalog": {"@type": "OfferCatalog", "itemListElement": [
              {"@type": "Offer", "itemOffered": {"@type": "Service", "name": "Boiler repair"}},
              {"@type": "Offer", "itemOffered": {"@type": "Product", "name": "Brass faucet"}}]}}
    html = f'<html><head><script type="application/ld+json">{_json.dumps(ld)}</script></head><body></body></html>'
    p = extract_business_profile({"https://a.example/": html}, "https://a.example/")
    assert sorted(s.name for s in p.services) == ["Boiler repair", "Drain cleaning"]
    assert [s.description for s in p.services if s.name == "Drain cleaning"] == ["Clears blocked drains."]
    assert [x.name for x in p.products] == ["Brass faucet"]
    assert all(s.source_url == "https://a.example/" for s in p.services)


# ── FAQs published as plain markup ───────────────────────────────────────

def test_a_question_heading_or_dt_followed_by_its_answer_is_a_faq_and_a_question_with_no_answer_is_not():
    html = ('<html><body><h3>Do you work weekends?</h3><p>Yes, every weekend of the year.</p>'
            '<dl><dt>Is the quote free?</dt><dd>The quote is free of charge.</dd></dl>'
            '<h3>What about this heading?</h3><h3>Another heading</h3><p>Not an answer to anything.</p></body></html>')
    p = extract_business_profile({"https://a.example/faq": html}, "https://a.example/")
    qa = {f.question: f.answer for f in p.faqs}
    assert qa == {"Do you work weekends?": "Yes, every weekend of the year.", "Is the quote free?": "The quote is free of charge."}
    assert {f.method for f in p.faqs} == {"page-markup"}


# ── Content classification ───────────────────────────────────────────────

CLASSIFY_CASES = [
    ("https://a.example/wp-content/uploads/logo.png", "", "", "logo"),
    ("https://a.example/img/acme-logo-white.svg", "Acme", "", "logo"),
    ("https://a.example/img/team-ann.jpg", "Ann Lee, owner", "", "team"),
    ("https://a.example/img/shop/faucet.jpg", "Brass faucet", "", "product"),
    ("https://a.example/img/services/drain.jpg", "", "", "service"),
    ("https://a.example/img/storefront.jpg", "", "", "storefront"),
    ("https://a.example/img/our-office.jpg", "", "", "office"),
    ("https://a.example/img/van.jpg", "our service van", "", "branded_vehicle"),
    ("https://a.example/img/fleet-trucks.jpg", "", "", "branded_vehicle"),
    ("https://a.example/img/before-after-1.jpg", "", "", "completed_work"),
    ("https://a.example/img/brand-story.jpg", "Our story", "", "brand"),
    ("https://a.example/img/hero-banner.jpg", "", "", "brand"),
    ("https://a.example/img/favicon-32.png", "", "", "logo"),
    ("https://a.example/img/headshot-bo.jpg", "", "", "person"),
]


def test_images_are_classified_by_what_their_address_and_text_say():
    c = ScraplingCrawler(CrawlConfig())
    wrong = [(u, want, c._classify_by_url(u, alt, ctx)) for u, alt, ctx, want in CLASSIFY_CASES if c._classify_by_url(u, alt, ctx) != want]
    assert wrong == []


# ── Category selection ───────────────────────────────────────────────────

def test_only_the_asked_for_categories_are_returned(monkeypatch):
    page = ('<html><body><img src="/img/logo.png" width="300" height="100"><img src="/img/team-ann.jpg" width="800" height="600" alt="Ann">'
            '<img src="/img/shop/faucet.jpg" width="800" height="600" alt="faucet"></body></html>')
    monkeypatch.setattr(crawler_mod, "validate_url", lambda u: None)

    def run_with(categories):
        c = make(lambda url, max_bytes=None, html_only=False: (200, page) if url == "https://a.example/" else (404, ""), depth="quick", categories=categories)
        return {a.category for a in run(c.crawl("https://a.example/")).assets}
    assert run_with([]) == {"logo", "team", "product"}
    assert run_with(["logo"]) == {"logo"}
    assert run_with(["team", "product"]) == {"team", "product"}


# ── Source tracking ──────────────────────────────────────────────────────

def test_every_asset_and_fact_says_which_page_it_came_from_and_how_it_was_read(monkeypatch):
    import test_depth_modes as d
    out, _ = d.crawl("deep", monkeypatch)
    pages = set(d.PAGES)
    assert out.assets and all(a.source_page in pages and a.source_url.startswith("https://") and a.extraction_method for a in out.assets)
    by_name = {a.source_url.rsplit("/", 1)[-1]: a.source_page for a in out.assets}
    assert by_name["drain.jpg"] == f"{d.BASE}/services/drain-cleaning" and by_name["job1.jpg"] == f"{d.BASE}/gallery"
    prof = out.business_profile
    assert [f.source_url for f in prof.faqs] == [f"{d.BASE}/faq"] and prof.faqs[0].method == "page-markup"
    assert prof.phone.source_url == f"{d.BASE}/" and prof.phone.method == "json-ld"
