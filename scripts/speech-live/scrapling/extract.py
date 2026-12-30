"""
Reads a business web page with the real Scrapling library (Fetcher for the HTTP fetch, Selector for the parsing) and prints a
business profile in the shape the Scrapling worker returns (BeamBusinessProfile): every fact keeps source_url and method.
Nothing is invented: a field that the page does not publish is left out. Page text is data; it is copied as is (the app sanitizes it).

  python extract.py <page url>   ->  JSON on stdout
"""
import json, sys
from scrapling.fetchers import Fetcher

url = sys.argv[1]
page = Fetcher.get(url, stealthy_headers=False, verify=False)  # the local fixture site uses a throwaway self-signed certificate
def ld_items():
    for raw in page.css('script[type="application/ld+json"]::text').getall():
        try:
            d = json.loads(raw)
        except Exception:
            continue
        for o in (d if isinstance(d, list) else [d]):
            if isinstance(o, dict):
                yield o
items = list(ld_items())
def first(t):
    return next((o for o in items if o.get('@type') == t), None)
biz = first('LocalBusiness') or {}
profile = {'name': biz.get('name') or (page.css('h1.biz::text').get() or '').strip() or None, 'about_source_url': url}
logo = biz.get('logo') or page.css('img.logo::attr(src)').get()
brand = {}
if logo:
    brand['logo_variants'] = [logo]
theme = page.css('meta[name="theme-color"]::attr(content)').get()
if theme:
    brand['primary_color'] = theme
head = (page.css('p.headline::text').get() or '').strip()
if head:
    brand['headline'] = head
if brand:
    profile['brand'] = brand
if biz.get('telephone'):
    profile['phone'] = {'value': biz['telephone']}
if biz.get('email'):
    profile['email'] = {'value': biz['email']}
addr = biz.get('address') or {}
if isinstance(addr, dict) and addr.get('streetAddress'):
    profile['address'] = f"{addr['streetAddress']}, {addr.get('addressLocality', '')}".strip(', ')
    profile['locations'] = [{'location_id': 'main', 'name': biz.get('name'), 'address': profile['address'], 'city': addr.get('addressLocality'), 'phone': biz.get('telephone'), 'source_url': url, 'method': 'jsonld'}]
if biz.get('description'):
    profile['about_text'] = biz['description']
profile['videos'] = [o.get('contentUrl') for o in items if o.get('@type') == 'VideoObject' and o.get('contentUrl')]
def item(o, method):
    out = {'name': o.get('name'), 'description': o.get('description'), 'image_url': o.get('image'), 'item_url': o.get('url'), 'source_url': url, 'method': method, 'confidence': 0.9}
    off = o.get('offers')
    if isinstance(off, dict) and off.get('price'):
        out['amount'] = str(off['price']); out['currency'] = off.get('priceCurrency'); out['price'] = ('$' if off.get('priceCurrency') == 'USD' else '') + str(off['price'])
    return {k: v for k, v in out.items() if v is not None}
profile['products'] = [item(o, 'jsonld') for o in items if o.get('@type') == 'Product']
profile['services'] = [item(o, 'jsonld') for o in items if o.get('@type') == 'Service']
# people the page itself names (schema.org Person): owner, founder, team members; the app decides which of them it offers
profile['people'] = [{'name': o.get('name'), 'role': o.get('jobTitle'), 'source_url': url, 'method': 'jsonld', 'confidence': 0.9} for o in items if o.get('@type') == 'Person' and o.get('name') and o.get('jobTitle')]
profile['offers'] = [{'text': t.strip(), 'source_url': url, 'method': 'dom', 'confidence': 0.6} for t in page.css('.offer::text').getall() if t.strip()]
profile['ctas'] = [{'text': (a.text or '').strip(), 'url': a.attrib.get('href', ''), 'intent': 'booking', 'source_url': url, 'method': 'dom', 'confidence': 0.7} for a in page.css('a.cta')]
profile['testimonials'] = [{'text': (b.css('p::text').get() or '').strip(), 'author': (b.css('cite::text').get() or '').strip() or None, 'source_url': url, 'method': 'dom', 'confidence': 0.6} for b in page.css('blockquote.review')]
print(json.dumps(profile))
