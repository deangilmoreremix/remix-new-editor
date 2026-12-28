"""Phase 26 extractors, each against HTML fixtures: FAQs, ratings/reviews, events, team, headlines, industry hints, CTAs."""
import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from scrapling.parser import Selector  # noqa: E402

from business_extractor import extract_business_profile  # noqa: E402
from site_signals import (  # noqa: E402
    events_from_page, extract_site_signals, faqs_from_page, headlines_from_page, industry_from_page,
    merge_rows, ratings_from_page, team_from_page,
)

U = "https://acme.example/"


def sel(html: str) -> Selector:
    return Selector(html, url=U)


def ld(*nodes) -> str:
    return "".join(f'<script type="application/ld+json">{json.dumps(n)}</script>' for n in nodes)


def provenance(rows):
    assert rows
    for r in rows:
        assert r["source_url"] == U and r["method"] and isinstance(r["confidence"], float)


# ── FAQs ─────────────────────────────────────────────────────────────────────

def test_faq_json_ld_details_and_question_headings():
    html = "<html><head>" + ld({"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [
        {"@type": "Question", "name": "Do you deliver?", "acceptedAnswer": {"@type": "Answer", "text": "<p>Yes, within 5 miles.</p>"}}]}) + """</head><body>
    <details><summary>What are your hours?</summary><p>9 to 5, Monday to Friday.</p></details>
    <details><summary>Empty expander?</summary></details>
    <details><summary>Show more</summary><p>Not a question and not in an FAQ block.</p></details>
    <h3>Can I bring my dog?</h3><p>Dogs are welcome on the patio.</p><p>Please keep them on a lead.</p><h3>Next section</h3>
    <h2>Unanswered question?</h2><h2>Our story</h2><p>We began in 1999.</p>
    </body></html>"""
    rows = faqs_from_page(sel(html), U)
    by_method = {r["method"]: r for r in rows}
    assert by_method["json-ld"]["question"] == "Do you deliver?" and by_method["json-ld"]["answer"] == "Yes, within 5 miles."
    assert by_method["details-summary"]["question"] == "What are your hours?" and "9 to 5" in by_method["details-summary"]["answer"]
    heading = by_method["question-heading"]
    assert heading["question"] == "Can I bring my dog?" and "patio" in heading["answer"] and "lead" in heading["answer"]
    assert "Next section" not in heading["answer"]
    questions = [r["question"] for r in rows]
    assert "Empty expander?" not in questions and "Show more" not in questions and "Unanswered question?" not in questions
    assert by_method["json-ld"]["confidence"] > by_method["details-summary"]["confidence"] > heading["confidence"]
    provenance(rows)


def test_faq_microdata():
    html = """<div itemscope itemtype="https://schema.org/Question"><h3 itemprop="name">Is parking free?</h3>
    <div itemprop="acceptedAnswer" itemscope itemtype="https://schema.org/Answer"><div itemprop="text">Yes, after 6pm.</div></div></div>"""
    rows = faqs_from_page(sel(html), U)
    assert rows[0]["question"] == "Is parking free?" and rows[0]["answer"] == "Yes, after 6pm." and rows[0]["method"] == "microdata"


def test_plain_page_gives_no_faqs():
    assert faqs_from_page(sel("<html><body><h1>Welcome</h1><p>What? Nothing here.</p></body></html>"), U) == []


# ── Ratings / reviews ────────────────────────────────────────────────────────

def test_ratings_json_ld_aggregate_and_review_keep_publisher_values_only():
    html = ld({"@context": "https://schema.org", "@type": "Restaurant", "name": "Acme Cafe",
               "aggregateRating": {"@type": "AggregateRating", "ratingValue": "4.6", "reviewCount": "212"},
               "review": [{"@type": "Review", "author": {"@type": "Person", "name": "Sam"}, "datePublished": "2026-01-02",
                           "reviewBody": "Lovely place.", "publisher": {"@type": "Organization", "name": "Google"},
                           "reviewRating": {"@type": "Rating", "ratingValue": 5}}]})
    rows = ratings_from_page(sel("<html><head>" + html + "</head></html>"), U)
    agg = next(r for r in rows if r["kind"] == "aggregate")
    assert agg["rating_value"] == 4.6 and agg["best_rating"] == 5.0 and agg["review_count"] == 212 and agg["item_name"] == "Acme Cafe"
    assert agg["published_by"] == "site" and agg["method"] == "json-ld"
    rev = next(r for r in rows if r["kind"] == "review")
    assert rev["rating_value"] == 5 and rev["author"] == "Sam" and rev["source_name"] == "Google" and rev["text"] == "Lovely place."
    provenance(rows)


