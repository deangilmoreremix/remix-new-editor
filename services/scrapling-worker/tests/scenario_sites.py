"""Three fixture websites, read through the real crawl, whose output is saved for the modal's scenario tests.

  python3 tests/scenario_sites.py            rewrite the modal's __tests__/fixtures/{plumber,tea-shop,cedar-furniture}-worker.json

tests/test_scenario_fixtures_current.py fails when a saved file no longer matches what the crawler produces, so a scenario test never
runs against output the worker can no longer return.
"""
import asyncio
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import crawler as crawler_mod  # noqa: E402
from crawler import CrawlConfig, ScraplingCrawler  # noqa: E402

_ROOT = Path(__file__).resolve().parents[3]
# The modal lives in a different folder in each of the two repositories.
FIXTURES = next(d for d in (_ROOT / "src/shared/personalization/__tests__/fixtures", _ROOT / "src/features/personalization/shared/personalization/__tests__/fixtures") if d.parent.exists())


def ld(*nodes):
    return '<script type="application/ld+json">' + json.dumps({"@context": "https://schema.org", "@graph": list(nodes)}) + "</script>"


def img(src, alt="", w=None, h=None):
    size = f' width="{w}" height="{h}"' if w else ""
    return f'<img src="{src}" alt="{alt}"{size}>'


PLUMBER = "https://riverside.example"
PLUMBER_PAGES = {
    PLUMBER + "/": f"""<html><head><title>Riverside Plumbing | Tampa</title><meta name="description" content="Family plumbers serving Tampa since 1998.">
{ld({"@type": "Plumber", "name": "Riverside Plumbing", "telephone": "+1 813 555 0142", "email": "hello@riverside.example",
     "address": {"@type": "PostalAddress", "streetAddress": "12 River Rd", "addressLocality": "Tampa", "addressRegion": "FL"},
     "areaServed": ["Tampa", "Brandon"], "aggregateRating": {"@type": "AggregateRating", "ratingValue": "4.8", "reviewCount": "212"},
     "foundingDate": "1998"})}
<link rel="stylesheet" href="/assets/site.css"></head>
<body><header>{img("/assets/logo.png", "Riverside Plumbing logo", 600, 200)}<a href="/book">Book a visit</a> <a href="/contact">Contact us</a></header>
<h1>Plumbing you can count on</h1>
{img("/assets/hero-van.jpg", "Riverside Plumbing van outside a home", 1600, 900)}
<p>Spring special: 20% off drain cleaning with code SPRING20, new customers only. Limited time.</p>
<p>Every job comes with a 100% satisfaction guarantee.</p>
<h2>Why choose us</h2><ul><li>Fixed prices agreed before we start</li><li>Same-day repairs across the city</li></ul>
<a href="/services">Services</a> <a href="/about">About</a></body></html>""",
    PLUMBER + "/assets/site.css": ":root{--primary:#0b5394;--accent:#f6b26b} body{background:#ffffff;font-family:'Poppins',sans-serif} h1,h2{font-family:'Oswald',sans-serif;font-weight:700}",
    PLUMBER + "/services": f"""<html><head>{ld(
        {"@type": "Service", "name": "Leak repair", "description": "Find and fix leaks fast.", "image": "/assets/service-leak.jpg", "offers": {"@type": "Offer", "price": "90", "priceCurrency": "USD"}},
        {"@type": "Service", "name": "Drain cleaning", "description": "Same-day drain clearing.", "image": "/assets/service-drain.jpg"},
        {"@type": "Service", "name": "Water heater installation", "description": "Installed and tested.", "image": "/assets/service-heater.jpg"})}</head>
<body><h1>Our services</h1>{img("/assets/service-leak.jpg", "Leak repair under a sink", 1200, 800)}{img("/assets/service-drain.jpg", "Drain cleaning", 1200, 800)}
{img("/assets/service-heater.jpg", "Water heater installation", 1200, 800)}</body></html>""",
    PLUMBER + "/about": f"""<html><body><h1>About Riverside</h1><p>Family owned and operated since 1998.</p>
{img("/assets/owner-maria-lopez.jpg", "Maria Lopez, owner", 800, 1000)}{img("/assets/team-crew.jpg", "Our crew", 1600, 900)}</body></html>""",
    PLUMBER + "/contact": f"""<html><body><h1>Contact</h1><p>12 River Rd, Tampa FL</p><p>Call us on +1 813 555 0142</p>{img("/assets/storefront.jpg", "Our shop on River Rd", 1600, 900)}</body></html>""",
}

