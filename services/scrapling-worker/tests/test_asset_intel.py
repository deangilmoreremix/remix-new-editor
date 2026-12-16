import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from asset_intel import describe_asset, size_of, transparency_hint  # noqa: E402
from schemas import DiscoveredAsset  # noqa: E402


def d(url, cat, alt="", ctx="", w=None, h=None):
    return describe_asset(url, alt, ctx, cat, w, h)


def test_size_and_orientation():
    assert size_of("400", "200px")[2:] == (2.0, "landscape")
    assert size_of(300, 300)[2:] == (1.0, "square")
    assert size_of(200, 400)[3] == "portrait"
    assert size_of("100%", "auto") == (None, None, None, None)


def test_logo_variants_from_names_and_shape():
    assert d("/img/logo-white.svg", "logo")["subtype"] == "light_on_dark"
    assert d("/img/logo-icon.png", "logo")["subtype"] == "icon"
    assert d("/img/logo.png", "logo", w=600, h=150)["subtype"] == "horizontal"
    assert d("/img/logo.png", "logo", w=200, h=200)["subtype"] == "icon"
    assert d("/img/logo-stacked.png", "logo")["subtype"] == "vertical"
    assert d("/img/logo.png", "logo")["subtype"] == "primary"


def test_product_and_business_subtypes():
    assert d("/p/box-packaging.jpg", "product")["subtype"] == "packaging"
    assert d("/p/lifestyle-1.jpg", "product")["subtype"] == "lifestyle"
    assert d("/p/closeup.jpg", "product")["subtype"] == "detail"
    assert d("/p/tea.jpg", "product")["subtype"] == "main"
    assert d("/o/dining-room.jpg", "office")["subtype"] == "interior"
    assert d("/t/jane-owner.jpg", "team")["subtype"] == "owner"
    assert d("/t/jane.jpg", "team")["subtype"] == "staff"
    assert d("/s/before-after.jpg", "service")["subtype"] == "before_after"
    assert d("/h/hero-banner.jpg", "brand")["subtype"] == "background"


def test_transparency_is_only_a_hint_from_the_file_type():
    assert transparency_hint("/a/logo.svg") == "likely"
    assert transparency_hint("/a/logo.png") == "possible"
    assert transparency_hint("/a/photo.jpg") == "unlikely"
    assert transparency_hint("/a/cutout.png") == "likely"


def test_reason_is_readable_and_never_empty():
    r = d("/img/logo-white.svg", "logo", w=400, h=100)
    assert "logo" in r["reason"] and "400×100" in r["reason"]
    assert d("/zz/a.jpg", "brand")["reason"].startswith("no strong evidence")


def test_asset_model_accepts_the_new_fields():
    a = DiscoveredAsset(source_url="https://a.example/x.png", preview_url="https://a.example/x.png", category="logo", **d("/x/logo.png", "logo", w=10, h=10))
    assert a.subtype == "icon" and a.transparency_hint == "possible"


def test_url_classification_matches_whole_words_only():
    from crawler import CrawlConfig, ScraplingCrawler
    crawler = ScraplingCrawler(CrawlConfig())
    assert crawler._classify_by_url("/assets/frontend/hero.jpg", "", "") == "brand"
    assert crawler._classify_by_url("/img/advantage.jpg", "", "") == "brand"
    assert crawler._classify_by_url("/img/products/tea.jpg", "", "") == "product"
    assert crawler._classify_by_url("/img/our-fleet.jpg", "", "") == "branded_vehicle"


def test_a_storefront_file_named_for_the_inside_or_a_plant_is_not_called_an_exterior():
    from asset_intel import subtype_for
    assert subtype_for("storefront", {"front", "building"}, None) == "exterior"
    assert subtype_for("storefront", {"interior"}, None) == "interior"
    assert subtype_for("storefront", {"showroom"}, None) == "interior"
    assert subtype_for("storefront", {"warehouse"}, None) == "facility"


def test_ordinary_pictures_on_a_gallery_page_are_gallery_but_specific_kinds_and_logos_keep_theirs():
    from asset_intel import describe_asset
    g = "https://a.example/gallery/"
    assert describe_asset("https://a.example/i/1.jpg", None, None, "office", 800, 600, g)["subtype"] == "gallery"
    assert describe_asset("https://a.example/i/2.jpg", None, None, "service", 800, 600, g)["subtype"] == "gallery"
    assert describe_asset("https://a.example/i/lobby.jpg", None, None, "office", 800, 600, g)["subtype"] == "interior"
    assert describe_asset("https://a.example/i/before-after.jpg", None, None, "completed_work", 800, 600, g)["subtype"] == "before_after"
    assert describe_asset("https://a.example/i/logo.png", None, None, "logo", 300, 100, g)["subtype"] != "gallery"
    other = describe_asset("https://a.example/i/1.jpg", None, None, "office", 800, 600, "https://a.example/contact")
    assert other["subtype"] == "office" and "gallery" not in other["reason"]
    assert "gallery or portfolio page" in describe_asset("https://a.example/i/1.jpg", None, None, "office", 800, 600, g)["reason"]
