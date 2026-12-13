"""One fixture site with a picture of every kind the Asset Finder promises, read through the real crawl.

Each row says what the page showed (file name, caption, size) and what the finder must call it, so a change that
makes `owner-john-smith.jpg` an anonymous brand picture, or a warehouse an exterior, fails here by name.
"""
import asyncio

import crawler as crawler_mod
from asset_intel import score_asset
from crawler import CrawlConfig, ScraplingCrawler

BASE = "https://acme.example"


def img(src, alt="", w=None, h=None):
    size = f' width="{w}" height="{h}"' if w else ""
    return f'<img src="{src}" alt="{alt}"{size}>'


HOME = "<html><head><title>Acme</title></head><body>" + "".join([
    img("/assets/logo.png", "Acme logo", 600, 200),
    img("/assets/logo-white-horizontal.svg", "Acme logo white"),
    img("/assets/logo-stacked-vertical.png", "Acme logo stacked", 300, 500),
    img("/assets/logo-icon.png", "Acme icon", 256, 256),
    img("/assets/logo-transparent.png", "Acme logo transparent", 1200, 400),
    img("/assets/products/copper-pipe.jpg", "Copper pipe fitting"),
    img("/assets/products/valve-packaging-box.jpg", "Valve packaging box"),
    img("/assets/services/drain-cleaning.jpg", "Drain cleaning service"),
    img("/assets/about/owner-john-smith.jpg", "John Smith, owner and founder"),
    img("/assets/about/team-staff-anna.jpg", "Anna, our team"),
    img("/assets/about/spokesperson-host.jpg", "Our spokesperson"),
    img("/assets/storefront-exterior.jpg", "Our storefront from the street"),
    img("/assets/interior-lobby.jpg", "Inside our lobby"),
    img("/assets/facility-warehouse.jpg", "Our warehouse facility"),
    img("/assets/location-downtown-branch.jpg", "Our downtown branch"),
    img("/assets/service-van-fleet.jpg", "Our branded van"),
    img("/assets/promo-spring-sale.jpg", "Spring sale promotion"),
    img("/assets/lifestyle-family-kitchen.jpg", "Family enjoying their kitchen"),
    img("/assets/hero-background.jpg", "Background"),
]) + '<a href="/gallery">Gallery</a></body></html>'
GALLERY = "<html><body><h1>Gallery</h1>" + "".join(img(f"/gallery/pic{i}.jpg", "Kitchen remodel") for i in range(3)) + "</body></html>"
PAGES = {BASE + "/": HOME, BASE + "/gallery": GALLERY}

# file name -> (category, subtype)
EXPECTED = {
    "logo.png": ("logo", "horizontal"),                       # primary: the plain "logo" in landscape
    "logo-white-horizontal.svg": ("logo", "light_on_dark"),   # alternative, for a dark background
    "logo-stacked-vertical.png": ("logo", "vertical"),
    "logo-icon.png": ("logo", "icon"),
    "logo-transparent.png": ("logo", "horizontal"),
    "copper-pipe.jpg": ("product", "main"),
    "valve-packaging-box.jpg": ("product", "packaging"),
    "drain-cleaning.jpg": ("service", "service"),
    "owner-john-smith.jpg": ("team", "owner"),
    "team-staff-anna.jpg": ("team", "staff"),
    "spokesperson-host.jpg": ("team", "spokesperson"),
    "storefront-exterior.jpg": ("storefront", "exterior"),
    "interior-lobby.jpg": ("office", "interior"),
    "facility-warehouse.jpg": ("office", "facility"),
    "location-downtown-branch.jpg": ("storefront", "exterior"),
    "service-van-fleet.jpg": ("branded_vehicle", "vehicle"),
    "promo-spring-sale.jpg": ("brand", "promo_graphic"),
    "lifestyle-family-kitchen.jpg": ("brand", "lifestyle"),
    "hero-background.jpg": ("brand", "background"),
    "pic0.jpg": ("completed_work", "project"),                # a plain picture on the gallery page
}


def crawl(monkeypatch, pages=PAGES, max_assets=200):
    def fake_get(url, max_bytes=None, html_only=False):
        return (200, pages[url]) if url in pages else (404, "")
    monkeypatch.setattr(crawler_mod, "validate_url", lambda u: None)
    c = ScraplingCrawler(CrawlConfig(per_domain_delay_ms=0, checkpoint_dir="/tmp/_t_kinds", depth="deep", max_pages=10, max_assets=max_assets))
    c._http_get = fake_get  # type: ignore[method-assign]
    c._is_allowed_by_robots = lambda url: True  # type: ignore[method-assign]
    return asyncio.new_event_loop().run_until_complete(c.crawl(BASE + "/"))


def by_file(out):
    return {a.source_url.rsplit("/", 1)[-1]: a for a in out.assets}


def test_every_kind_of_picture_is_found_and_called_what_it_is(monkeypatch):
    found = by_file(crawl(monkeypatch))
    wrong = {f: (found[f].category, found[f].subtype) for f, want in EXPECTED.items() if f in found and (found[f].category, found[f].subtype) != want}
    assert not wrong
    assert set(EXPECTED) <= set(found)


