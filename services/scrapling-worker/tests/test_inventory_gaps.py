import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import brand_style  # noqa: E402
from business_extractor import _season_of, extract_business_profile, restrict_profile  # noqa: E402

URL = "https://shop.example/"
ITEM_URL = "https://shop.example/p/green-tea"


def page(ld=None, body=""):
    head = f'<script type="application/ld+json">{json.dumps(ld)}</script>' if ld else ""
    return f"<html><head>{head}</head><body>{body}</body></html>"


# --- history -----------------------------------------------------------------------------------------------------------------

def test_founding_date_in_json_ld_becomes_a_history_fact():
    p = extract_business_profile({URL: page({"@type": "LocalBusiness", "name": "Acme", "foundingDate": "1987-04-01"})}, URL)
    assert [(h.text, h.year, h.method) for h in p.history] == [("Founded in 1987", 1987, "json-ld")]


def test_history_sentence_is_kept_word_for_word_with_its_source():
    html = page(body="<p>Acme was founded in 1992 by two brothers. We love tea.</p>")
    p = extract_business_profile({URL: html}, URL)
    assert [h.text for h in p.history] == ["Acme was founded in 1992 by two brothers."]
    assert p.history[0].source_url == URL and p.history[0].year == 1992


def test_a_future_year_is_rejected_and_nothing_is_calculated():
    p = extract_business_profile({URL: page(body="<p>Opening in 2099 soon.</p>"), }, URL)
    assert p.history == []
    q = extract_business_profile({URL: page({"@type": "LocalBusiness", "name": "A", "foundingDate": "2099-01-01"})}, URL)
    assert q.history == []


def test_history_is_read_only_from_the_homepage_or_about_style_pages():
    other = "https://shop.example/blog/post"
    p = extract_business_profile({URL: "<html></html>", other: page(body="<p>We were established in 1990 in Ohio.</p>")}, URL)
    assert p.history == []
    about = "https://shop.example/about"
    q = extract_business_profile({URL: "<html></html>", about: page(body="<p>We were established in 1990 in Ohio.</p>")}, URL)
    assert len(q.history) == 1


def test_history_follows_the_info_section():
    p = extract_business_profile({URL: page({"@type": "LocalBusiness", "name": "Acme", "foundingDate": "1987"})}, URL)
    assert restrict_profile(p, {"info"}).history
    assert restrict_profile(p, {"brand"}).history == []


# --- page background colour ----------------------------------------------------------------------------------------------------

def test_page_background_comes_from_html_body_or_root_rules_only():
    css = "body{background:#FAF7F0;color:#111}.hero{background:#ff0000}:root{--x:#00f}"
    assert brand_style.background(css) == "#faf7f0"


def test_dark_and_white_pages_are_kept_and_no_rule_means_none():
    assert brand_style.background("html{background-color:#000}") == "#000000"
    assert brand_style.background("body{background:#fff}") == "#ffffff"
    assert brand_style.background(".card{background:#123456}") is None
    assert brand_style.background("body{background:url(a.png)}") is None


# --- seasons -------------------------------------------------------------------------------------------------------------------

def test_season_is_named_only_when_the_offer_words_say_so():
    assert _season_of("Black Friday: 20% off everything") == "black friday"
    assert _season_of("Holiday special, free shipping") == "holiday"
    assert _season_of("20% off your first visit") is None


def test_offers_get_their_season_from_their_own_text():
    html = page(body="<p>Free estimate this winter!</p><p>20% off your first visit</p>")
    seasons = {o.text: o.season for o in extract_business_profile({URL: html}, URL).offers}
    assert seasons == {"Free estimate this winter!": "winter", "20% off your first visit": None}


# --- demonstration videos on a single product / service page ------------------------------------------------------------------

VIDEO = '<video src="/media/demo.mp4"></video><iframe src="https://www.youtube.com/embed/abc123?rel=0"></iframe>'


def test_a_single_item_page_keeps_the_videos_it_publishes():
    html = page({"@type": "Product", "name": "Green tea"}, VIDEO)
    pr = extract_business_profile({URL: "<html></html>", ITEM_URL: html}, URL).products[0]
    assert pr.video_urls == ["https://shop.example/media/demo.mp4", "https://www.youtube.com/embed/abc123"]


def test_videos_are_not_attributed_on_the_homepage_or_on_a_page_with_several_items():
    home = extract_business_profile({URL: page({"@type": "Product", "name": "Green tea"}, VIDEO)}, URL).products[0]
    assert home.video_urls == []
    two = extract_business_profile({URL: "<html></html>", ITEM_URL: page([{"@type": "Product", "name": "A"}, {"@type": "Product", "name": "B"}], VIDEO)}, URL).products
    assert [p.video_urls for p in two] == [[], []]
