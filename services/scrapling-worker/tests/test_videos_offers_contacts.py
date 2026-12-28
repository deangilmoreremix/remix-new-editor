"""Task 03 (VP-007 videos, VP-008 offers, VP-009 contacts): what the worker returns, read only from what the pages print."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from business_extractor import classify_video_url, extract_business_profile, restrict_profile  # noqa: E402
from schemas import BusinessProfile  # noqa: E402

URL = "https://acme.example/"


def page(body="", head=""):
    return f"<html><head>{head}</head><body>{body}</body></html>"


def ld(*nodes):
    return "".join(f'<script type="application/ld+json">{json.dumps(n)}</script>' for n in nodes)


# ── videos ───────────────────────────────────────────────────────────────────

def test_classify_video_url_knows_file_and_the_three_providers_only():
    assert classify_video_url("https://cdn.example/a/b.mp4?x=1") == ("file", None, "cdn.example/a/b.mp4")
    assert classify_video_url("https://cdn.example/live/index.m3u8")[0] == "file"
    assert classify_video_url("https://www.youtube.com/watch?v=abcDEF12345")[1:] == ("youtube", "youtube:abcDEF12345")
    assert classify_video_url("https://youtu.be/abcDEF12345?t=3")[2] == "youtube:abcDEF12345"
    assert classify_video_url("https://www.youtube-nocookie.com/embed/abcDEF12345")[2] == "youtube:abcDEF12345"
    assert classify_video_url("https://player.vimeo.com/video/123456789?h=zz")[1:] == ("vimeo", "vimeo:123456789")
    assert classify_video_url("https://vimeo.com/123456789")[2] == "vimeo:123456789"
    assert classify_video_url("https://fast.wistia.net/embed/iframe/abc123xyz9")[1:] == ("wistia", "wistia:abc123xyz9")
    assert classify_video_url("https://acme.wistia.com/medias/abc123xyz9")[2] == "wistia:abc123xyz9"
    assert classify_video_url("https://example.com/about") is None
    assert classify_video_url("javascript:alert(1)") is None
    assert classify_video_url("ftp://x.test/a.mp4") is None


def test_every_way_a_page_publishes_a_video_is_listed_with_what_it_printed():
    html = page(
        '<video poster="/p/poster.jpg" title="Shop tour"><source src="/media/tour.mp4"></video>'
        '<iframe src="https://www.youtube.com/embed/abcDEF12345?rel=0" title="Our story"></iframe>'
        '<iframe data-src="//player.vimeo.com/video/123456789"></iframe>'
        '<iframe src="https://fast.wistia.net/embed/iframe/abc123xyz9" title="Demo"></iframe>'
        '<a href="/files/promo.webm">Download our promo</a><a href="/files/live.m3u8">watch</a>'
        '<a href="https://example.org/blog">a blog</a>',
        head='<meta property="og:video" content="https://cdn.example/og.mp4"><meta property="og:image" content="/og.jpg"><meta property="og:title" content="Our clip">'
        + ld({"@type": "VideoObject", "name": "Spring sale", "contentUrl": "https://cdn.example/sale.mp4", "thumbnailUrl": "https://cdn.example/sale.jpg"}),
    )
    items = {v.url: v for v in extract_business_profile({URL: html}, URL).video_items}
    assert items[URL + "media/tour.mp4"].title == "Shop tour" and items[URL + "media/tour.mp4"].thumbnail_url == URL + "p/poster.jpg"
    assert items[URL + "media/tour.mp4"].kind == "file" and items[URL + "media/tour.mp4"].source_url == URL
    yt = items["https://www.youtube.com/embed/abcDEF12345?rel=0"]
    assert (yt.kind, yt.provider, yt.title, yt.thumbnail_url) == ("embed", "youtube", "Our story", None)   # never a derived thumbnail
    assert items["https://player.vimeo.com/video/123456789"].provider == "vimeo"
    assert items["https://fast.wistia.net/embed/iframe/abc123xyz9"].title == "Demo"
    assert items[URL + "files/promo.webm"].title == "Download our promo" and items[URL + "files/promo.webm"].method == "link"
    assert items[URL + "files/live.m3u8"].title is None   # "watch" is not a title
    assert items["https://cdn.example/sale.mp4"].title == "Spring sale" and items["https://cdn.example/sale.mp4"].thumbnail_url == "https://cdn.example/sale.jpg"
    og = items["https://cdn.example/og.mp4"]
    assert (og.title, og.thumbnail_url, og.method) == ("Our clip", URL + "og.jpg", "og-video")
    assert "https://example.org/blog" not in items


def test_the_same_video_found_twice_is_one_item_and_the_second_mention_fills_gaps():
    a = page('<iframe src="https://www.youtube.com/embed/abcDEF12345"></iframe>')
    b = page('<a href="https://youtu.be/abcDEF12345" title="Welcome film">hi</a>')
    items = extract_business_profile({URL: a, URL + "about": b}, URL).video_items
    assert len(items) == 1 and items[0].title == "Welcome film"


def test_no_video_means_no_items_and_the_count_is_bounded():
    assert extract_business_profile({URL: page("<p>nothing</p>")}, URL).video_items == []
    many = page("".join(f'<video src="/v/{i}.mp4"></video>' for i in range(60)))
    assert len(extract_business_profile({URL: many}, URL).video_items) == 24


def test_older_readers_still_get_the_plain_video_list():
    p = extract_business_profile({URL: page('<video src="/v/a.mp4"></video>')}, URL)
    assert p.videos == [URL + "v/a.mp4"]
    assert BusinessProfile().video_items == [] and BusinessProfile().contact_points == []   # the new fields are optional


# ── offers ───────────────────────────────────────────────────────────────────

def test_json_ld_offer_keeps_its_price_and_validity_as_published():
    node = {"@type": "Offer", "name": "Winter tune-up", "description": "Winter tune-up: 20% off all heating checks", "price": 49, "priceCurrency": "USD",
            "validFrom": "2026-11-01", "validThrough": "2026-12-31"}
    o = extract_business_profile({URL: page(head=ld(node))}, URL).offers[0]
    assert (o.title, o.valid_from, o.valid_until, o.price, o.price_currency) == ("Winter tune-up", "2026-11-01", "2026-12-31", "49", "USD")
    assert o.discount == "20% off"


def test_an_offer_without_dates_or_price_leaves_them_empty():
    o = extract_business_profile({URL: page("<h2>Free quote on every job</h2>")}, URL).offers[0]
    assert o.valid_until is None and o.valid_from is None and o.price is None and o.title is None


def test_fine_print_next_to_an_offer_line_is_kept_word_for_word():
    html = page("<p>Limited time: 15% off your first visit</p><small>New customers only. Valid through Jan 31.</small>")
    o = extract_business_profile({URL: html}, URL).offers[0]
    assert o.conditions.startswith("New customers only. Valid through Jan 31.") and o.limited is True


# ── contacts ─────────────────────────────────────────────────────────────────

def test_phone_and_email_links_fill_the_profile_and_every_extra_is_kept_with_its_source():
    html = page(
        '<a href="tel:+1-555-010-2030">Call us</a><a href="tel:+15550109999">Service line</a>'
        '<a href="mailto:Info@Acme.example?subject=Hi">email</a><a href="mailto:sales@acme.example">sales</a><a href="mailto:logo@2x.png">x</a>'
        '<a href="/contact-us">Contact</a><a href="https://other.example/contact">not ours</a>'
        '<form action="/send"><textarea name="m"></textarea><input type="email"></form>'
        '<form action="/search"><input type="search"></form><form action="/news"><input type="email"></form>')
    p = extract_business_profile({URL: html}, URL)
    assert p.phone.value == "+1-555-010-2030" and p.phone.method == "tel" and p.email.value == "info@acme.example"
    pts = {(c.kind, c.value): c for c in p.contact_points}
    assert ("phone", "+15550109999") in pts and ("email", "sales@acme.example") in pts
    assert ("contact_page", URL + "contact-us") in pts and pts[("contact_page", URL + "contact-us")].label == "Contact"
    assert ("contact_form", URL + "send") in pts
    assert not any(c.value.endswith(".png") or "other.example" in c.value or c.value.endswith("/search") or c.value.endswith("/news") for c in p.contact_points)
    assert all(c.source_url == URL for c in p.contact_points)


def test_json_ld_phone_still_wins_over_a_page_link():
    node = {"@type": "LocalBusiness", "name": "Acme", "telephone": "+1 555 000 1111", "address": "1 Main St, Austin"}
    p = extract_business_profile({URL: page('<a href="tel:+15559998888">x</a>', head=ld(node))}, URL)
    assert p.phone.value == "+1 555 000 1111" and p.phone.method == "json-ld"


def test_invalid_numbers_and_duplicates_are_not_listed():
    html = page('<a href="tel:123">short</a><a href="tel:+1 555 010 2030">a</a><a href="tel:+15550102030">b</a><a href="mailto:not-an-email">x</a>')
    p = extract_business_profile({URL: html}, URL)
    assert [c.value for c in p.contact_points if c.kind == "phone"] == ["+1 555 010 2030"] and not [c for c in p.contact_points if c.kind == "email"]


def test_restrict_profile_keeps_the_new_lists_only_with_their_section():
    html = page('<video src="/v/a.mp4"></video><a href="tel:+15550102030">c</a><h2>Free quote</h2>')
    full = extract_business_profile({URL: html}, URL)
    only_videos = restrict_profile(full, ["videos"])
    assert only_videos.video_items and not only_videos.contact_points and not only_videos.offers
    only_contact = restrict_profile(full, ["contact"])
    assert only_contact.contact_points and not only_contact.video_items
    assert restrict_profile(full, ["offers"]).offers and not restrict_profile(full, ["offers"]).contact_points
