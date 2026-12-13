"""What the brand profile must say about a site's look and voice: colours by role, fonts by role with weight and style, and its words."""
import json

import brand_style
from business_extractor import extract_business_profile
from crawler import CrawlConfig, ScraplingCrawler
from schemas import BusinessProfile

CSS = """
:root{--primary:#8B272D;--secondary:#264638;--accent:#DFBF87}
html,body{background:#F8F1E2;font-family:'Inter',sans-serif;font-weight:400}
h1,h2,h3{font-family:'Oswald',sans-serif;font-weight:700;font-style:italic}
.btn{background:#DFBF87;color:#232323}
"""
URL = "https://acme.example/"
LD = {"@type": "Plumber", "name": "Acme", "slogan": "We fix it right"}
HOME = (f'<html><head><title>Acme</title><meta name="description" content="Tampa plumbers who show up on time.">'
        f'<script type="application/ld+json">{json.dumps(LD)}</script></head><body>'
        f'<div class="site-tagline">Plumbing done properly</div><h1>Tampa plumbers you can trust</h1></body></html>')


def test_colours_are_given_by_role_and_a_palette_is_kept_without_inventing_any():
    c = brand_style.colors(CSS)
    assert (c["primary"], c["secondary"], c["accent"]) == ("#8b272d", "#264638", "#dfbf87")
    assert c["palette"][0] == "#8b272d" and "#264638" in c["palette"] and "#dfbf87" in c["palette"]
    assert brand_style.colors("a{color:#ff0000} b{color:#ff0000}")["secondary"] is None   # one colour: no second one is made up


def test_a_secondary_colour_is_the_next_most_used_when_the_css_names_none():
    css = "a{color:#8b272d} b{color:#8b272d} c{color:#8b272d} d{color:#224488} e{color:#224488} f{color:#44aa66}"
    c = brand_style.colors(css)
    assert (c["primary"], c["accent"], c["secondary"]) == ("#8b272d", "#224488", "#44aa66")


def test_the_page_background_is_the_colour_the_body_rule_gives():
    assert brand_style.background(CSS) == "#f8f1e2"


def test_heading_and_body_fonts_come_from_their_own_rules_with_weight_and_style():
    r, s = brand_style.roles(CSS), brand_style.role_styles(CSS)
    assert (r["heading"], r["body"]) == ("Oswald", "Inter")
    assert (s["heading_weight"], s["heading_style"], s["body_weight"]) == (700, "italic", 400)


def test_the_crawl_puts_every_brand_fact_from_the_stylesheet_on_the_profile():
    crawler = ScraplingCrawler(CrawlConfig(per_domain_delay_ms=0, checkpoint_dir="/tmp/_t_brand", depth="complete_profile"))
    profile = BusinessProfile(website=URL, extraction_method="x", extracted_at="2026-12-13T00:00:00Z", content_hash="x")
    crawler._apply_brand_css(profile, URL, CSS)
    b = profile.brand
    assert (b.primary_color, b.secondary_color, b.accent_color, b.background_color) == ("#8b272d", "#264638", "#dfbf87", "#f8f1e2")
    assert (b.heading_font, b.body_font, b.heading_weight, b.heading_style) == ("Oswald", "Inter", 700, "italic")


def test_the_slogan_the_tagline_the_headline_and_the_message_are_each_read_from_where_the_site_puts_them():
    b = extract_business_profile({URL: HOME}, URL).brand
    assert b.slogan == "We fix it right"                      # structured data
    assert b.tagline == "Plumbing done properly"               # the element the site calls its tagline
    assert b.headline == "Tampa plumbers you can trust"        # the main heading
    assert b.messaging == "Tampa plumbers who show up on time."  # the meta description


def test_no_tagline_is_made_up_when_the_site_marks_none():
    html = "<html><body><h1>Tampa plumbers</h1><p>Hello there friend.</p></body></html>"
    assert extract_business_profile({URL: html}, URL).brand is None or extract_business_profile({URL: html}, URL).brand.tagline is None
