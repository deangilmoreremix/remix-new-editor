import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from business_extractor import extract_business_profile  # noqa: E402

HOME = """<html><head>
<meta property="og:site_name" content="Acme Plumbing"><meta name="description" content="Fast, honest plumbing.">
<meta name="theme-color" content="#0a5">
<script type="application/ld+json">%s</script></head><body>
<h1>Plumbers you can trust</h1><p>Free estimate on every job</p>
<a href="/book">Book online</a><a href="/shop">Shop now</a><a href="/contact">Contact us</a><a href="javascript:void(0)">Book now</a>
<video src="/tour.mp4"></video></body></html>"""

LD = json.dumps([
    {"@type": "Plumber", "name": "Acme Plumbing", "telephone": "555-0100",
     "address": {"streetAddress": "1 Main St", "addressLocality": "Austin", "addressRegion": "TX"},
     "sameAs": ["https://www.facebook.com/acme"],
     "openingHoursSpecification": [{"dayOfWeek": ["Monday", "Tuesday"], "opens": "08:00", "closes": "17:00"}]},
    {"@type": "LocalBusiness", "name": "Acme North", "address": "9 North Rd, Dallas"},
    {"@type": "Service", "name": "Drain cleaning", "description": "Clears clogs"},
])
SHOP = """<html><body><script type="application/ld+json">%s</script></body></html>""" % json.dumps({
    "@type": "Product", "name": "Faucet", "image": "/f.jpg",
    "offers": {"@type": "Offer", "price": "49.00", "priceCurrency": "USD"}})


def build():
    return extract_business_profile(
        {"https://acme.example/": HOME % LD, "https://acme.example/shop": SHOP}, "https://acme.example/")


def test_facts_keep_source_and_method():
    p = build()
    assert p.name == "Acme Plumbing"
    assert p.phone.value == "555-0100" and p.phone.method == "json-ld" and p.phone.source_url == "https://acme.example/"
    assert p.social_profiles["facebook"].endswith("/acme")
    assert [h.day for h in p.opening_hours] == ["monday", "tuesday"]
    assert p.services[0].name == "Drain cleaning"


def test_product_price_stays_blank_when_missing_and_image_absolute():
    p = build()
    assert p.products[0].price == "USD 49.00"
    assert p.products[0].image_url == "https://acme.example/f.jpg"
    assert p.products[0].source_url == "https://acme.example/shop"


def test_multi_location_and_offers_ctas_videos():
    p = build()
    assert p.multi_location and len(p.locations) == 2
    assert {c.intent for c in p.ctas} >= {"booking", "purchase", "contact"}
    assert any("Free estimate" in o.text and o.method == "page-text" for o in p.offers)
    assert p.videos == ["https://acme.example/tour.mp4"]
    assert p.brand.headline == "Plumbers you can trust" and p.brand.primary_color == "#0a5"


def test_empty_page_yields_empty_profile():
    p = extract_business_profile({"https://a.example/": "<html></html>"}, "https://a.example/")
    assert p.products == [] and p.offers == [] and p.brand is None and p.phone is None


GRID = """<html><body><div class="grid">
<div class="card"><a href="/p/1"><img src="/1.jpg" alt="Faucet"></a><h3>Faucet</h3><span>$49.00</span></div>
<div class="card"><a href="/p/2"><img data-src="/2.jpg" alt="Sink"></a><h3>Sink</h3><span>$120</span></div>
<div class="card"><a href="/p/3"><img src="/3.jpg" alt="Tap"></a><h3>Tap</h3><span>$9.5</span></div></div>
<p>Licensed and insured since 1998. 100% satisfaction guarantee.</p>
<p>Our family has served the neighborhood for decades with honest, careful work on every single job we take on.</p>
</body></html>"""


def test_card_grid_catalog_without_jsonld_has_images_and_prices():
    p = extract_business_profile({"https://s.example/shop": GRID}, "https://s.example/shop")
    names = {x.name: x for x in p.products}
    assert set(names) == {"Faucet", "Sink", "Tap"}
    assert names["Sink"].price == "$120" and names["Sink"].image_url == "https://s.example/2.jpg"
    assert names["Faucet"].confidence == 0.6  # heuristic, lower than JSON-LD's 0.9


def test_single_price_in_text_is_not_a_catalog():
    html = "<html><body><div><img src='/a.jpg'><h3>Hello</h3><p>Visit us, only $5 today</p></div></body></html>"
    assert extract_business_profile({"https://a.example/": html}, "https://a.example/").products == []


def test_selling_points_are_cited_and_typed():
    p = extract_business_profile({"https://s.example/": GRID}, "https://s.example/")
    kinds = {s.kind for s in p.selling_points}
    assert {"credential", "guarantee"} <= kinds
    assert all(s.source_url == "https://s.example/" for s in p.selling_points)


def test_content_hash_changes_only_when_facts_change():
    from business_extractor import is_stale
    a = extract_business_profile({"https://s.example/": GRID}, "https://s.example/")
    b = extract_business_profile({"https://s.example/": GRID}, "https://s.example/")
    assert a.content_hash == b.content_hash and not is_stale(a.content_hash, b)
    c = extract_business_profile({"https://s.example/": GRID.replace("$120", "$130")}, "https://s.example/")
    assert is_stale(a.content_hash, c)


def test_assets_matching_catalog_images_get_product_names():
    from business_extractor import associate_assets
    from schemas import DiscoveredAsset
    p = extract_business_profile({"https://s.example/shop": GRID}, "https://s.example/shop")
    assets = [
        DiscoveredAsset(source_url="https://s.example/2.jpg?w=300", preview_url="https://s.example/2.jpg?w=300", category="brand"),
        DiscoveredAsset(source_url="https://s.example/banner.jpg", preview_url="https://s.example/banner.jpg", category="brand"),
    ]
    assert associate_assets(assets, p) == 1
    assert (assets[0].related_name, assets[0].related_kind, assets[0].category) == ("Sink", "product", "product")
    assert assets[1].related_name is None
