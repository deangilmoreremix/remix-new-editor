import json
from business_extractor import extract_business_profile, restrict_profile

LD = {"@context": "https://schema.org", "@graph": [
    {"@type": "FAQPage", "mainEntity": [{"@type": "Question", "name": "Do you take walk-ins?",
        "acceptedAnswer": {"@type": "Answer", "text": "Yes, weekdays before 5pm."}}]},
    {"@type": "Event", "name": "Spring tasting night", "startDate": "2027-03-14", "location": {"name": "Main hall"}},
]}


def page(body=""):
    return f'<html><head><script type="application/ld+json">{json.dumps(LD)}</script></head><body>{body}</body></html>'


def test_faq_and_event_from_json_ld_keep_source():
    p = extract_business_profile({"https://x.test/": page()}, "https://x.test/")
    assert p.faqs[0].question == "Do you take walk-ins?" and p.faqs[0].source_url == "https://x.test/"
    assert p.events[0].name == "Spring tasting night" and p.events[0].start_date == "2027-03-14"
    assert p.events[0].end_date is None  # not stated, not guessed


def test_details_summary_faq_needs_a_question():
    html = "<html><body><details><summary>Is parking free?</summary>Yes, behind the shop.</details><details><summary>Hours</summary>Mon-Fri</details></body></html>"
    p = extract_business_profile({"https://x.test/faq": html}, "https://x.test/")
    assert [f.question for f in p.faqs] == ["Is parking free?"]


def test_restrict_keeps_them_only_with_info():
    p = extract_business_profile({"https://x.test/": page()}, "https://x.test/")
    assert restrict_profile(p, ["info"]).faqs and not restrict_profile(p, ["offers"]).faqs
