"""FAQ, event and rating extraction from saved pages. Offline: no network, no browser."""
import json
import os

from business_extractor import extract_business_profile, restrict_profile
from schemas import JobStatusResponse, JobUsage

HERE = os.path.join(os.path.dirname(__file__), "fixtures")
BASE = "https://x.test/"


def load(name):
    with open(os.path.join(HERE, name), encoding="utf-8") as fh:
        return fh.read()


def profile(name, url=BASE):
    return extract_business_profile({url: load(name)}, BASE)


def test_faq_json_ld_keeps_source():
    p = profile("faq_jsonld.html", "https://x.test/help")
    assert [f.question for f in p.faqs] == ["Do you offer same-day repairs?", "Is there a call-out fee?"]
    assert all(f.source_url == "https://x.test/help" and f.method == "json-ld" for f in p.faqs)


def test_faq_microdata_needs_both_question_and_answer():
    p = profile("faq_microdata.html")
    assert [f.question for f in p.faqs] == ["How long does a service take?"]
    assert p.faqs[0].method == "microdata" and p.faqs[0].answer == "Most visits take about an hour."


def test_faq_class_pairs_only_for_real_questions():
    p = profile("faq_plain.html")
    assert [f.question for f in p.faqs] == ["Can I change my booking?", "Where do I park?"]
    assert p.faqs[0].method == "page-markup" and p.faqs[0].confidence < 0.85


def test_faq_cap_and_dedupe():
    items = "".join(f'<div class="faq-question">Question number {i} here?</div><div class="faq-answer">Answer number {i} is here.</div>' for i in range(60))
    html = f'<html><body><div class="faq">{items}</div><div class="faq">{items}</div></body></html>'
    p = extract_business_profile({BASE: html}, BASE)
    assert len(p.faqs) == 30 and len({f.question for f in p.faqs}) == 30


def test_event_json_ld_resolves_url_and_place():
    p = profile("events_jsonld.html")
    e = p.events[0]
    assert (e.name, e.start_date, e.end_date, e.location) == ("Summer open day", "2027-06-12T10:00", "2027-06-12T16:00", "Riverside Hall")
    assert e.url == "https://x.test/events/open-day" and e.method == "json-ld"


def test_events_from_microdata_and_events_section_but_not_undated_items():
    p = profile("events_html.html", "https://x.test/whats-on")
    by = {e.name: e for e in p.events}
    assert set(by) == {"Wine pairing dinner", "Spring market"}
    assert by["Wine pairing dinner"].location == "The Cellar" and by["Wine pairing dinner"].method == "microdata"
    m = by["Spring market"]
    assert m.start_date == "2027-05-01" and m.end_date is None and m.location == "Town square"
    assert m.url == "https://x.test/events/market" and m.source_url == "https://x.test/whats-on"


def test_rating_microdata():
    r = profile("rating_microdata.html").rating_summary
    assert (r.value, r.best, r.count, r.method) == (4.7, 5.0, 212, "microdata") and r.source_url == BASE


def test_rating_from_labelled_text_only():
    r = profile("rating_text.html").rating_summary
    assert (r.value, r.best, r.count, r.method) == (4.6, 5.0, 1204, "page-text")


def test_rating_never_computed_from_review_text():
    assert profile("rating_none.html").rating_summary is None


def test_json_ld_rating_wins_over_page_text():
    ld = '<script type="application/ld+json">{"@type":"LocalBusiness","name":"Acme","aggregateRating":{"@type":"AggregateRating","ratingValue":"4.2","reviewCount":"10"}}</script>'
    html = f'<html><head>{ld}</head><body><div class="rating">Rated 5/5 from 3 reviews</div></body></html>'
    r = extract_business_profile({BASE: html}, BASE).rating_summary
    assert (r.value, r.count, r.method) == (4.2, 10, "json-ld")


def test_restrict_still_scopes_them():
    p = profile("rating_microdata.html")
    assert restrict_profile(p, ["testimonials"]).rating_summary is not None
    assert restrict_profile(p, ["offers"]).rating_summary is None


def test_usage_model_and_status_carry_it():
    usage = JobUsage(pages_fetched=3, bytes_fetched=2048, elapsed_seconds=1.5, mode="standard")
    status = JobStatusResponse(job_id="j", status="running", usage=usage)
    assert json.loads(status.model_dump_json())["usage"]["bytes_fetched"] == 2048


def test_crawler_counts_pages_and_bytes():
    from crawler import CrawlConfig, ScraplingCrawler
    c = ScraplingCrawler(CrawlConfig())
    c._pages_fetched, c._bytes_fetched = 2, 900
    snap = c.usage_snapshot()
    assert snap["pages_fetched"] == 2 and snap["bytes_fetched"] == 900 and "mode" in snap
