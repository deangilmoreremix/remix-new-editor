"""Testimonial authors, YouTube/Vimeo embeds, opening hours as text, and address blocks (no network)."""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from business_extractor import extract_business_profile, hours_from_text  # noqa: E402

URL = "https://a.example/"


def profile(html: str, url: str = URL):
    return extract_business_profile({url: html}, url)


def test_hours_range_and_single_days():
    out = hours_from_text("Mon-Fri 9am-5pm, Saturday: 10:00 - 14:00", URL, 0.5)
    by_day = {h.day: (h.open, h.close) for h in out}
    assert by_day["monday"] == ("09:00", "17:00") and by_day["friday"] == ("09:00", "17:00")
    assert by_day["saturday"] == ("10:00", "14:00") and "sunday" not in by_day


def test_hours_iso_style_and_pm_conversion():
    out = hours_from_text("Monday - Sunday 11:00-23:00", URL, 0.8)
    assert len(out) == 7 and out[0].open == "11:00"
    assert hours_from_text("Tue 5pm-10pm", URL, 0.5)[0].close == "22:00"


def test_hours_ignore_unclear_text():
    assert hours_from_text("Call us any time, open late", URL, 0.5) == []
    assert hours_from_text("Mon 99:00-5:00", URL, 0.5) == []


def test_json_ld_opening_hours_string():
    html = '''<script type="application/ld+json">{"@type":"Restaurant","name":"Bella","openingHours":["Mo-Fr 11:00-22:00","Sa 12:00-23:00"]}</script>'''
    got = {h.day: h.open for h in profile(html).opening_hours}
    assert got["monday"] == "11:00" and got["saturday"] == "12:00"
    assert profile(html).opening_hours[0].confidence == 0.85


def test_hours_block_in_the_page():
    html = '<div class="opening-hours"><p>Monday - Friday 8am - 6pm</p><p>Sunday closed</p></div>'
    out = profile(html).opening_hours
    assert {h.day for h in out} == {"monday", "tuesday", "wednesday", "thursday", "friday"}
    assert all(h.source_url == URL and h.confidence < 0.7 for h in out)


def test_blockquote_testimonial_gets_its_author():
    html = '<div class="testimonial"><blockquote>Best pizza in town and lovely staff here.<cite>Maria Lopez</cite></blockquote></div>'
    t = profile(html).testimonials[0]
    assert t.author == "Maria Lopez" and t.text == "Best pizza in town and lovely staff here."


def test_blockquote_without_author_stays_anonymous():
    html = '<div class="reviews"><blockquote>Wonderful service from start to finish today.</blockquote></div>'
    t = profile(html).testimonials[0]
    assert t.author is None and t.confidence == 0.5


def test_youtube_and_vimeo_embeds_are_collected_without_tracking_params():
    html = ('<iframe src="https://www.youtube.com/embed/abc123?rel=0&autoplay=1"></iframe>'
            '<iframe data-src="//player.vimeo.com/video/987654"></iframe>'
            '<iframe src="https://evil.example/embed/x"></iframe>')
    assert profile(html).videos == ["https://www.youtube.com/embed/abc123", "https://player.vimeo.com/video/987654"]


def test_address_block_becomes_a_lower_confidence_location():
    html = "<address>12 Harbour Road, Bristol BS1 4AA</address><address>no number here</address>"
    locs = profile(html).locations
    assert len(locs) == 1 and locs[0]["address"].startswith("12 Harbour") and locs[0]["method"] == "html-address"


def test_two_addresses_mean_multi_location():
    html = "<address>12 Harbour Road, Bristol</address><address>7 Queen Street, Bath</address>"
    assert profile(html).multi_location is True