def test_ratings_reject_implausible_or_countless_aggregates():
    bad = ld({"@type": "LocalBusiness", "name": "X", "aggregateRating": {"@type": "AggregateRating", "ratingValue": "9.9"}},
             {"@type": "LocalBusiness", "name": "Y", "aggregateRating": {"@type": "AggregateRating", "ratingValue": "4.9"}},
             {"@type": "LocalBusiness", "name": "Z", "aggregateRating": {"@type": "AggregateRating", "ratingValue": "high", "reviewCount": 4}})
    assert ratings_from_page(sel("<html><head>" + bad + "</head></html>"), U) == []  # out of scale, no count, not a number


def test_ratings_microdata():
    html = """<div itemscope itemtype="https://schema.org/AggregateRating"><span itemprop="ratingValue">4.2</span>
    <meta itemprop="bestRating" content="5"><span itemprop="reviewCount">37</span></div>"""
    rows = ratings_from_page(sel(html), U)
    assert rows[0]["rating_value"] == 4.2 and rows[0]["review_count"] == 37 and rows[0]["method"] == "microdata"


def test_page_text_stars_are_not_ratings():
    assert ratings_from_page(sel("<html><body><p>Rated 5 stars by 100 customers!</p></body></html>"), U) == []


# ── Events ───────────────────────────────────────────────────────────────────

def test_events_json_ld_and_microdata():
    html = "<html><head>" + ld({"@type": "MusicEvent", "name": "Jazz Night", "startDate": "2026-12-20T19:00", "endDate": "2026-12-20T22:00",
                                "url": "/events/jazz", "description": "Live trio.", "eventStatus": "https://schema.org/EventScheduled",
                                "location": {"@type": "Place", "name": "Acme Hall", "address": {"streetAddress": "1 Main St", "addressLocality": "Austin"}}}) + """</head><body>
    <div itemscope itemtype="https://schema.org/Event"><span itemprop="name">Open Day</span><time itemprop="startDate" datetime="2027-01-05">Jan 5</time>
    <span itemprop="location">Head office</span></div></body></html>"""
    rows = events_from_page(sel(html), U)
    ld_row = next(r for r in rows if r["method"] == "json-ld")
    assert ld_row["name"] == "Jazz Night" and ld_row["start_date"] == "2026-12-20T19:00" and ld_row["url"] == "https://acme.example/events/jazz"
    assert ld_row["location"] == "Acme Hall, 1 Main St, Austin" and ld_row["status"] == "EventScheduled"
    md = next(r for r in rows if r["method"] == "microdata")
    assert md["name"] == "Open Day" and md["start_date"] == "2027-01-05" and md["location"] == "Head office"
    provenance(rows)


def test_nameless_event_and_non_event_ignored():
    html = "<html><head>" + ld({"@type": "Event", "startDate": "2026-01-01"}, {"@type": "Product", "name": "Mug"}) + "</head></html>"
    assert events_from_page(sel(html), U) == []


# ── Team ─────────────────────────────────────────────────────────────────────

def test_team_json_ld_employees_names_and_roles_only():
    html = "<html><head>" + ld({"@type": "Organization", "name": "Acme", "employee": [
        {"@type": "Person", "name": "Ada Lovelace", "jobTitle": "Head Plumber", "email": "ada@acme.example", "telephone": "555-0101", "url": "/team/ada"},
        {"@type": "Person", "name": "Grace Hopper"}]}) + "</head></html>"
    rows = team_from_page(sel(html), U)
    assert [(r["name"], r["role"]) for r in rows] == [("Ada Lovelace", "Head Plumber"), ("Grace Hopper", None)]
    assert rows[0]["profile_url"] == "https://acme.example/team/ada"
    assert all("email" not in r and "telephone" not in r and "ada@" not in json.dumps(r) and "555" not in json.dumps(r) for r in rows)
    provenance(rows)


def test_review_author_person_is_not_a_team_member():
    html = "<html><head>" + ld({"@type": "LocalBusiness", "name": "Acme", "review": [
        {"@type": "Review", "author": {"@type": "Person", "name": "Sam Customer"}, "reviewRating": {"ratingValue": 5}}]}) + "</head></html>"
    assert team_from_page(sel(html), U) == []