TEA = "https://tea.example"
TEA_PAGES = {
    TEA + "/": f"""<html><head><title>Riverside Tea</title>{ld({"@type": "Store", "name": "Riverside Tea", "telephone": "+1 813 555 0188"})}</head>
<body>{img("/assets/logo.png", "Riverside Tea logo", 600, 200)}<h1>Loose leaf tea, made well</h1><a href="/shop">Shop now</a></body></html>""",
    TEA + "/shop": f"""<html><head>{ld(
        {"@type": "Product", "name": "Green tea", "description": "Loose leaf, grassy and bright.", "category": "Tea", "image": ["/assets/green-1.jpg", "/assets/green-2.jpg"],
         "offers": [{"@type": "Offer", "price": "12.50", "priceCurrency": "USD", "availability": "https://schema.org/InStock", "name": "100 g"},
                    {"@type": "Offer", "price": "28.00", "priceCurrency": "USD", "availability": "https://schema.org/InStock", "name": "250 g"}],
         "additionalProperty": [{"name": "Origin", "value": "Shizuoka"}, {"name": "Caffeine", "value": "Medium"}]},
        {"@type": "Product", "name": "Black tea", "description": "Malty and warm.", "category": "Tea", "image": "/assets/black-1.jpg",
         "offers": {"@type": "Offer", "price": "14.00", "priceCurrency": "USD", "availability": "https://schema.org/OutOfStock"}},
        {"@type": "Product", "name": "Tea sampler", "description": "Six teas to try.", "category": "Gift", "image": "/assets/sampler.jpg",
         "offers": {"@type": "Offer", "price": "32.00", "priceCurrency": "USD", "availability": "https://schema.org/InStock"}})}</head>
<body><h1>Shop</h1><h2>Why you'll love it</h2><ul><li>Single-origin leaves</li><li>Packed the week it is picked</li></ul>
{img("/assets/green-1.jpg", "Green tea in a bowl", 1200, 1200)}{img("/assets/black-1.jpg", "Black tea leaves", 1200, 1200)}{img("/assets/sampler.jpg", "Tea sampler box", 1200, 1200)}
<div><b>Best seller</b> Green tea</div></body></html>""",
}


def crawl(base, pages, depth="complete_profile"):
    def fake_get(url, max_bytes=None, html_only=False):
        return (200, pages[url]) if url in pages else (404, "")
    crawler_mod.validate_url = lambda u: None
    c = ScraplingCrawler(CrawlConfig(per_domain_delay_ms=0, checkpoint_dir="/tmp/_t_scenario", depth=depth, max_pages=10, max_assets=100))
    c._http_get = fake_get  # type: ignore[method-assign]
    c._is_allowed_by_robots = lambda url: True  # type: ignore[method-assign]
    out = asyncio.new_event_loop().run_until_complete(c.crawl(base + "/"))
    return {
        "discovered_assets": [a.model_dump(mode="json") for a in out.assets],
        "depth": depth, "pages_crawled": out.pages_crawled, "raw_candidates": out.raw_candidates,
        "business_profile": out.business_profile.model_dump(mode="json") if out.business_profile else None,
    }


def scrub(d):
    """Drop what changes on every run (timestamps and the random asset ids) so a saved file can be compared with a fresh crawl."""
    if isinstance(d, dict):
        return {k: scrub(v) for k, v in d.items() if k not in ("extracted_at", "duration_ms", "id")}
    if isinstance(d, list):
        return [scrub(x) for x in d]
    return d


