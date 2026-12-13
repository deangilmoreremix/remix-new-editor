"""Products and services as a shopper or customer would meet them: options, stock, features, benefits, where to buy or book, what is featured."""
import json

from business_extractor import extract_business_profile

URL = "https://shop.example/"
ITEM = "https://shop.example/p/copper-pipe-15"


def page(ld, body=""):
    return f'<html><head><script type="application/ld+json">{json.dumps(ld)}</script></head><body>{body}</body></html>'


def products(ld, body="", url=ITEM):
    return extract_business_profile({URL: "<html></html>", url: page(ld, body)}, URL)


PIPE = {
    "@type": "Product", "name": "Copper pipe 15mm", "description": "Seamless copper pipe.", "category": "Plumbing > Pipe",
    "image": ["https://shop.example/i/cp1.jpg", "https://shop.example/i/cp2.jpg"], "url": ITEM,
    "additionalProperty": [{"@type": "PropertyValue", "name": "Material", "value": "Copper"}, {"@type": "PropertyValue", "name": "Length", "value": "3 m"}],
    "offers": [
        {"@type": "Offer", "name": "3 m", "price": "24.50", "priceCurrency": "USD", "availability": "https://schema.org/InStock"},
        {"@type": "Offer", "name": "5 m", "price": "39.00", "priceCurrency": "USD", "availability": "https://schema.org/OutOfStock"},
    ],
}
PIPE_BODY = '<h2>Why you\'ll love it</h2><ul><li>Lasts for decades</li><li>Easy to cut</li></ul><a href="/cart/add/copper-pipe-15">Add to cart</a>'


def test_several_offers_on_one_item_are_its_options_with_price_and_stock():
    p = products(PIPE, PIPE_BODY).products[0]
    assert p.variants == ["3 m · USD 24.50 · in stock", "5 m · USD 39.00 · out of stock"]
    assert p.availability == "in_stock"                       # in stock when any option is
    assert (p.amount, p.currency, p.category) == ("24.50", "USD", "Plumbing > Pipe")


def test_a_product_keeps_its_listed_properties_as_features_and_its_own_list_as_benefits():
    p = products(PIPE, PIPE_BODY).products[0]
    assert p.features == ["Material: Copper", "Length: 3 m"]
    assert p.benefits == ["Lasts for decades", "Easy to cut"]
    assert p.image_urls == ["https://shop.example/i/cp2.jpg"]


def test_the_buy_link_is_the_one_the_item_page_offers():
    assert products(PIPE, PIPE_BODY).products[0].purchase_url == "https://shop.example/cart/add/copper-pipe-15"
    one = {**PIPE, "offers": {"@type": "Offer", "price": "24.50", "priceCurrency": "USD", "url": "https://shop.example/buy/cp15"}}
    assert products(one).products[0].purchase_url == "https://shop.example/buy/cp15"
    assert products(PIPE).products[0].purchase_url is None    # no link published, none invented


SVC = {"@type": "Service", "name": "Drain cleaning", "serviceType": "Plumbing", "description": "Same-day drain clearing.", "areaServed": "Tampa",
       "url": "https://shop.example/services/drain-cleaning", "offers": {"@type": "Offer", "price": "99", "priceCurrency": "USD"},
       "additionalProperty": {"name": "Response", "value": "Same day"}, "serviceOutput": ["Clear drains", "Camera report"]}


def test_a_service_keeps_its_category_price_area_features_and_benefits_apart():
    s = products(SVC, url="https://shop.example/services/drain-cleaning").services[0]
    assert (s.category, s.area_served, s.amount, s.currency) == ("Plumbing", "Tampa", "99", "USD")
    assert s.features == ["Response: Same day"] and s.benefits == ["Clear drains", "Camera report"]


def test_the_booking_link_is_the_reserve_action_or_the_booking_link_on_the_service_page():
    reserve = {**SVC, "potentialAction": {"@type": "ReserveAction", "target": "https://shop.example/book/drain"}}
    assert products(reserve, url="https://shop.example/services/drain-cleaning").services[0].booking_url == "https://shop.example/book/drain"
    on_page = products(SVC, '<a href="/book/drain">Book now</a>', url="https://shop.example/services/drain-cleaning").services[0]
    assert on_page.booking_url == "https://shop.example/book/drain"
    assert products(SVC, url="https://shop.example/services/drain-cleaning").services[0].booking_url is None


def test_a_service_or_product_is_featured_only_when_the_page_says_so_next_to_it():
    html = ('<html><body><div class="card"><h3>Drain cleaning</h3><span>Most popular</span></div>'
            '<div class="card"><h3>Water heater repair</h3></div></body></html>')
    ld = [{"@type": "Service", "name": "Drain cleaning"}, {"@type": "Service", "name": "Water heater repair"}]
    html = html.replace("<body>", f'<body><script type="application/ld+json">{json.dumps(ld)}</script>')
    got = {s.name: s.featured for s in extract_business_profile({URL: html}, URL).services}
    assert got == {"Drain cleaning": True, "Water heater repair": None}


def test_a_block_that_names_two_items_features_neither():
    ld = [{"@type": "Service", "name": "Drain cleaning"}, {"@type": "Service", "name": "Water heater repair"}]
    html = f'<html><body><script type="application/ld+json">{json.dumps(ld)}</script><p>Our best sellers: Drain cleaning and Water heater repair.</p></body></html>'
    assert [s.featured for s in extract_business_profile({URL: html}, URL).services] == [None, None]