def test_team_section_markup_and_contact_data_is_dropped():
    html = """<html><body><section class="our-team"><h2>Meet the team</h2>
    <div class="team-member"><h3>Ada Lovelace</h3><p class="role">Head Plumber</p><a href="mailto:ada@acme.example">email</a><a href="/team/ada">Bio</a><p>Call 555-0101</p></div>
    <div class="team-member"><h3>Grace Hopper</h3><p>Apprentice</p></div>
    <div class="team-member"><h3>Our values</h3><p>We care.</p></div>
    </section></body></html>"""
    rows = team_from_page(sel(html), U)
    assert [(r["name"], r["role"], r["method"]) for r in rows] == [("Ada Lovelace", "Head Plumber", "team-section"), ("Grace Hopper", "Apprentice", "team-section")]
    assert rows[0]["profile_url"] == "https://acme.example/team/ada"  # mailto is never used as a link
    assert rows[0]["confidence"] > rows[1]["confidence"]  # explicit role class beats a positional guess
    assert "555" not in json.dumps(rows) and "mailto" not in json.dumps(rows)


def test_team_microdata_and_single_card_is_not_a_section():
    md = """<div itemscope itemtype="https://schema.org/Person"><span itemprop="name">Linus T</span><span itemprop="jobTitle">Mechanic</span></div>"""
    assert [(r["name"], r["role"], r["method"]) for r in team_from_page(sel(md), U)] == [("Linus T", "Mechanic", "microdata")]
    lone = """<div class="team"><div class="team-member"><h3>Ada Lovelace</h3><p>Boss</p></div></div>"""
    assert team_from_page(sel(lone), U) == []


# ── Headlines ────────────────────────────────────────────────────────────────

def test_headline_h1_and_hero():
    html = """<html><body><div class="hero-banner"><h2>Plumbing done right</h2><p>Same-day callouts across Austin.</p></div>
    <h1>Acme Plumbing</h1></body></html>"""
    rows = headlines_from_page(sel(html), U)
    assert rows[0] == {"text": "Acme Plumbing", "subtext": None, "kind": "h1", "source_url": U, "method": "html-h1", "confidence": 0.8}
    hero = next(r for r in rows if r["kind"] == "hero")
    assert hero["text"] == "Plumbing done right" and hero["subtext"] == "Same-day callouts across Austin." and hero["method"] == "hero-section"


def test_hero_with_same_text_as_h1_enriches_instead_of_duplicating():
    html = """<section class="hero"><h1>Big Savings</h1><p>This week only.</p></section>"""
    rows = headlines_from_page(sel(html), U)
    assert len(rows) == 1 and rows[0]["subtext"] == "This week only."


def test_no_headings_no_headlines():
    assert headlines_from_page(sel("<html><body><p>hi</p></body></html>"), U) == []


# ── Industry hints ───────────────────────────────────────────────────────────

def test_industry_from_schema_types_and_opengraph_without_guessing():
    html = "<html><head>" + ld({"@type": ["Organization", "Plumber"], "name": "Acme", "additionalType": "https://www.productontology.org/id/Plumber", "naics": "238220"},
                                 {"@type": "WebSite", "name": "Acme"}, {"@type": "BreadcrumbList"}) + """
    <meta property="og:type" content="business.business"><meta property="article:section" content="Home services">
    <meta name="category" content="Trades"></head></html>"""
    rows = industry_from_page(sel(html), U)
    values = {(r["kind"], r["value"]) for r in rows}
    assert ("schema-type", "Plumber") in values and ("og-type", "business.business") in values and ("naics", "238220") in values
    assert ("og-section", "Home services") in values and ("meta-category", "Trades") in values
    assert not any(r["value"] in ("WebSite", "Organization", "BreadcrumbList") for r in rows)
    assert next(r for r in rows if r["value"] == "Plumber")["label"] == "Plumber"
    provenance(rows)


def test_industry_label_splits_camel_case_and_generic_pages_give_nothing():
    html = "<html><head>" + ld({"@type": "HomeAndConstructionBusiness", "name": "A"}) + "</head></html>"
    assert industry_from_page(sel(html), U)[0]["label"] == "Home And Construction Business"
    plain = '<html><head><meta property="og:type" content="website"><title>Acme</title></head><body>We are plumbers.</body></html>'
    assert industry_from_page(sel(plain), U) == []  # the word "plumbers" in the copy is NOT a hint


# ── CTAs (business_extractor) ────────────────────────────────────────────────

