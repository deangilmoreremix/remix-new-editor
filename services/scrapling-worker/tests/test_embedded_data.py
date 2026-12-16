"""Embedded application data: products a page ships as JSON for its own scripts are read when JSON-LD does not describe them."""
import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from business_extractor import extract_business_profile  # noqa: E402
from embedded_data import embedded_nodes  # noqa: E402
from scrapling.parser import Selector  # noqa: E402

SITE = "https://shop.example/"

NEXT = {"props": {"pageProps": {"products": [
    {"title": "Walnut desk", "handle": "walnut-desk", "price": {"amount": "420.00", "currencyCode": "USD"}, "featuredImage": {"url": "https://cdn.example/desk.jpg"}},
    {"title": "Oak shelf", "slug": "oak-shelf", "price": 89, "images": ["/img/shelf.jpg"]},
    {"title": "Hero banner", "image": "/img/hero.jpg"},                       # no price: a layout object, not a product
    {"title": "Gift card", "price": 25},                                        # price but no image / id: not enough to call it a product
], "shop": {"name": "Cedar Furniture", "phone": "+1 555 0123", "address": {"streetAddress": "1 Cedar St", "addressLocality": "Austin"}}}}}


def page(body: str) -> dict[str, str]:
    return {SITE: f"<html><head><title>x</title></head><body>{body}</body></html>"}


def test_next_data_products_and_business_are_read_with_their_source_and_a_lower_confidence():
    html = page('<script id="__NEXT_DATA__" type="application/json">%s</script>' % json.dumps(NEXT))
    prof = extract_business_profile(html, SITE)
    names = {p.name: p for p in prof.products}
    assert set(names) == {"Walnut desk", "Oak shelf"}
    desk = names["Walnut desk"]
    assert desk.amount == "420.00" and desk.currency == "USD" and desk.image_url == "https://cdn.example/desk.jpg"
    assert desk.method == "embedded-data" and desk.confidence < 0.9 and desk.source_url == SITE
    assert names["Oak shelf"].image_url == "https://shop.example/img/shelf.jpg"
    assert prof.phone and prof.phone.value == "+1 555 0123"


def test_window_state_assignment_is_read():
    state = json.dumps({"catalog": {"items": [{"name": "Brass lamp", "sku": "L-1", "price": "60", "image": "/l.jpg"}]}})
    html = page("<script>window.__INITIAL_STATE__ = %s; window.other = 1;</script>" % state)
    assert [p.name for p in extract_business_profile(html, SITE).products] == ["Brass lamp"]


def test_json_ld_wins_and_the_same_item_is_not_added_twice():
    ld = json.dumps({"@type": "Product", "name": "Walnut desk", "image": "/d.jpg", "offers": {"price": "400", "priceCurrency": "USD"}})
    html = page('<script type="application/ld+json">%s</script><script id="__NEXT_DATA__" type="application/json">%s</script>' % (ld, json.dumps(NEXT)))
    prof = extract_business_profile(html, SITE)
    desk = [p for p in prof.products if p.name == "Walnut desk"]
    assert len(desk) == 1 and desk[0].amount == "400" and desk[0].method is None and desk[0].confidence == 0.9
    assert {p.name for p in prof.products} == {"Walnut desk", "Oak shelf"}


def test_nuxt_flattened_array_and_malformed_or_huge_blobs_are_ignored_safely():
    assert embedded_nodes(Selector('<script id="__NUXT_DATA__" type="application/json">[{"a":1},"Desk",{"price":5,"name":1}]</script>', url=SITE)) == []
    assert embedded_nodes(Selector('<script type="application/json">{not json</script>', url=SITE)) == []
    big = '<script type="application/json">%s</script>' % json.dumps({"x": "y" * 1_600_000})
    assert embedded_nodes(Selector(big, url=SITE)) == []
    assert embedded_nodes(Selector('<script>window.__S__ = {"a": [1,2</script>', url=SITE)) == []


def test_a_page_with_no_embedded_data_is_unchanged():
    assert embedded_nodes(Selector("<p>hello</p>", url=SITE)) == []
