"""Task 02 (VP-004/005/006): what the worker returns for products, services and the pictures that belong to them.

Everything is read from what the page prints. A price, description or picture the page does not publish stays absent.
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from business_extractor import associate_assets, extract_business_profile  # noqa: E402
from schemas import DiscoveredAsset  # noqa: E402

URL = "https://shop.example/"


def ld_page(*nodes):
    return "<html><head>" + "".join(f'<script type="application/ld+json">{json.dumps(n)}</script>' for n in nodes) + "</head><body></body></html>"


def test_product_json_ld_carries_price_currency_images_and_source():
    p = extract_business_profile({URL + "p/tea": ld_page({
        "@type": "Product", "name": "Green tea", "description": "Loose leaf", "image": ["/a.jpg", "/b.jpg"],
        "offers": {"@type": "Offer", "price": "12.50", "priceCurrency": "USD", "url": "/buy/tea"},
    })}, URL).products[0]
    assert (p.name, p.description, p.amount, p.currency) == ("Green tea", "Loose leaf", "12.50", "USD")
    assert p.price == "USD 12.50"
    assert p.image_url.endswith("/a.jpg") and [u.rsplit("/", 1)[-1] for u in p.image_urls] == ["b.jpg"]
    assert p.source_url == URL + "p/tea"


def test_product_without_price_or_description_stays_empty():
    p = extract_business_profile({URL: ld_page({"@type": "Product", "name": "Plain mug"})}, URL).products[0]
    assert p.price is None and p.amount is None and p.currency is None and p.description is None and p.image_url is None


def test_the_same_product_on_two_pages_is_listed_once():
    node = {"@type": "Product", "name": "Green tea", "offers": {"price": "9", "priceCurrency": "USD"}}
    prof = extract_business_profile({URL: ld_page(node), URL + "shop": ld_page(node)}, URL)
    assert [p.name for p in prof.products] == ["Green tea"]


def test_card_products_keep_the_sentence_the_card_prints_and_nothing_else():
    html = """<html><body><div>
    <div class="c"><img src="/a.jpg"><h3>Green tea</h3><p>Loose leaf from Uji, picked in spring.</p><span>$12.00</span></div>
    <div class="c"><img src="/b.jpg"><h3>Black tea</h3><span>$14.00</span></div>
    </div></body></html>"""
    ps = {p.name: p for p in extract_business_profile({URL: html}, URL).products}
    assert ps["Green tea"].description == "Loose leaf from Uji, picked in spring."
    assert ps["Black tea"].description is None


def test_service_json_ld_and_offer_catalog_with_images():
    cat = {"@type": "OfferCatalog", "name": "Plumbing", "itemListElement": [
        {"@type": "Offer", "itemOffered": {"@type": "Service", "name": "Drain cleaning", "description": "Same day", "image": "/drain.jpg"}},
        {"@type": "Offer", "itemOffered": {"@type": "Service", "name": "Boiler repair"}},
    ]}
    sv = {s.name: s for s in extract_business_profile({URL + "services": ld_page({"@type": "LocalBusiness", "name": "Joe", "hasOfferCatalog": cat})}, URL).services}
    assert set(sv) == {"Drain cleaning", "Boiler repair"}
    assert sv["Drain cleaning"].image_url.endswith("/drain.jpg") and sv["Drain cleaning"].description == "Same day"
    assert sv["Boiler repair"].image_url is None and sv["Boiler repair"].price is None


def test_headed_service_list_with_pictures_and_sentences():
    html = """<html><body><h2>Our services</h2>
    <ul><li><img src="/s1.jpg"><h3>Drain cleaning</h3><p>We clear blocked drains the same day.</p></li>
        <li><h3>Boiler repair</h3></li></ul></body></html>"""
    sv = {s.name: s for s in extract_business_profile({URL + "services": html}, URL).services}
    assert set(sv) == {"Drain cleaning", "Boiler repair"}
    assert sv["Drain cleaning"].image_url == URL + "s1.jpg" and sv["Drain cleaning"].description.startswith("We clear")
    assert sv["Boiler repair"].image_url is None and sv["Boiler repair"].description is None and sv["Boiler repair"].confidence < 0.9


def test_headed_list_of_plain_lines_uses_the_text_before_the_colon():
    html = "<html><body><h2>What we do</h2><ul><li>Roofing: new roofs and repairs for homes</li><li>Gutters: cleaned and replaced</li></ul></body></html>"
    sv = {s.name: s.description for s in extract_business_profile({URL: html}, URL).services}
    assert sv == {"Roofing": "new roofs and repairs for homes", "Gutters": "cleaned and replaced"}


def test_a_services_heading_followed_by_one_paragraph_is_not_a_list():
    html = "<html><body><h2>Our services</h2><p>We do many things for many people in town.</p></body></html>"
    assert extract_business_profile({URL: html}, URL).services == []


def test_pictures_are_linked_to_every_image_a_product_published():
    p = extract_business_profile({URL + "p": ld_page({"@type": "Product", "name": "Green tea", "image": ["/a.jpg", "/b.jpg"]})}, URL)
    assets = [DiscoveredAsset(source_url=URL + "b.jpg?w=200", preview_url=URL + "b.jpg", category="brand"),
              DiscoveredAsset(source_url=URL + "other.jpg", preview_url=URL + "other.jpg", category="brand")]
    assert associate_assets(assets, p) == 1
    assert (assets[0].related_name, assets[0].related_kind, assets[0].category) == ("Green tea", "product", "product")
    assert assets[1].related_name is None