CEDAR = "https://cedar.example"
CEDAR_PAGES = {
    CEDAR + "/": f"""<html><head><title>Cedar Furniture</title><meta property="og:video" content="https://cedar.example/media/brand-intro.mp4"><meta property="og:image" content="/assets/intro.jpg">
{ld({"@type": "FurnitureStore", "name": "Cedar Furniture", "telephone": "+1 512 555 0177", "address": {"@type": "PostalAddress", "streetAddress": "4 Cedar St", "addressLocality": "Austin", "addressRegion": "TX"},
     "aggregateRating": {"@type": "AggregateRating", "ratingValue": "4.9", "reviewCount": "88"}, "foundingDate": "2004"})}
<link rel="stylesheet" href="/assets/site.css"></head>
<body>{img("/assets/logo.png", "Cedar Furniture logo", 600, 200)}<h1>Made to last</h1>
<p>Free delivery on orders over $500. Limited time.</p><a href="/shop">Shop now</a> <a href="/assembly">Assembly</a> <a href="/faq">FAQ</a></body></html>""",
    CEDAR + "/assets/site.css": ":root{--primary:#5b3a1e;--accent:#d9a441} body{background:#ffffff;font-family:'Poppins',sans-serif} h1,h2{font-family:'Oswald',sans-serif;font-weight:700}",
    CEDAR + "/shop": f"""<html><head>{ld(
        {"@type": "Product", "name": "Walnut desk", "description": "A sit-stand desk in solid walnut.", "image": "/assets/desk.jpg", "url": "https://cedar.example/shop/walnut-desk",
         "offers": {"@type": "Offer", "price": "420.00", "priceCurrency": "USD", "availability": "https://schema.org/InStock", "url": "https://cedar.example/buy/walnut-desk"},
         "additionalProperty": [{"name": "Height range", "value": "70-120 cm"}]},
        {"@type": "Product", "name": "Oak shelf", "description": "A wall shelf in oak.", "image": "/assets/shelf.jpg",
         "offers": {"@type": "Offer", "price": "89.00", "priceCurrency": "USD", "availability": "https://schema.org/InStock", "url": "https://cedar.example/buy/oak-shelf"}},
        {"@type": "VideoObject", "name": "Walnut desk demonstration", "description": "How the walnut desk raises and lowers.", "thumbnailUrl": "/assets/desk-thumb.jpg",
         "contentUrl": "https://cedar.example/media/walnut-desk.mp4", "duration": "PT1M30S", "width": 1920, "height": 1080})}</head>
<body><h1>Shop</h1>{img("/assets/desk.jpg", "Walnut desk", 1200, 1200)}{img("/assets/shelf.jpg", "Oak shelf", 1200, 1200)}
<video src="/media/oak-shelf-demo.mp4" poster="/assets/shelf-thumb.jpg" title="Oak shelf demo" width="1280" height="720"></video></body></html>""",
    CEDAR + "/assembly": f"""<html><head>{ld(
        {"@type": "Service", "name": "Furniture assembly", "description": "We assemble it for you.", "image": "/assets/assembly.jpg", "offers": {"@type": "Offer", "price": "60", "priceCurrency": "USD", "url": "https://cedar.example/book/assembly"}})}</head>
<body><h1>Assembly</h1>{img("/assets/assembly.jpg", "Furniture assembly", 1200, 800)}
<iframe src="https://www.youtube.com/embed/abc123?rel=0" title="Furniture assembly walkthrough"></iframe></body></html>""",
    CEDAR + "/faq": f"""<html><head>{ld({"@type": "FAQPage", "mainEntity": [
        {"@type": "Question", "name": "How long is delivery?", "acceptedAnswer": {"@type": "Answer", "text": "Delivery takes five to seven days."}}]},
        {"@type": "Event", "name": "Open house", "startDate": "2099-05-01", "location": {"@type": "Place", "name": "Cedar showroom"}})}</head><body><h1>FAQ</h1></body></html>""",
}

SITES = {"plumber-worker.json": (PLUMBER, PLUMBER_PAGES), "tea-shop-worker.json": (TEA, TEA_PAGES), "cedar-furniture-worker.json": (CEDAR, CEDAR_PAGES)}

if __name__ == "__main__":
    FIXTURES.mkdir(parents=True, exist_ok=True)
    for name, (base, pages) in SITES.items():
        data = scrub(crawl(base, pages))
        for i, a in enumerate(data["discovered_assets"]):
            a["id"] = f"disc_{i:02d}"  # the worker's ids are random; a stable one keeps the saved file reproducible
        (FIXTURES / name).write_text(json.dumps(data, indent=1, sort_keys=True) + "\n")
        print(name, len(data["discovered_assets"]), "assets", data["pages_crawled"], "pages")
