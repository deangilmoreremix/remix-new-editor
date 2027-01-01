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
    # top-level objects, and the objects inside a "@graph" list (the other common JSON-LD layout)
    for raw in page.css('script[type="application/ld+json"]::text').getall():
        try:
            d = json.loads(raw)
        except Exception:
            continue
        for o in (d if isinstance(d, list) else [d]):
            if isinstance(o, dict):
                for g in (o['@graph'] if isinstance(o.get('@graph'), list) else [o]):
                    if isinstance(g, dict):
                        yield g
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
def has_type(o, t):
    v = o.get('@type')
    return v == t or (isinstance(v, list) and t in v)
def persons(o):
    # a Person is read from the object itself, and from the places a business names its people (founder, employee, member)
    if has_type(o, 'Person'):
        yield o
    for key in ('founder', 'founders', 'employee', 'employees', 'member', 'members'):
        v = o.get(key)
        for x in (v if isinstance(v, list) else [v]):
            if isinstance(x, dict) and has_type(x, 'Person'):
                yield x
people, seen = [], set()
def add_person(name, role, method, conf):
    if name and role and (name, role) not in seen:
        seen.add((name, role))
        people.append({'name': name, 'role': role, 'source_url': url, 'method': method, 'confidence': conf})
for o in items:
    for pr in persons(o):
        add_person(pr.get('name'), pr.get('jobTitle'), 'jsonld', 0.9)
# schema.org microdata: <div itemscope itemtype="https://schema.org/Person"><span itemprop="name">..</span><span itemprop="jobTitle">..</span>
for sc in page.css('[itemscope][itemtype*="schema.org/Person"]'):
    add_person((sc.css('[itemprop="name"]::text').get() or '').strip() or None, (sc.css('[itemprop="jobTitle"]::text').get() or '').strip() or None, 'microdata', 0.8)
profile['people'] = people
profile['offers'] = [{'text': t.strip(), 'source_url': url, 'method': 'dom', 'confidence': 0.6} for t in page.css('.offer::text').getall() if t.strip()]
profile['ctas'] = [{'text': (a.text or '').strip(), 'url': a.attrib.get('href', ''), 'intent': 'booking', 'source_url': url, 'method': 'dom', 'confidence': 0.7} for a in page.css('a.cta')]
profile['testimonials'] = [{'text': (b.css('p::text').get() or '').strip(), 'author': (b.css('cite::text').get() or '').strip() or None, 'source_url': url, 'method': 'dom', 'confidence': 0.6} for b in page.css('blockquote.review')]
print(json.dumps(profile))
