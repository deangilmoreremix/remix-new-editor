"""Marketing and sales intelligence: what a page publishes about offers, proof, reasons and where to book or buy, read word for word."""
import json

from business_extractor import _cta_detail, _offer_detail, extract_business_profile

U = "https://shop.test/"
LD = {"@context": "https://schema.org", "@graph": [
    {"@type": "Plumber", "name": "Riverside Plumbing", "aggregateRating": {"@type": "AggregateRating", "ratingValue": "4.8", "reviewCount": "212"}},
    {"@type": "Review", "reviewBody": "Fixed our leak in an hour.", "author": {"@type": "Person", "name": "Ana"}, "reviewRating": {"@type": "Rating", "ratingValue": "5"}},
    {"@type": "FAQPage", "mainEntity": [{"@type": "Question", "name": "Do you charge call-out fees?", "acceptedAnswer": {"@type": "Answer", "text": "Not within the city."}}]},
    {"@type": "Event", "name": "Open day", "startDate": "2027-05-02"},
]}
BODY = """
<h1>Plumbing you can count on</h1>
<p>Same-day repairs across the city, backed by a 100% satisfaction guarantee.</p>
<p>Spring special: 20% off drain cleaning with code SPRING20 on orders over $100, new customers only. Limited time.</p>
<p>Free estimate on every job.</p>
<h2>Why choose us</h2><ul><li>Engineers on call day and night</li><li>Fixed prices agreed before we start</li><li>Licensed engineers on every call</li></ul>
<div class="case-study"><h3>The flooded basement</h3><p>We cleared a burst main and restored the floor in two days for a family of five.</p></div>
<a href="/book">Book a visit</a> <a href="https://www.opentable.com/r/riverside">Reserve a table</a>
<a href="https://calendly.com/riverside/visit">Schedule an appointment</a> <a href="/shop">Shop now</a> <a href="/contact">Contact us</a>
"""
HTML = f'<html><head><script type="application/ld+json">{json.dumps(LD)}</script></head><body>{BODY}</body></html>'


def profile():
    return extract_business_profile({U: HTML}, U)


def test_an_offer_keeps_its_own_discount_code_conditions_and_limit():
    p = profile()
    offer = next(o for o in p.offers if "20%" in o.text)
    assert offer.discount == "20% off"
    assert offer.promo_code == "SPRING20"
    assert "orders over $100" in offer.conditions and "new customers" in offer.conditions
    assert offer.limited is True and offer.season == "spring"


def test_a_free_estimate_is_a_discount_of_its_own_and_states_nothing_it_does_not_say():
    d = _offer_detail("Free estimate on every job.")
    assert d["discount"] == "Free estimate" and "promo_code" not in d and "conditions" not in d and d["limited"] is None


def test_the_guarantee_the_rating_the_review_the_faq_and_the_event_are_each_read_with_their_source():
    p = profile()
    assert any(sp.kind == "guarantee" and "100% satisfaction guarantee" in sp.text for sp in p.selling_points)
    assert p.rating_summary and p.rating_summary.value == 4.8 and p.rating_summary.source_url == U
    assert any(t.kind == "review" and t.author == "Ana" and t.rating == 5 for t in p.testimonials)
    assert p.faqs[0].question == "Do you charge call-out fees?" and p.faqs[0].source_url == U
    assert p.events[0].name == "Open day" and p.events[0].start_date == "2027-05-02"


def test_the_reasons_a_page_gives_for_choosing_it_are_kept_word_for_word():
    points = profile().selling_points
    assert [sp.text for sp in points if sp.kind == "reason"] == ["Engineers on call day and night", "Fixed prices agreed before we start"]
    # A reason that is also a credential is kept once, as the credential, not twice.
    assert [sp.kind for sp in points if sp.text == "Licensed engineers on every call"] == ["credential"]


def test_a_case_study_block_is_a_success_story_with_its_own_heading():
    story = next(t for t in profile().testimonials if t.kind == "success_story")
    assert story.about == "The flooded basement" and "burst main" in story.text


def test_each_link_says_whether_it_books_reserves_schedules_shops_or_contacts():
    detail = {c.text: (c.intent, c.detail) for c in profile().ctas}
    assert detail["Book a visit"] == ("booking", "booking")
    assert detail["Reserve a table"] == ("booking", "reservation")
    assert detail["Schedule an appointment"] == ("booking", "appointment")
    assert detail["Shop now"] == ("purchase", "shopping")
    assert detail["Contact us"] == ("contact", "contact")


def test_a_link_kind_follows_the_words_and_the_address_and_never_changes_the_intent():
    assert _cta_detail("booking", "Book now", "https://resy.com/cities/x") == "reservation"
    assert _cta_detail("booking", "Book now", "https://acuityscheduling.com/x") == "booking"
    assert _cta_detail("quote", "Get a quote", "https://x.test/q") == "quote"


def test_no_offer_is_made_up_for_a_page_that_has_none():
    p = extract_business_profile({U: "<html><body><h1>Welcome</h1><p>We fix pipes.</p></body></html>"}, U)
    assert p.offers == [] and p.events == [] and p.faqs == []
