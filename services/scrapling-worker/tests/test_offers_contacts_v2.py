"""Task 03A (VP-008 offers, VP-009 contacts): richer offer fields and contact points, read only from what the pages print, and the
backward-compatible shape older readers and older workers rely on."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from business_extractor import _published_dates, extract_business_profile  # noqa: E402
from schemas import BusinessProfile, ContactPoint, Offer  # noqa: E402

URL = "https://acme.example/"


def page(body="", head=""):
    return f"<html><head>{head}</head><body>{body}</body></html>"


def ld(*nodes):
    return "".join(f'<script type="application/ld+json">{json.dumps(n)}</script>' for n in nodes)


# ── offers: structured data ──────────────────────────────────────────────────

def test_product_offer_with_promo_words_keeps_its_window_price_availability_picture_and_link():
    product = {"@type": "Product", "name": "Heater tune-up", "image": "/img/heater.jpg", "url": "/heaters/tune-up",
               "offers": {"@type": "Offer", "description": "Winter special: 20% off every heater tune-up", "price": "89.00", "priceCurrency": "USD",
                          "priceValidUntil": "2026-12-31", "validFrom": "2026-11-01", "availability": "https://schema.org/LimitedAvailability"}}
    o = extract_business_profile({URL: page(head=ld(product))}, URL).offers[0]
    assert (o.title, o.valid_from, o.valid_until, o.price, o.price_currency) == ("Heater tune-up", "2026-11-01", "2026-12-31", "89.00", "USD")
    assert (o.discount, o.discount_percent, o.discount_amount) == ("20% off", 20.0, None)
    assert o.availability == "LimitedAvailability"   # as published; never turned into "only a few left"
    assert o.image_url == URL + "img/heater.jpg" and o.url == URL + "heaters/tune-up" and o.method == "json-ld"


def test_a_plain_product_price_is_not_an_offer_even_with_a_price_valid_until():
    product = {"@type": "Product", "name": "Teapot", "offers": {"@type": "Offer", "price": "20", "priceCurrency": "USD", "priceValidUntil": "2027-01-01"}}
    assert extract_business_profile({URL: page(head=ld(product))}, URL).offers == []


def test_event_offer_and_dated_standalone_offer_are_read_with_their_dates():
    ev = {"@type": "Event", "name": "Tasting night", "offers": {"@type": "Offer", "price": "35", "priceCurrency": "EUR", "validFrom": "2026-12-01", "validThrough": "2026-12-20"}}
    standalone = {"@type": "Offer", "name": "Gift card bonus", "description": "Gift card bonus: $10 off", "validThrough": "2027-01-15"}
    offers = {o.text: o for o in extract_business_profile({URL: page(head=ld(ev, standalone))}, URL).offers}
    assert offers["Tasting night"].valid_from == "2026-12-01" and offers["Tasting night"].price == "35" and offers["Tasting night"].price_currency == "EUR"
    assert offers["Gift card bonus: $10 off"].discount_amount == "$10" and offers["Gift card bonus: $10 off"].valid_until == "2027-01-15"


def test_an_offer_without_dates_never_gets_one():
    node = {"@type": "Offer", "name": "Free quote", "description": "Free quote on every job"}
    o = extract_business_profile({URL: page(head=ld(node))}, URL).offers[0]
    assert o.valid_until is None and o.valid_from is None and o.availability is None and o.image_url is None and o.url is None


# ── offers: page text ────────────────────────────────────────────────────────

def test_published_dates_read_only_complete_dates():
    assert _published_dates("Offer ends December 31, 2026") == (None, "2026-12-31")
    assert _published_dates("Starts 1 Nov 2026. Valid through 2027-01-05.") == ("2026-11-01", "2027-01-05")
    assert _published_dates("Sale ends Dec 31") == (None, None)            # no year: not guessed
    assert _published_dates("ends this Friday") == (None, None)            # relative: not guessed
    assert _published_dates("until 04/05/2026") == (None, None)            # ambiguous day/month: not guessed
    assert _published_dates("ends February 30, 2026") == (None, None)      # not a real date


def test_a_discount_banner_card_keeps_its_own_link_picture_and_dates():
    html = page('<div class="promo-card"><img src="/img/sale.jpg" alt="sale"><p>Spring sale: 15% off all repairs</p><a href="/spring">See the sale</a></div>'
                '<small>Valid through April 30, 2027.</small>')
    o = extract_business_profile({URL: html}, URL).offers[0]
    assert o.discount_percent == 15.0 and o.image_url == URL + "img/sale.jpg" and o.url == URL + "spring"
    html2 = page('<p class="note">Coupon: use code SPRING15 for 15% off</p><small>Offer ends March 1, 2027.</small>')
    o2 = extract_business_profile({URL: html2}, URL).offers[0]
    assert o2.promo_code == "SPRING15" and o2.valid_until == "2027-03-01" and o2.valid_from is None


def test_an_offer_line_in_the_page_header_does_not_borrow_the_logo_or_the_header_links():
    html = page('<header><img src="/logo.png" alt="logo"><a href="/book">Book</a><p>Limited time: free shipping</p></header>')
    o = extract_business_profile({URL: html}, URL).offers[0]
    assert o.image_url is None and o.url is None and o.limited is True


# ── contacts ─────────────────────────────────────────────────────────────────

def test_json_ld_contact_points_are_read_with_their_type_and_source():
    org = {"@type": "Organization", "name": "Acme", "contactPoint": [
        {"@type": "ContactPoint", "telephone": "+1-555-010-7777", "contactType": "customer service", "email": "help@acme.example"},
        {"@type": "ContactPoint", "telephone": "+1-555-010-8888", "contactType": "sales"}]}
    pts = {(c.kind, c.value): c for c in extract_business_profile({URL: page(head=ld(org))}, URL).contact_points}
    assert pts[("phone", "+1-555-010-7777")].contact_type == "customer service" and pts[("phone", "+1-555-010-8888")].contact_type == "sales"
    assert pts[("email", "help@acme.example")].method == "json-ld" and pts[("email", "help@acme.example")].source_url == URL


def test_a_branch_keeps_its_own_phone_email_address_and_hours():
    a = {"@type": "LocalBusiness", "name": "Acme North", "telephone": "+1 555 010 1111", "email": "north@acme.example",
         "address": {"streetAddress": "1 North St", "addressLocality": "Austin"}, "openingHours": ["Mo-Fr 09:00-17:00"]}
    b = {"@type": "LocalBusiness", "name": "Acme South", "telephone": "+1 555 010 2222", "address": {"streetAddress": "2 South St", "addressLocality": "Dallas"}}
    p = extract_business_profile({URL: page(head=ld(a, b))}, URL)
    ids = {l["name"]: l["location_id"] for l in p.locations}
    by = {(c.kind, c.value): c for c in p.contact_points}
    assert by[("phone", "+1 555 010 1111")].location_id == ids["Acme North"] and by[("phone", "+1 555 010 2222")].location_id == ids["Acme South"]
    assert by[("email", "north@acme.example")].location_name == "Acme North"
    assert by[("address", "1 North St, Austin")].location_id == ids["Acme North"] and by[("hours", "Mo-Fr 09:00-17:00")].location_id == ids["Acme North"]


def test_a_tel_link_found_first_is_tied_to_its_branch_when_structured_data_names_the_same_number():
    a = {"@type": "LocalBusiness", "name": "Acme North", "telephone": "+1 555 010 1111", "address": "1 North St, Austin"}
    p = extract_business_profile({URL: page('<a href="tel:+15550101111">call</a>', head=ld(a))}, URL)
    phones = [c for c in p.contact_points if c.kind == "phone"]
    assert len(phones) == 1 and phones[0].location_id == p.locations[0]["location_id"]


def test_address_blocks_and_their_phone_belong_to_one_branch():
    html = page('<address>9 Elm Street, Springfield 12345 <a href="tel:+15550103333">555 010 3333</a></address>')
    p = extract_business_profile({URL: html}, URL)
    loc = p.locations[0]
    assert any(c.kind == "address" and c.location_id == loc["location_id"] and c.method == "html-address" for c in p.contact_points)
    assert any(c.kind == "phone" and c.value == "+15550103333" and c.location_id == loc["location_id"] for c in p.contact_points)


def test_invalid_contact_values_are_never_listed():
    org = {"@type": "Organization", "name": "Acme", "telephone": "12", "email": "not-an-email", "contactPoint": {"telephone": "call us", "email": "logo@2x.png"}}
    assert extract_business_profile({URL: page(head=ld(org))}, URL).contact_points == []


# ── backward compatibility ───────────────────────────────────────────────────

OLD_SHAPE = {"offers": [{"text": "Free quote", "source_url": URL, "method": "page-text", "confidence": 0.5}],
             "contact_points": [{"kind": "phone", "value": "+15550101111", "source_url": URL, "method": "tel", "confidence": 0.8}]}


def test_an_older_payload_without_the_new_fields_still_validates_and_gets_empty_defaults():
    p = BusinessProfile(**OLD_SHAPE)
    assert p.offers[0].discount_percent is None and p.offers[0].url is None and p.contact_points[0].location_id is None
    assert BusinessProfile().video_items == [] and BusinessProfile().contact_points == []


def test_a_newer_payload_with_unknown_extra_fields_is_tolerated():
    o = Offer(text="x", source_url=URL, method="json-ld", confidence=0.5, future_field="ok")
    c = ContactPoint(kind="phone", value="+15550101111", source_url=URL, method="tel", confidence=0.5, someday=1)
    assert o.text == "x" and c.kind == "phone"
    assert "future_field" not in o.model_dump()


def test_the_serialised_profile_keeps_every_field_older_readers_use():
    p = extract_business_profile({URL: page('<a href="tel:+15550101111">c</a><h2>Free quote</h2>')}, URL).model_dump()
    assert {"text", "valid_until", "discount", "promo_code", "conditions", "limited", "source_url", "method", "confidence"} <= set(p["offers"][0])
    assert {"kind", "value", "label", "source_url", "method", "confidence"} <= set(p["contact_points"][0])
