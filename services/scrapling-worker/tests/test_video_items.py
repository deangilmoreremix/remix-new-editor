"""Published videos, normalized: what each is, whether it can be imported, and which product or service it is about."""
import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from business_extractor import extract_business_profile  # noqa: E402

SITE = "https://shop.example/"


def ld(*nodes):
    return '<script type="application/ld+json">%s</script>' % json.dumps(list(nodes))


def site(**pages):
    return {SITE + k.replace("_", "/") if k != "home" else SITE: v for k, v in pages.items()}


HOME = f"""<html><head><meta property="og:video" content="https://shop.example/media/brand-intro.mp4"><meta property="og:image" content="/img/intro.jpg">
<meta property="og:title" content="Meet Cedar Furniture"></head><body>
{ld({"@type": "Product", "name": "Walnut desk", "image": "/d.jpg", "offers": {"price": "420", "priceCurrency": "USD"}},
    {"@type": "Product", "name": "Oak shelf", "image": "/s.jpg", "offers": {"price": "89", "priceCurrency": "USD"}},
    {"@type": "Service", "name": "Furniture assembly", "offers": {"price": "60"}},
    {"@type": "VideoObject", "name": "Walnut desk demonstration", "description": "How the walnut desk raises and lowers.", "thumbnailUrl": "/img/desk.jpg",
     "contentUrl": "https://shop.example/media/walnut-desk.mp4", "duration": "PT1M30S", "width": 1920, "height": 1080})}
<video src="/media/oak-shelf-demo.mp4" poster="/img/shelf.jpg" title="Oak shelf demo" width="1280" height="720"></video>
<iframe src="https://www.youtube.com/embed/abc123?rel=0" title="Furniture assembly walkthrough"></iframe>
<video><source src="https://cdn.example/live/stream.m3u8"></video>
<video src="http://shop.example/media/insecure.mp4"></video>
</body></html>"""


def items():
    prof = extract_business_profile({SITE: HOME}, SITE)
    return {v.title or v.url: v for v in prof.video_items}, prof


def test_two_products_with_two_distinct_demonstrations_are_each_attributed_to_their_own_product():
    by, prof = items()
    desk = by["Walnut desk demonstration"]
    shelf = by["Oak shelf demo"]
    assert desk in prof.video_items and shelf in prof.video_items          # both reach the profile's video_items, each on its own
    assert (desk.product, desk.purpose) == ("Walnut desk", "product_demo")
    assert (shelf.product, shelf.purpose) == ("Oak shelf", "product_demo")
    assert desk.service is None and shelf.service is None


def test_json_ld_metadata_is_kept_and_nothing_is_measured_or_invented():
    desk = items()[0]["Walnut desk demonstration"]
    assert desk.kind == "direct" and desk.import_eligible and desk.method == "json-ld" and desk.confidence == 0.9
    assert desk.duration_seconds == 90 and (desk.width, desk.height) == (1920, 1080)
    assert desk.poster_url == "https://shop.example/img/desk.jpg" and desk.source_url == SITE
    shelf = items()[0]["Oak shelf demo"]
    assert shelf.duration_seconds is None and (shelf.width, shelf.height) == (1280, 720) and shelf.poster_url == "https://shop.example/img/shelf.jpg"


def test_an_embedded_video_is_a_reference_attributed_to_the_service_it_names_and_never_importable():
    by, prof = items()
    emb = by["Furniture assembly walkthrough"]
    assert emb in prof.video_items                                         # a reference is still listed in video_items, so the person can open it
    assert emb.kind == "embed" and emb.provider == "youtube" and not emb.import_eligible and "not imported" in (emb.note or "")
    assert (emb.service, emb.purpose, emb.product) == ("Furniture assembly", "service_demo", None)
    assert "?" not in emb.url


def test_streams_and_insecure_files_are_reference_only_and_open_graph_footage_is_promotional():
    by, prof = items()
    stream = next(v for v in prof.video_items if v.url.endswith(".m3u8"))
    assert stream.kind == "reference" and not stream.import_eligible and "protected" in (stream.note or "")
    insecure = next(v for v in prof.video_items if "insecure" in v.url)
    assert insecure.kind == "reference" and not insecure.import_eligible
    og = by["Meet Cedar Furniture"]
    assert og.method == "open-graph" and og.purpose == "promotional" and og.import_eligible and og.poster_url == "https://shop.example/img/intro.jpg"


def test_a_name_that_matches_two_products_stays_unattributed_and_old_videos_list_is_unchanged():
    html = f"""<html><body>{ld({"@type": "Product", "name": "Desk lamp", "image": "/a.jpg", "offers": {"price": "1"}},
        {"@type": "Product", "name": "Desk chair", "image": "/b.jpg", "offers": {"price": "2"}})}
        <video src="/media/desk-demo.mp4" title="Desk demo"></video></body></html>"""
    prof = extract_business_profile({SITE: html}, SITE)
    v = prof.video_items[0]
    assert v.product is None and v.purpose == "other"
    assert prof.videos == [v.url]