def test_ctas_carry_text_intent_method_and_confidence():
    html = """<html><body><h1>Acme</h1>
    <a href="/book">Book a table</a><a href="https://calendly.com/acme/30min">Pick a time</a>
    <a class="btn cta" href="/gallery">See our work</a><a class="link" href="/about">About</a><a href="/shop">Shop now</a></body></html>"""
    prof = extract_business_profile({U: html}, U)
    by_text = {c.text: c for c in prof.ctas}
    assert by_text["Book a table"].intent == "booking" and by_text["Book a table"].method == "anchor-text" and by_text["Book a table"].source_url == U
    assert by_text["Pick a time"].intent == "booking" and by_text["Pick a time"].method == "booking-platform"
    assert by_text["See our work"].intent == "other" and by_text["See our work"].method == "cta-class"
    assert by_text["Shop now"].intent == "purchase"
    assert "About" not in by_text
    assert all(isinstance(c.confidence, float) for c in prof.ctas)


# ── Merge / end to end ───────────────────────────────────────────────────────

def test_merge_dedupes_and_higher_confidence_wins_and_caps():
    a = [{"question": "Q?", "answer": "low", "confidence": 0.5, "method": "question-heading", "source_url": U}]
    b = [{"question": "q?", "answer": "high", "confidence": 0.95, "method": "json-ld", "source_url": U}]
    merged = merge_rows("faqs", a, b)
    assert len(merged) == 1 and merged[0]["answer"] == "high"
    many = [{"name": f"P{i}", "role": None, "confidence": 0.5, "method": "m", "source_url": U} for i in range(100)]
    assert len(merge_rows("team_members", many)) == 40


def test_extract_site_signals_across_pages_survives_garbage():
    pages = {U: "<html><head>" + ld({"@type": "Dentist", "name": "D"}) + "</head><body><h1>Smile</h1></body></html>", U + "x": "", U + "y": "<<<not html"}
    out = extract_site_signals(pages)
    assert set(out) == {"faqs", "ratings", "events", "team_members", "headlines", "industry_hints"}
    assert out["headlines"][0]["text"] == "Smile" and out["industry_hints"][0]["value"] == "Dentist"


# ── Questions with no answer: kept as unanswered_questions, never given an invented answer ──

def _crawler_with(pages: dict):
    from crawler import CrawlConfig, ScraplingCrawler
    c = ScraplingCrawler(CrawlConfig())
    c._pages = pages
    return c


def test_answerless_json_ld_question_goes_to_unanswered_questions_not_faqs():
    from schemas import BusinessProfile
    c = _crawler_with({U: '<html><body><h1>Acme</h1></body></html>'})
    p = BusinessProfile()
    c._merge_site_signals(p, [
        {"question": "Do you deliver?", "answer": None, "source_url": U, "method": "json-ld", "confidence": 0.95},
        {"question": "Are you open Sundays?", "answer": "Yes, 10 to 4.", "source_url": U, "method": "json-ld", "confidence": 0.95},
    ])
    assert [f.question for f in p.faqs] == ["Are you open Sundays?"] and p.faqs[0].answer == "Yes, 10 to 4."
    assert [q.question for q in p.unanswered_questions] == ["Do you deliver?"]
    assert not hasattr(p.unanswered_questions[0], "answer")  # nothing to put an invented answer in
    assert p.unanswered_questions[0].source_url == U and p.unanswered_questions[0].method == "json-ld"


def test_an_answered_row_is_never_displaced_by_a_higher_confidence_answerless_one():
    from schemas import BusinessProfile, FaqItem
    c = _crawler_with({})
    p = BusinessProfile(faqs=[FaqItem(question="Do you deliver?", answer="Within 5 miles.", source_url=U, method="page-markup", confidence=0.5)])
    c._merge_site_signals(p, [{"question": "do you deliver?", "answer": None, "source_url": U, "method": "json-ld", "confidence": 0.95}])
    assert len(p.faqs) == 1 and p.faqs[0].answer == "Within 5 miles."
    assert p.unanswered_questions == []  # already answered, so not listed as open


def test_unanswered_questions_are_deduped_and_need_a_source_page():
    from schemas import BusinessProfile
    c = _crawler_with({})
    p = BusinessProfile()
    c._merge_site_signals(p, [
        {"question": "Parking?", "answer": None, "source_url": U, "method": "json-ld", "confidence": 0.9},
        {"question": "PARKING?", "answer": None, "source_url": U + "faq", "method": "json-ld", "confidence": 0.95},
        {"question": "No source?", "answer": None, "source_url": "", "method": "json-ld", "confidence": 0.9},
    ])
    assert len(p.unanswered_questions) == 1 and p.unanswered_questions[0].confidence == 0.95