def test_each_picture_says_which_page_it_was_on_and_why_it_got_its_kind(monkeypatch):
    found = by_file(crawl(monkeypatch))
    assert found["owner-john-smith.jpg"].source_page == BASE + "/"
    assert found["pic0.jpg"].source_page == BASE + "/gallery"
    assert "owner" in found["owner-john-smith.jpg"].reason and found["owner-john-smith.jpg"].reason != ""
    assert all(a.reason for a in found.values())


def test_transparent_and_vector_logos_are_marked_likely_and_a_photo_is_not(monkeypatch):
    found = by_file(crawl(monkeypatch))
    assert found["logo-white-horizontal.svg"].transparency_hint == "likely"
    assert found["logo-transparent.png"].transparency_hint == "likely"
    assert found["copper-pipe.jpg"].transparency_hint == "unlikely"


def test_declared_size_gives_orientation_so_wide_and_tall_logos_are_told_apart(monkeypatch):
    found = by_file(crawl(monkeypatch))
    assert (found["logo.png"].width, found["logo.png"].height, found["logo.png"].orientation) == (600, 200, "landscape")
    assert found["logo-stacked-vertical.png"].orientation == "portrait"
    assert found["logo-icon.png"].orientation == "square"


def test_a_bigger_picture_and_a_vector_logo_rank_above_a_small_one():
    big = score_asset(f"{BASE}/a/logo.png", "Acme logo", None, "logo", {"width": 1200, "height": 400}, BASE + "/")
    small = score_asset(f"{BASE}/a/logo.png", "Acme logo", None, "logo", {"width": 40, "height": 40}, BASE + "/")
    vector = score_asset(f"{BASE}/a/logo.svg", "Acme logo", None, "logo", {}, BASE + "/")
    unknown = score_asset(f"{BASE}/a/logo.png", "Acme logo", None, "logo", {}, BASE + "/")
    assert big["quality_score"] > unknown["quality_score"] > small["quality_score"]
    assert vector["quality_score"] > unknown["quality_score"]


def test_a_thumbnail_or_a_sprite_ranks_below_the_full_picture():
    full = score_asset(f"{BASE}/a/pipe.jpg", "Copper pipe", None, "product", {}, BASE + "/products")
    thumb = score_asset(f"{BASE}/a/pipe-thumb.jpg", "Copper pipe", None, "product", {}, BASE + "/products")
    assert full["quality_score"] > thumb["quality_score"]


def test_relevance_rises_with_a_descriptive_caption_and_the_right_kind_of_page():
    plain = score_asset(f"{BASE}/a/x.jpg", "image", None, "product", {}, BASE + "/")
    described = score_asset(f"{BASE}/a/x.jpg", "Copper pipe fitting", None, "product", {}, BASE + "/")
    on_product_page = score_asset(f"{BASE}/a/x.jpg", "Copper pipe fitting", None, "product", {}, BASE + "/products/pipe")
    assert plain["relevance_score"] < described["relevance_score"] < on_product_page["relevance_score"]
    assert score_asset(f"{BASE}/a/x.jpg", "Anna", None, "team", {}, BASE + "/about")["relevance_score"] > score_asset(f"{BASE}/a/x.jpg", "Anna", None, "team", {}, BASE + "/blog/post")["relevance_score"]


def test_a_decorative_background_ranks_below_a_picture_of_the_business(monkeypatch):
    found = by_file(crawl(monkeypatch))
    assert found["hero-background.jpg"].relevance_score < found["interior-lobby.jpg"].relevance_score


def test_when_there_are_more_pictures_than_the_limit_the_best_ones_are_kept_in_page_order(monkeypatch):
    out = crawl(monkeypatch, max_assets=8)
    kept = [a.source_url.rsplit("/", 1)[-1] for a in out.assets]
    assert len(kept) == 8
    full = by_file(crawl(monkeypatch))
    worst_kept = min(full[f].quality_score + full[f].relevance_score for f in kept)
    best_dropped = max((a.quality_score + a.relevance_score for f, a in full.items() if f not in kept), default=0)
    assert worst_kept >= best_dropped - 1e-9
    assert kept == [f for f in full if f in kept]               # the order the page showed them in


def test_a_specific_kind_in_the_file_name_beats_a_generic_word_in_the_caption():
    c = ScraplingCrawler(CrawlConfig(per_domain_delay_ms=0, checkpoint_dir="/tmp/_t_kinds"))
    assert c._classify_by_url(BASE + "/assets/storefront.jpg", "Our shop on River Rd", "") == "storefront"
    assert c._classify_by_url(BASE + "/assets/owner.jpg", "Our shop owner at the catalog desk", "") == "team"
    # A generic file name still takes its category from the caption, as before.
    assert c._classify_by_url(BASE + "/assets/pic1.jpg", "Our shop on River Rd", "") == "product"
    assert c._classify_by_url(BASE + "/assets/gallery-3.jpg", "Owner John", "") == "team"
