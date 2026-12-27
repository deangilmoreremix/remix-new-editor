"""The structured signals (FAQs, jobs, menu items, listings, credentials) come only from a page's own schema.org data."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from schemas import BusinessProfile, FaqItem  # noqa: E402
from structured_facts import page_facts, structured_facts  # noqa: E402

HOME = "https://luigis.example/"
PLAIN = "<html><body><h1>Luigi's</h1><p>Open daily. Ask us anything.</p></body></html>"

STRUCTURED = """<html><head><script type="application/ld+json">
{"@context":"https://schema.org","@graph":[
 {"@type":"Restaurant","name":"Luigi's","address":{"streetAddress":"1 High St","addressLocality":"Leeds"},
  "award":["Best pizza, Leeds Food Awards 2025"],"memberOf":{"@type":"Organization","name":"Slow Food UK"},
  "aggregateRating":{"@type":"AggregateRating","ratingValue":"4.7","reviewCount":"212"},
  "hasMenu":{"@type":"Menu","hasMenuSection":{"@type":"MenuSection","hasMenuItem":[{"@type":"MenuItem","name":"Margherita","description":"Tomato and basil","offers":{"@type":"Offer","price":"9.50","priceCurrency":"GBP"}}]}}},
 {"@type":"FAQPage","mainEntity":[{"@type":"Question","name":"Do you take bookings?","acceptedAnswer":{"@type":"Answer","text":"Yes, online or by phone."}},{"@type":"Question","name":"Do you take bookings?","acceptedAnswer":{"@type":"Answer","text":"duplicate"}}]},
 {"@type":"JobPosting","title":"Line cook","datePosted":"2026-11-01"},
 {"@type":"RealEstateListing","name":"2 bed flat, Headingley","offers":{"@type":"Offer","price":"185000","priceCurrency":"GBP"}}
]}</script></head><body><h1>Luigi's</h1></body></html>"""


def test_structured_signals_come_only_from_the_page_s_own_schema_data():
    facts = structured_facts({HOME: STRUCTURED})
    assert [f["question"] for f in facts["faqs"]] == ["Do you take bookings?"]  # the duplicate question is kept once
    assert facts["faqs"][0]["answer"] == "Yes, online or by phone." and facts["faqs"][0]["source_url"] == HOME
    assert facts["jobs"] == [{"title": "Line cook", "posted": "2026-11-01", "source_url": HOME}]
    assert [m["name"] for m in facts["menu_items"]] == ["Margherita"] and facts["menu_items"][0]["price"]
    assert [l["name"] for l in facts["listings"]] == ["2 bed flat, Headingley"]
    assert {c["kind"] for c in facts["credentials"]} == {"award", "membership", "rating"}
    rating = next(c for c in facts["credentials"] if c["kind"] == "rating")
    assert "4.7" in rating["text"] and "212" in rating["text"] and "as published on the page" in rating["text"]


def test_a_page_without_structured_data_yields_none_of_them():
    facts = structured_facts({HOME: PLAIN})
    assert all(rows == [] for rows in facts.values())
    assert structured_facts({HOME: "<<<not html"})["faqs"] == []
    assert page_facts("<script type='application/ld+json'>{not json</script>", HOME)["faqs"] == []


def test_the_same_fact_on_two_pages_appears_once_and_keeps_its_first_page():
    facts = structured_facts({HOME: STRUCTURED, HOME + "faq": STRUCTURED})
    assert len(facts["faqs"]) == 1 and facts["faqs"][0]["source_url"] == HOME


def test_the_business_profile_carries_the_fields_and_defaults_to_empty():
    prof = BusinessProfile(website=HOME)
    assert prof.faqs == [] and prof.jobs == [] and prof.menu_items == [] and prof.listings == [] and prof.credentials == []
    prof.faqs = [FaqItem(**f) for f in structured_facts({HOME: STRUCTURED})["faqs"]]  # the profile's typed FAQ rows take these rows as they are
    assert BusinessProfile(**prof.model_dump()).faqs[0].question == "Do you take bookings?"


def test_a_page_with_odd_credential_values_is_read_not_an_error():
    """A page can publish a number, true or null where a name is expected: those are skipped and the rest of the page is still read."""
    html = (
        '<script type="application/ld+json">'
        '{"@type":"Restaurant","name":"Luigi\'s","award":1,"memberOf":true,"hasCredential":null}'
        "</script>"
        '<script type="application/ld+json">'
        '{"@type":"Restaurant","name":"Luigi\'s","award":["Best pizza 2024",7,{"name":"Gold plate"}],"memberOf":{"name":"Chamber of Commerce"}}'
        "</script>"
    )
    facts = page_facts(html, HOME)
    assert [c["text"] for c in facts["credentials"]] == ["Best pizza 2024", "Gold plate", "Chamber of Commerce"]
