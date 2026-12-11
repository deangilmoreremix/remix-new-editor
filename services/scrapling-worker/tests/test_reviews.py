"""Reviews: a star rating only when the page marks it up; the site's own average only when it publishes one."""
import json
from business_extractor import extract_business_profile

URL = "https://cafe.test/"


def page(ld):
    return f'<html><head><script type="application/ld+json">{json.dumps(ld)}</script></head><body><h1>Cafe</h1></body></html>'


def test_review_markup_keeps_rating_and_author():
    p = extract_business_profile({URL: page({"@context": "https://schema.org", "@type": "LocalBusiness", "name": "Cafe",
        "review": [{"@type": "Review", "reviewBody": "Best espresso in town, friendly staff.", "author": {"@type": "Person", "name": "Ana"},
                    "reviewRating": {"@type": "Rating", "ratingValue": "5"}}]})}, URL)
    t = p.testimonials[0]
    assert (t.author, t.rating, t.kind) == ("Ana", 5.0, "review")


def test_published_average_is_copied_not_computed():
    p = extract_business_profile({URL: page({"@context": "https://schema.org", "@type": "LocalBusiness", "name": "Cafe",
        "aggregateRating": {"@type": "AggregateRating", "ratingValue": "4.6", "reviewCount": "128", "bestRating": "5"}})}, URL)
    r = p.rating_summary
    assert (r.value, r.count, r.best, r.source_url) == (4.6, 128, 5.0, URL)


def test_no_rating_means_none_and_junk_is_ignored():
    p = extract_business_profile({URL: page({"@context": "https://schema.org", "@type": "LocalBusiness", "name": "Cafe",
        "aggregateRating": {"@type": "AggregateRating", "ratingValue": "lots"}})}, URL)
    assert p.rating_summary is None


def test_review_nested_in_a_product_remembers_which_product_and_when():
    p = extract_business_profile({URL: page({"@context": "https://schema.org", "@type": "Product", "name": "Green tea",
        "review": [{"@type": "Review", "reviewBody": "Fresh and grassy, I buy it every month.", "datePublished": "2026-03-02",
                    "author": "Ana", "reviewRating": {"@type": "Rating", "ratingValue": "5"}}]})}, URL)
    t = p.testimonials[0]
    assert (t.about, t.date, t.author, t.kind) == ("Green tea", "2026-03-02", "Ana", "review")


def test_item_reviewed_names_the_service_without_nesting():
    p = extract_business_profile({URL: page({"@context": "https://schema.org", "@type": "Review", "reviewBody": "The deep clean was thorough and on time.",
        "itemReviewed": {"@type": "Service", "name": "Deep cleaning"}, "author": {"@type": "Person", "name": "Bo"}})}, URL)
    assert p.testimonials[0].about == "Deep cleaning"


def test_review_with_no_date_or_subject_stays_without_them():
    p = extract_business_profile({URL: page({"@context": "https://schema.org", "@type": "LocalBusiness", "name": "Cafe",
        "review": [{"@type": "Review", "reviewBody": "Lovely place for a quiet coffee.", "author": "Cy"}]})}, URL)
    t = p.testimonials[0]
    assert t.date is None and t.about == "Cafe"  # nested in the business, so it is about the business


def test_case_study_block_becomes_a_success_story_without_an_author():
    html = ('<html><body><section class="case-study"><h3>Smith family kitchen</h3>'
            '<p>We rebuilt the Smith family kitchen over six weeks, keeping the original floor.</p></section></body></html>')
    p = extract_business_profile({URL: html}, URL)
    t = p.testimonials[0]
    assert (t.kind, t.about, t.author) == ("success_story", "Smith family kitchen", None)
    assert t.confidence < 0.5
