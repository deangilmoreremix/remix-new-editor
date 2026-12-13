import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from business_extractor import extract_business_profile  # noqa: E402

URL = "https://shop.example/"


def page(ld):
    return f'<html><head><script type="application/ld+json">{json.dumps(ld)}</script></head><body></body></html>'


def test_product_detail_comes_only_from_what_the_page_states():
    p = extract_business_profile({URL: page({
        "@type": "Product", "name": "Green tea", "description": "Loose leaf", "category": "Tea",
        "url": "/p/green-tea", "image": ["/a.jpg", "/b.jpg", "/c.jpg"],
        "offers": {"@type": "Offer", "price": "12.50", "priceCurrency": "usd", "availability": "https://schema.org/InStock"},
        "hasVariant": [{"name": "100 g"}, {"name": "250 g"}],
    })}, URL).products[0]
    assert (p.amount, p.currency, p.availability, p.category) == ("12.50", "USD", "in_stock", "Tea")
    assert p.variants == ["100 g", "250 g"]
    assert p.item_url == "https://shop.example/p/green-tea"
    assert [u.rsplit("/", 1)[-1] for u in p.image_urls] == ["b.jpg", "c.jpg"]


def test_missing_detail_stays_missing():
    p = extract_business_profile({URL: page({"@type": "Product", "name": "Plain mug"})}, URL).products[0]
    assert p.amount is None and p.currency is None and p.availability is None and p.variants == [] and p.featured is None


def test_unknown_availability_is_not_guessed():
    p = extract_business_profile({URL: page({"@type": "Product", "name": "X", "offers": {"price": "1", "availability": "https://schema.org/Weird"}})}, URL).products[0]
    assert p.availability is None


def test_service_detail():
    s = extract_business_profile({URL: page({"@type": "Service", "name": "Drain cleaning", "serviceType": "Plumbing", "areaServed": {"name": "Austin"}, "url": "/services/drains"})}, URL).services[0]
    assert (s.category, s.area_served, s.item_url) == ("Plumbing", "Austin", "https://shop.example/services/drains")


def test_card_products_keep_link_amount_and_only_evidenced_featured():
    html = """<html><body><div>
    <div class="c"><img src="/a.jpg"><h3>Green tea</h3><span>$12.00</span><a href="/p/green">View</a><b>Best seller</b></div>
    <div class="c"><img src="/b.jpg"><h3>Black tea</h3><span>$14.00</span><a href="/p/black">View</a></div>
    </div></body></html>"""
    ps = {p.name: p for p in extract_business_profile({URL: html}, URL).products}
    assert ps["Green tea"].amount == "12.00" and ps["Green tea"].item_url == "https://shop.example/p/green"
    assert ps["Green tea"].featured is True and ps["Black tea"].featured is None


def test_product_features_come_only_from_listed_properties():
    node = {"@type": "Product", "name": "Kettle", "additionalProperty": [
        {"@type": "PropertyValue", "name": "Capacity", "value": "1.7 L"}, {"name": "Auto shut-off", "value": ""},
        {"name": "Warranty", "value": {"unexpected": "object"}}, {"name": "Capacity", "value": "1.7 L"}, "stray text"]}
    assert extract_business_profile({URL: page(node)}, URL).products[0].features == ["Capacity: 1.7 L", "Auto shut-off", "Warranty"]
    assert extract_business_profile({URL: page({"@type": "Product", "name": "Plain"})}, URL).products[0].features == []


def test_service_benefits_come_from_stated_output_and_properties_never_from_prose():
    node = {"@type": "Service", "name": "Drain cleaning", "description": "We are the fastest and cheapest in town.",
            "serviceOutput": [{"name": "Clear drains"}, "Camera report"], "additionalProperty": {"name": "Response", "value": "Same day"}}
    assert extract_business_profile({URL: page(node)}, URL).services[0].benefits == ["Response: Same day", "Clear drains", "Camera report"]
