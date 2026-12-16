"""
Pure, credit-free business-fact extraction from already-fetched pages.

Every fact keeps its source page URL, extraction method and a heuristic
confidence (not a probability). Nothing is invented: a missing value stays
empty. Parsing uses Scrapling's Selector.
"""
from __future__ import annotations

import hashlib
import json
import logging
import re
from datetime import datetime, timezone
from typing import Any, Iterable, Optional
from urllib.parse import urljoin, urlparse

from scrapling.parser import Selector

from embedded_data import embedded_nodes
from main_text import main_paragraphs
from video_items import collect_video_items

from schemas import (
    BrandProfile, BusinessContact, BusinessHours, BusinessProfile, CallToAction,
    FaqItem, HistoryFact, Offer, PersonFact, PublishedEvent, ProductCatalogItem, RatingSummary, SellingPoint, ServiceCatalogItem, Testimonial,
)

_DAYS = ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")
_OFFER_RE = re.compile(
    r"(\b\d{1,2}\s?% off\b|\$\s?\d+(?:\.\d\d)? off\b|\bfree (?:estimate|quote|consultation|shipping|delivery)\b"
    r"|\bspecial offer\b|\blimited[- ]time\b|\bbuy one,? get one\b"
    r"|\b\d{1,2}\s?% discount\b|\bsave (?:up to )?(?:\$\s?\d+|\d{1,2}\s?%)|\b(?:promo|coupon) code\b|\bwhile supplies last\b)", re.I)
_CTA_INTENTS = (
    ("booking", re.compile(r"\b(book|reserve|reservation|schedule|appointment)\b", re.I)),
    ("purchase", re.compile(r"\b(shop now|buy|order|add to cart|checkout)\b", re.I)),
    ("quote", re.compile(r"\b(get a? ?(free )?(quote|estimate)|request a? ?(quote|estimate))\b", re.I)),
    ("contact", re.compile(r"\b(contact|call us|call now|get in touch|email us)\b", re.I)),
)
_MAX_ITEMS = 50
_PRICE_RE = r"[$€£]\s?\d[\d,]*(?:\.\d{1,2})?"
_SELLING = (
    ("guarantee", re.compile(r"\b(\d{2,3}\s?% (?:satisfaction )?guarantee|satisfaction guarantee|money[- ]back|warranty)\b", re.I)),
    ("credential", re.compile(r"\b(licensed|insured|bonded|certified|accredited)\b", re.I)),
    ("experience", re.compile(r"\b(since (?:19|20)\d\d|\d{1,2}\+? years(?: of)? (?:experience|in business))\b", re.I)),
    ("ownership", re.compile(r"\b(family[- ](?:owned|run)|locally owned|veteran[- ]owned|woman[- ]owned)\b", re.I)),
    ("award", re.compile(r"\b(award[- ]winning|best of [a-z]+|voted (?:best|#1))\b", re.I)),
)

_log = logging.getLogger("scrapling_worker.extract")


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _as_list(v: Any) -> list:
    if v is None:
        return []
    return v if isinstance(v, list) else [v]


def _types(node: dict) -> set[str]:
    return {str(t).lower() for t in _as_list(node.get("@type"))}


def _flatten(node: Any) -> Iterable[dict]:
    if isinstance(node, list):
        for n in node:
            yield from _flatten(n)
    elif isinstance(node, dict):
        yield node
        for key in ("@graph", "itemListElement", "hasOfferCatalog", "makesOffer", "itemOffered", "subOrganization", "department", "review", "hasMenu", "hasMenuSection", "hasMenuItem"):
            if key in node:
                for child in _flatten(node[key]):
                    # A review nested inside a product or service remembers which one it is about.
                    if key == "review" and isinstance(child, dict) and "reviewBody" in child and "_about" not in child and isinstance(node.get("name"), str):
                        child = {**child, "_about": node["name"]}
                    yield child
        item = node.get("item")
        if isinstance(item, (dict, list)):
            yield from _flatten(item)


def json_ld_nodes(page: Selector) -> list[dict]:
    out: list[dict] = []
    for el in page.css('script[type="application/ld+json"]'):
        raw = (el.text or "").strip()
        if not raw:
            continue
        try:
            out.extend(_flatten(json.loads(raw)))
        except (ValueError, TypeError):
            continue
    # Records a page ships as app data (no JSON-LD for them): added only when JSON-LD has not already described the same item.
    have = {(t, str(n.get("name") or "").lower()) for n in out for t in _types(n)}
    for node in embedded_nodes(page):
        if (node["@type"].lower(), str(node["name"]).lower()) not in have:
            out.append(node)
    return out


def _num(v: Any) -> float | None:
    try:
        f = float(str(v).strip().replace(",", "."))
    except (TypeError, ValueError):
        return None
    return f if f == f and abs(f) != float("inf") else None


def _s(v: Any) -> str | None:
    if isinstance(v, str):
        v = v.strip()
        return v or None
    return None


def _image(v: Any, base: str) -> str | None:
    for item in _as_list(v):
        url = item.get("url") if isinstance(item, dict) else item
        url = _s(url)
        if url and not url.startswith("data:"):
            absolute = urljoin(base, url)
            if urlparse(absolute).scheme in ("http", "https"):
                return absolute
    return None


def _address(addr: Any) -> tuple[str | None, str | None]:
    if isinstance(addr, str):
        return _s(addr), None
    if isinstance(addr, dict):
        parts = [_s(addr.get(k)) for k in ("streetAddress", "addressLocality", "addressRegion", "postalCode")]
        city = _s(addr.get("addressLocality"))
        text = ", ".join(p for p in parts if p)
        return (text or None), city
    return None, None


def _price(offers: Any) -> str | None:
    for o in _as_list(offers):
        if isinstance(o, dict):
            price = o.get("price") if o.get("price") is not None else o.get("lowPrice")
            if price is not None and str(price).strip():
                cur = _s(o.get("priceCurrency")) or ""
                return f"{cur} {price}".strip()
    return None


_AVAILABILITY = {
    "instock": "in_stock", "onlineonly": "in_stock", "instoreonly": "in_stock", "outofstock": "out_of_stock", "soldout": "out_of_stock",
    "discontinued": "out_of_stock", "preorder": "preorder", "presale": "preorder", "backorder": "preorder", "limitedavailability": "limited",
}


def _first_offer(offers: Any) -> dict:
    for o in _as_list(offers):
        if isinstance(o, dict):
            return o
    return {}


_MENU_KINDS = {"menuitem"}
_VEHICLE_KINDS = {"car", "vehicle", "motorcycle", "bussuvehicle", "motorizedbicycle"}
_LISTING_KINDS = {"realestatelisting", "house", "apartment", "singlefamilyresidence", "residence", "accommodation"}


def _vertical(kinds: set[str]) -> Optional[str]:
    """Which published catalog shape a JSON-LD node is, when it is not a plain Product."""
    if kinds & _MENU_KINDS:
        return "menu"
    if kinds & _VEHICLE_KINDS:
        return "vehicle"
    if kinds & _LISTING_KINDS:
        return "listing"
    return None


def _brand_name(v: Any) -> Optional[str]:
    return _s(v.get("name")) if isinstance(v, dict) else _s(v)


def _vertical_name(node: dict, vertical: str) -> Optional[str]:
    """The node's own name; a vehicle without one is named from the make, model and year the page states."""
    name = _s(node.get("name"))
    if name or vertical != "vehicle":
        return name
    parts = [_s(node.get("vehicleModelDate") or node.get("modelDate")), _brand_name(node.get("brand") or node.get("manufacturer")), _s(node.get("model"))]
    parts = [p for p in parts if p]
    return " ".join(parts) if len(parts) >= 2 else None


def catalog_detail(node: dict, page_url: str) -> dict:
    """The publishable detail of a Product or Service JSON-LD node. A field is present only when the page states it."""
    offer = _first_offer(node.get("offers"))
    price = offer.get("price") if offer.get("price") is not None else offer.get("lowPrice")
    amount = str(price).strip() if price is not None and str(price).strip() else None
    cur = _s(offer.get("priceCurrency"))
    offers_all = [o for o in _as_list(node.get("offers")) if isinstance(o, dict)]
    avail_raw = str(offer.get("availability") or "").rsplit("/", 1)[-1].lower()
    if len(offers_all) > 1:
        # Several offers on one item are its options (sizes, lengths, colours). It is in stock when any option is.
        states = [str(o.get("availability") or "").rsplit("/", 1)[-1].lower() for o in offers_all]
        avail_raw = "instock" if "instock" in states else avail_raw
    cat = node.get("category")
    cat = _s(cat if not isinstance(cat, list) else (cat[0] if cat else None))
    variants: list[str] = []
    for v in _as_list(node.get("hasVariant")) + _as_list(node.get("isVariantOf")):
        name = _s(v.get("name")) if isinstance(v, dict) else _s(v)
        if name and name not in variants:
            variants.append(name)
    if len(offers_all) > 1:
        for o in offers_all:
            label = _s(o.get("name")) or _s(o.get("sku"))
            if not label:
                continue
            bits = [label]
            if o.get("price") is not None and str(o.get("price")).strip():
                bits.append(f"{(_s(o.get('priceCurrency')) or '').upper()} {str(o.get('price')).strip()}".strip())
            st = _AVAILABILITY.get(str(o.get("availability") or "").rsplit("/", 1)[-1].lower())
            if st:
                bits.append(st.replace("_", " "))
            text = " · ".join(bits)
            if text not in variants:
                variants.append(text)
    item_url = _s(node.get("url"))
    imgs: list[str] = []
    for i in _as_list(node.get("image")):
        u = _image(i, page_url)
        if u and u not in imgs:
            imgs.append(u)
    area = node.get("areaServed")
    area = _s(area.get("name") if isinstance(area, dict) else (area[0] if isinstance(area, list) and area and isinstance(area[0], str) else area))
    # Features and benefits the page itself lists as structured data: named properties (Product / Service additionalProperty)
    # and a service's stated output. Nothing is read from prose and nothing is written.
    highlights: list[str] = []
    props: list[str] = []
    outputs: list[str] = []
    for prop in _as_list(node.get("additionalProperty")):
        if not isinstance(prop, dict):
            continue
        pname, pval = _s(prop.get("name")), _s(prop.get("value")) if not isinstance(prop.get("value"), (dict, list)) else None
        text = f"{pname}: {pval}" if pname and pval else (pname or pval)
        if text and 2 <= len(text) <= 80 and text not in highlights:
            highlights.append(text)
            props.append(text)
    for out in _as_list(node.get("serviceOutput")):
        oname = _s(out.get("name")) if isinstance(out, dict) else _s(out)
        if oname and 2 <= len(oname) <= 80 and oname not in highlights:
            highlights.append(oname)
            outputs.append(oname)
    # Where the page lets someone buy or book: the offer's own address, or a reserve/order action's target. Never guessed.
    action = node.get("potentialAction")
    targets = [_s(a.get("target") if not isinstance(a.get("target"), dict) else a["target"].get("urlTemplate")) for a in _as_list(action) if isinstance(a, dict)]
    offer_url = (_s(offer.get("url")) if len(offers_all) <= 1 else None) or next((t for t in targets if t), None)
    return {
        "highlights": highlights[:6], "props": props[:6], "outputs": outputs[:6],
        "action_url": urljoin(page_url, offer_url) if offer_url else None,
        "amount": amount, "currency": cur.upper() if cur else None, "availability": _AVAILABILITY.get(avail_raw),
        "category": cat, "variants": variants[:12], "item_url": urljoin(page_url, item_url) if item_url else None,
        "image_urls": imgs[1:6], "area_served": area,
    }


def _hours(node: dict, url: str) -> list[BusinessHours]:
    out: list[BusinessHours] = []
    for spec in _as_list(node.get("openingHoursSpecification")):
        if not isinstance(spec, dict):
            continue
        for d in _as_list(spec.get("dayOfWeek")):
            day = str(d).rsplit("/", 1)[-1].lower()
            if day in _DAYS:
                out.append(BusinessHours(day=day, open=_s(spec.get("opens")), close=_s(spec.get("closes")),
                                         source_url=url, confidence=0.9))
    return out


_BOOKING_HOSTS = ("calendly.com", "opentable.com", "resy.com", "booksy.com", "acuityscheduling.com", "setmore.com", "vagaro.com",
                  "fresha.com", "mindbodyonline.com", "simplybook.me", "tock.com", "squareup.com/appointments", "square.site", "bookeo.com",
                  "tripadvisor.com/booking", "thefork.com", "zocdoc.com", "schedulicity.com")
_CTA_CLASS = re.compile(r"(?:^|[\s_-])(cta|btn-primary|button-primary|hero-btn|hero-button)(?:$|[\s_-])", re.I)


# ── Hours, testimonial authors, video embeds, address blocks ────────────────

_DAY_ABBR = {"mo": 0, "tu": 1, "we": 2, "th": 3, "fr": 4, "sa": 5, "su": 6,
             "mon": 0, "tue": 1, "tues": 1, "wed": 2, "thu": 3, "thur": 3, "thurs": 3, "fri": 4, "sat": 5, "sun": 6}
_DAY_WORD = "|".join(sorted((*_DAYS, *[k for k in _DAY_ABBR if len(k) > 2]), key=len, reverse=True))
_TIME = r"\d{1,2}(?::\d{2})?\s*(?:am|pm|a\.m\.|p\.m\.)?"
_HOURS_LINE_RE = re.compile(
    rf"\b({_DAY_WORD})\b\.?\s*(?:(?:-|–|—|to|through|thru)\s*\b({_DAY_WORD})\b\.?)?\s*[:,]?\s*({_TIME})\s*(?:-|–|—|to)\s*({_TIME})",
    re.I,
)
_VIDEO_EMBED_RE = re.compile(r"^https?://(?:www\.)?(?:youtube\.com/embed/|youtube-nocookie\.com/embed/|player\.vimeo\.com/video/)[\w-]+", re.I)


def _day_index(word: str) -> int | None:
    w = word.lower().rstrip(".")
    if w in _DAYS:
        return _DAYS.index(w)
    return _DAY_ABBR.get(w)


def _clock(t: str) -> str | None:
    """'9am' / '9:30 PM' / '17:00' -> 'HH:MM' (24 hour). None when it is not a time."""
    m = re.fullmatch(r"(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?", t.strip().lower())
    if not m:
        return None
    h, minute, suffix = int(m.group(1)), int(m.group(2) or 0), (m.group(3) or "").replace(".", "")
    if suffix == "pm" and h < 12:
        h += 12
    if suffix == "am" and h == 12:
        h = 0
    if h > 24 or minute > 59:
        return None
    return f"{h:02d}:{minute:02d}"


def hours_from_text(text: str, url: str, confidence: float) -> list[BusinessHours]:
    """Opening hours written as text ('Mon-Fri 9am-5pm', 'Saturday: 10:00 - 14:00', 'Mo-Fr 09:00-17:00').
    A day is only reported when both times are clear; the first mention of a day wins."""
    out: dict[int, BusinessHours] = {}
    for m in _HOURS_LINE_RE.finditer(text or ""):
        first = _day_index(m.group(1))
        last = _day_index(m.group(2)) if m.group(2) else first
        opens, closes = _clock(m.group(3)), _clock(m.group(4))
        if first is None or last is None or not opens or not closes:
            continue
        span = range(first, last + 1) if first <= last else [*range(first, 7), *range(0, last + 1)]
        for d in span:
            out.setdefault(d, BusinessHours(day=_DAYS[d], open=opens, close=closes, source_url=url, confidence=confidence))
    return [out[d] for d in sorted(out)]


_HOURS_SEL = "[class*='hours' i], [id*='hours' i], [class*='opening' i], [id*='opening' i]"


def _hours_html(page: Selector, url: str, store: Any = None) -> list[BusinessHours]:
    """Hours blocks: elements whose class or id says 'hours' / 'opening'. Lower confidence than structured data.

    With an adaptive store, a block that read as real opening hours is remembered, and when a redesign leaves the
    selector matching nothing the remembered block is looked for again on the new page (Scrapling relocation).
    Only a block that parses as hours is ever remembered or accepted, so a wrong relocation yields nothing."""
    try:
        els = page.css(_HOURS_SEL, identifier="hours-block", adaptive=True, percentage=60) if store is not None else page.css(_HOURS_SEL)
    except Exception:
        els = page.css(_HOURS_SEL)
    for el in els:
        found = hours_from_text(el.get_all_text(separator=" ", strip=True)[:1500], url, 0.55)
        if found:
            if store is not None:
                try:
                    page.save(el._root, "hours-block")
                except Exception as exc:
                    _log.warning("adaptive save failed for hours-block: %s", type(exc).__name__)
            return found
    for el in page.css("footer"):
        found = hours_from_text(el.get_all_text(separator=" ", strip=True)[:1500], url, 0.55)
        if found:
            return found
    return []


_OPEN_SPEC_RE = re.compile(
    r"^\s*(mo|tu|we|th|fr|sa|su)(?:\s*-\s*(mo|tu|we|th|fr|sa|su))?\s+(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})\s*$", re.I)


def _hours_open_spec(node: dict, url: str) -> list[BusinessHours]:
    """schema.org `openingHours` strings such as 'Mo-Fr 09:00-17:00' (two-letter day codes, 24 hour times)."""
    out: dict[int, BusinessHours] = {}
    for line in _as_list(node.get("openingHours")):
        m = _OPEN_SPEC_RE.match(line) if isinstance(line, str) else None
        if not m:
            continue
        first, last = _DAY_ABBR[m.group(1).lower()], _DAY_ABBR[(m.group(2) or m.group(1)).lower()]
        opens, closes = _clock(m.group(3)), _clock(m.group(4))
        if not opens or not closes:
            continue
        span = range(first, last + 1) if first <= last else [*range(first, 7), *range(0, last + 1)]
        for d in span:
            out.setdefault(d, BusinessHours(day=_DAYS[d], open=opens, close=closes, source_url=url, confidence=0.85))
    return [out[d] for d in sorted(out)]


def _testimonial_author(el: Any) -> str | None:
    """Who said it: a <cite>, a <footer> or <figcaption> inside the quote, or the figure's caption around it."""
    for sel in ("cite", "footer", "figcaption", "[class*='author' i]", "[class*='name' i]"):
        found = el.css(sel)
        if len(found):
            name = found[0].get_all_text(strip=True)
            name = re.sub(r"^[\s\-–—~]+", "", name)[:80]
            if 2 <= len(name) <= 80:
                return name
    parent = el.parent
    if parent is not None:
        cap = parent.css("figcaption")
        if len(cap):
            name = re.sub(r"^[\s\-–—~]+", "", cap[0].get_all_text(strip=True))[:80]
            if 2 <= len(name) <= 80:
                return name
    return None


def _cta_intent(text: str, href: str) -> str | None:
    hay = f"{text} {urlparse(href).path}"
    for intent, rx in _CTA_INTENTS:
        if rx.search(hay):
            return intent
    return None


def _cta_classify(text: str, href: str, css_class: str) -> tuple[str, str] | None:
    """(intent, method) for a link, or None when it is not a call to action. Wording wins; then a known booking platform; then an explicit CTA class."""
    intent = _cta_intent(text, href)
    if intent:
        return intent, "anchor-text"
    host = (urlparse(href).hostname or "").lower().removeprefix("www.")
    if any(host == h or host.endswith("." + h) or (h in f"{host}{urlparse(href).path}") for h in _BOOKING_HOSTS):
        return "booking", "booking-platform"
    if css_class and _CTA_CLASS.search(css_class):
        return "other", "cta-class"
    return None


_RESERVE_RE = re.compile(r"\b(reserve|reservation|table|opentable|resy)\b", re.I)
_APPOINT_RE = re.compile(r"\b(appointment|schedule|calendly|acuity|setmore|consultation)\b", re.I)


def _cta_detail(intent: str, text: str, href: str) -> str:
    """Which kind of link a call to action is, from its own words and address: a reservation, an appointment or a booking; shopping for a
    purchase link. The intent stays as it was, so nothing that already reads it changes."""
    hay = f"{text} {urlparse(href).netloc} {urlparse(href).path}"
    if intent == "booking":
        if _RESERVE_RE.search(hay):
            return "reservation"
        if _APPOINT_RE.search(hay):
            return "appointment"
        return "booking"
    if intent == "purchase":
        return "shopping"
    return intent


_DISCOUNT_RES = (
    re.compile(r"\b\d{1,2}\s?%\s?(?:off|discount)\b", re.I), re.compile(r"\$\s?\d+(?:\.\d\d)?\s?off\b", re.I),
    re.compile(r"\bsave (?:up to )?(?:\$\s?\d+(?:\.\d\d)?|\d{1,2}\s?%)", re.I),
    re.compile(r"\bfree (?:estimate|quote|consultation|shipping|delivery)\b", re.I), re.compile(r"\bbuy one,? get one(?: free)?\b", re.I),
)
_CODE_RE = re.compile(r"\b(?:use |with |enter )?(?:promo |coupon |discount )?code[:\s]+\"?([A-Z0-9][A-Z0-9_-]{2,15})\b")
_CONDITION_RES = (
    re.compile(r"\bon (?:orders?|purchases?) (?:of |over )\$?\d[\d,.]*\+?", re.I), re.compile(r"\bminimum (?:purchase|order|spend) of \$?\d[\d,.]*", re.I),
    re.compile(r"\b(?:new|first[- ]time) (?:customers?|clients?|patients?|members?)(?: only)?\b", re.I), re.compile(r"\bwhile supplies last\b", re.I),
    re.compile(r"\bvalid (?:through|until|thru|on)\s+[A-Za-z0-9 ,/.-]{3,24}", re.I), re.compile(r"\bnot valid with [a-z ]{3,40}", re.I),
)
_LIMITED_RE = re.compile(r"\b(limited[- ]time|while supplies last|today only|this (?:week|weekend) only|last chance|ends (?:soon|today|tonight|this \w+|\w+ \d{1,2}))\b", re.I)


def _offer_detail(text: str) -> dict:
    """What an offer's own words state, word for word: the discount, a promo code, the conditions and whether it says it is limited.
    Nothing is calculated, and a part the text does not state stays empty."""
    out: dict = {}
    for rx in _DISCOUNT_RES:
        m = rx.search(text)
        if m:
            out["discount"] = m.group(0).strip()
            break
    m = _CODE_RE.search(text)
    if m:
        out["promo_code"] = m.group(1)
    conds = []
    for rx in _CONDITION_RES:
        m = rx.search(text)
        if m and m.group(0).strip() not in conds:
            conds.append(m.group(0).strip())
    if conds:
        out["conditions"] = "; ".join(conds)[:160]
    out["limited"] = True if _LIMITED_RE.search(text) else None
    return out


_NON_BUSINESS = {"product", "service", "review", "offer", "videoobject", "person", "website", "webpage",
                 "breadcrumblist", "imageobject", "postaladdress", "listitem", "itemlist", "aggregaterating"}


# schema.org types that are kinds of local business without "business", "store" or "restaurant" in their name.
_LOCAL_BUSINESS_TYPES = {
    "plumber", "electrician", "roofingcontractor", "housepainter", "generalcontractor", "locksmith", "movingcompany", "dentist", "physician",
    "medicalclinic", "medicalbusiness", "veterinarycare", "hairsalon", "beautysalon", "nailsalon", "daycare", "gym", "healthclub", "gymnasium",
    "autorepair", "autodealer", "autobodyshop", "autowash", "carwash", "gasstation", "realestateagent", "attorney", "legalservice", "notary",
    "accountingservice", "financialservice", "insuranceagency", "travelagency", "bakery", "barorpub", "cafeorcoffeeshop", "icecreamshop",
    "winery", "brewery", "distillery", "hotel", "motel", "bedandbreakfast", "hostel", "resort", "dryCleaningorLaundry".lower(), "emergencyservice",
    "tattooparlor", "selfstorage", "professionalservice", "spa", "dayspa", "photographer", "florist", "pharmacy", "optician", "chiropractor",
    "physiotherapy", "funeralhome", "cemetery", "airline", "employmentagency", "internetcafe", "library", "stadiumorarena", "skiresort", "golfcourse",
}


def _is_business(node: dict, kinds: set[str]) -> bool:
    """Any schema.org business/organization-like node: by type, or by having contact/location fields."""
    if kinds & _NON_BUSINESS:
        return False
    if kinds & {"organization", "localbusiness"} or kinds & _LOCAL_BUSINESS_TYPES or any(k.endswith(("business", "store", "restaurant")) for k in kinds):
        return True
    return bool(node.get("name")) and any(node.get(f) for f in ("address", "telephone", "openingHoursSpecification"))



def _card_rows(cards: Iterable, url: str) -> list[dict]:
    out: list[dict] = []
    for c in cards:
        text = c.get_all_text(strip=True)
        price = re.search(_PRICE_RE, text)
        head = c.css("h2, h3, h4, h5")
        name = head[0].get_all_text(strip=True) if len(head) else ""
        img = c.css("img")[0].attrib if len(c.css("img")) else {}
        if not name:
            name = (img.get("alt") or "").strip()
        raw = img.get("src") or img.get("data-src") or img.get("data-lazy-src") or ""
        if not name or not price or not raw or raw.startswith("data:"):
            continue
        link = c.css("a::attr(href)").get()
        out.append({"name": name[:120], "price": price.group(0).replace(" ", ""),
                    "image": urljoin(url, raw), "link": urljoin(url, link) if link else None,
                    # Only when the card itself says so.
                    "featured": True if re.search(r"\b(featured|best[\s-]?seller|most popular)\b", text, re.I) else None})
    return out


def _cards_from_page(page: Selector, url: str) -> list[dict]:
    """Repeated product-card grids on pages without Product JSON-LD.

    Anchors on price text, climbs to the smallest ancestor holding an image, then
    uses Scrapling's find_similar to collect the sibling cards. Needs >= 2 cards,
    so a single price in a paragraph is never mistaken for a catalog.
    """
    try:
        priced = page.find_by_regex(_PRICE_RE, first_match=False)
    except Exception:
        priced = []
    for el in list(priced)[:6]:
        card = el
        for _ in range(5):
            card = card.parent
            if card is None or len(card.css("img")):
                break
        if card is None or not len(card.css("img")):
            continue
        try:
            cards = [card, *list(card.find_similar())]
        except Exception:
            continue
        out = _card_rows(cards, url)
        if len(out) >= 2:
            return out
    return []


_GENERIC_TYPES = {"localbusiness", "organization", "corporation", "thing", "place", "store", "professionalservice", "homeandconstructionbusiness", "organization", "website", "webpage"}


def _business_category(node: dict, kinds: set[str]) -> str | None:
    """The kind of business the page's structured data states: an explicit category, else its most specific type ("Plumber" from a Plumber node)."""
    for key in ("category", "additionalType"):
        value = _s(node.get(key))
        if value and not value.startswith("http"):
            return value[:60]
    raw = node.get("@type")
    for t in (raw if isinstance(raw, list) else [raw]):
        t = _s(t)
        if t and t.lower().replace(" ", "") not in _GENERIC_TYPES:
            return re.sub(r"(?<=[a-z])(?=[A-Z])", " ", t.split("/")[-1].split(":")[-1]).strip()[:60] or None
    return None


def _specialties(node: dict, url: str, into: list, seen: set) -> None:
    """What the business says it knows about and where it works, word for word, as selling points of kind specialty and service_area."""
    for key, kind in (("knowsAbout", "specialty"), ("areaServed", "service_area")):
        values = [v if isinstance(v, str) else (v.get("name") if isinstance(v, dict) else None) for v in _as_list(node.get(key))]
        names = [_s(v) for v in values if _s(v)]
        if not names or len(into) >= 24:
            continue
        text = ("Serves " + ", ".join(names[:6])) if kind == "service_area" else ", ".join(names[:8])
        if text.lower() not in seen:
            seen.add(text.lower())
            into.append(SellingPoint(text=text[:180], kind=kind, source_url=url, method="json-ld", confidence=0.8))


_FEATURED_RE = re.compile(r"\b(featured|best[\s-]?seller|most popular|customer favou?rite|our favou?rite)\b", re.I)


def _mark_featured(page: Selector, items: list) -> None:
    """A product or service is featured only when the page puts the word next to it: a small block that names the item and says
    "featured", "best seller" or "most popular". Nothing is ranked or inferred."""
    pending = {it.name.lower(): it for it in items if getattr(it, "featured", None) is None and len(it.name) >= 3}
    if not pending:
        return
    for el in page.css("li, article, section, div, a, p"):
        text = el.get_all_text(strip=True)
        if not (8 <= len(text) <= 160) or not _FEATURED_RE.search(text):
            continue
        low = text.lower()
        hits = [n for n in pending if n in low]
        if len(hits) == 1:                       # a block naming two items says nothing about either
            pending.pop(hits[0]).featured = True


def _selling_points(page: Selector, url: str, seen: set[str], into: list[SellingPoint]) -> None:
    for el in page.css("h1, h2, h3, p, li"):
        for sentence in re.split(r"(?<=[.!?])\s+", el.get_all_text(strip=True)):
            sentence = sentence.strip()
            if not (12 <= len(sentence) <= 180) or sentence in seen:
                continue
            for kind, rx in _SELLING:
                if rx.search(sentence) and len(into) < 20:
                    seen.add(sentence)
                    into.append(SellingPoint(text=sentence, kind=kind, source_url=url, method="page-text", confidence=0.5))
                    break


_REASON_HEADING_RE = re.compile(r"\b(why (?:choose|pick|hire|work with|trust|us)|what sets us apart|what makes us different|our difference|the \w+ difference)\b", re.I)


def _reasons(page: Selector, url: str, seen: set[str], into: list[SellingPoint]) -> None:
    """The list under a heading such as "Why choose us" or "What sets us apart": the reasons the business itself gives, word for word,
    as selling points of kind reason. Only the list directly after the heading is read."""
    for h in page.css("h2, h3, h4"):
        text = h.get_all_text(strip=True)
        if not text or len(text) > 60 or not _REASON_HEADING_RE.search(text):
            continue
        for li in h.xpath("following-sibling::*[1][self::ul or self::ol]/li"):
            t = re.sub(r"\s+", " ", li.get_all_text(strip=True))
            if 8 <= len(t) <= 160 and t not in seen and len(into) < 20:
                seen.add(t)
                into.append(SellingPoint(text=t, kind="reason", source_url=url, method="page-text", confidence=0.6))


_BENEFIT_HEADING_RE = re.compile(r"\b(benefits?|advantages?|why (?:you(?:'|’)?ll )?(?:love|choose)|what you(?:'|’)?ll get|what you get|what(?:'|’)?s included)\b", re.I)


def _page_benefits(page: Selector) -> list[str]:
    """The bullet list under a heading such as "Benefits" or "Why you'll love it": what the page itself says, word for word.
    Only the list directly after the heading is read, the first such block only, and nothing is written or rephrased."""
    out: list[str] = []
    for h in page.css("h2, h3, h4"):
        text = h.get_all_text(strip=True)
        if not text or len(text) > 40 or not _BENEFIT_HEADING_RE.search(text):
            continue
        for li in h.xpath("following-sibling::*[1][self::ul or self::ol]/li"):
            t = re.sub(r"\s+", " ", li.get_all_text(strip=True))
            if 3 <= len(t) <= 100 and t not in out:
                out.append(t)
        if out:
            break
    return out[:6]


_SEASONS = (
    ("black friday", r"black friday"), ("cyber monday", r"cyber monday"), ("christmas", r"christmas|xmas"), ("thanksgiving", r"thanksgiving"),
    ("new year", r"new year"), ("valentine's day", r"valentine"), ("easter", r"easter"), ("mother's day", r"mother.?s day"),
    ("father's day", r"father.?s day"), ("memorial day", r"memorial day"), ("labor day", r"labor day"),
    ("independence day", r"4th of july|july 4(?:th)?|fourth of july|independence day"), ("halloween", r"halloween"),
    ("back to school", r"back.to.school"), ("holiday", r"holidays?(?: season)?"), ("summer", r"summer"), ("spring", r"spring"),
    ("winter", r"winter"), ("fall", r"fall (?:sale|special|savings|offer|promotion)s?|autumn"),
)


def _season_of(text: str) -> str | None:
    """The season or holiday an offer's own words name. Nothing is inferred from dates or from the time of year."""
    t = (text or "").lower()
    for label, rx in _SEASONS:
        if re.search(rf"\b(?:{rx})\b", t):
            return label
    return None


_HISTORY_RE = re.compile(r"\b(?:founded|established|started|opened|since|est\.?|family[- ](?:owned|operated|run)|over \d{1,3} years|more than \d{1,3} years|\d{1,3}\+? years)\b", re.I)
_YEAR_RE = re.compile(r"\b(1[89]\d{2}|20[0-2]\d)\b")


def _history_facts(page: Selector, nodes: list[dict], url: str, into: list, seen: set[str]) -> None:
    """What the site says about its own history: a JSON-LD foundingDate, or a sentence naming a founding year, "family owned" or a number
    of years in business. The sentence is kept word for word. Nothing is calculated or inferred."""
    this_year = datetime.now(timezone.utc).year

    def add(text: str, year: int | None, method: str, conf: float) -> None:
        text = re.sub(r"\s+", " ", text).strip()
        if not (10 <= len(text) <= 220) or text.lower() in seen or len(into) >= 6 or (year is not None and year > this_year):
            return
        seen.add(text.lower())
        into.append(HistoryFact(text=text, year=year, source_url=url, method=method, confidence=conf))

    for node in nodes:
        if _is_business(node, _types(node)):
            hit = _YEAR_RE.search(_s(node.get("foundingDate")) or "")
            if hit:
                add(f"Founded in {hit.group(1)}", int(hit.group(1)), "json-ld", 0.9)
    for el in page.css("h1, h2, h3, p, li"):
        for sentence in re.split(r"(?<=[.!?])\s+", el.get_all_text(strip=True)):
            if _HISTORY_RE.search(sentence) and (_YEAR_RE.search(sentence) or re.search(r"\d{1,3}\+? years|family", sentence, re.I)):
                year = _YEAR_RE.search(sentence)
                add(sentence, int(year.group(1)) if year else None, "page-text", 0.5)


_PERSON_NAME_RE = re.compile(r"^[A-Z][\w'’.-]+(?: [A-Z][\w'’.-]+){1,3}$")
_PERSON_PATH_RE = re.compile(r"about|team|staff|people|leadership|meet|our-story|who-we-are|company|owner|founder", re.I)
_ROLE_KEYS = ("founder", "owner", "employee", "member", "alumni")
_NOT_A_NAME = {"our", "services", "service", "team", "about", "contact", "meet", "products", "product", "why", "choose", "us", "home", "gallery", "reviews", "testimonials", "careers", "join", "the", "and", "how", "what", "who", "get", "free", "quote", "book", "call", "now", "welcome", "faq", "blog", "news", "shop", "menu", "locations", "location", "hours", "privacy", "policy", "terms"}


def _people(page: Selector, nodes: list[dict], url: str, into: list, seen: set[str]) -> None:
    """The owner, founder and team the business itself publishes: JSON-LD Person nodes (and a business's founder / employee / member
    entries), and team cards (a photo, a name heading and a role line) on about and team pages. Names and roles are copied as the page
    words them; a name that does not look like a person's name is skipped."""
    def add(name: str | None, role: str | None, image: str | None, method: str, conf: float) -> None:
        name = re.sub(r"\s+", " ", name or "").strip()
        if not _PERSON_NAME_RE.match(name) or name.lower() in seen or len(into) >= 12 or any(w.lower() in _NOT_A_NAME for w in name.split()):
            return
        role = re.sub(r"\s+", " ", role or "").strip() or None
        if role and not (2 <= len(role) <= 70):
            role = None
        img = urljoin(url, image) if image and urlparse(urljoin(url, image)).scheme in ("http", "https") else None
        seen.add(name.lower())
        into.append(PersonFact(name=name, role=role, image_url=img, source_url=url, method=method, confidence=conf))

    def image_of(v: Any) -> str | None:
        if isinstance(v, dict):
            v = v.get("url") or v.get("contentUrl")
        return v if isinstance(v, str) else None

    for node in nodes:
        if "person" in {k.lower() for k in _types(node)}:
            add(_s(node.get("name")), _s(node.get("jobTitle")), image_of(node.get("image")), "json-ld", 0.85)
        elif _is_business(node, _types(node)):
            for key in _ROLE_KEYS:
                for entry in _as_list(node.get(key)):
                    if isinstance(entry, dict):
                        add(_s(entry.get("name")), _s(entry.get("jobTitle")) or ("Founder" if key == "founder" else "Owner" if key == "owner" else None), image_of(entry.get("image")), "json-ld", 0.8)
    if not _PERSON_PATH_RE.search(urlparse(url).path):
        return
    for card in page.css("[class*='team'], [class*='staff'], [class*='member'], [class*='bio'], [class*='person'], article, li"):
        heads = card.css("h2, h3, h4, h5")
        if len(heads) != 1:
            continue
        role_el = card.css("[class*='title'], [class*='role'], [class*='position'], [class*='job'], p, span")
        role = next((t for t in (e.get_all_text(strip=True) for e in role_el[:4]) if t and t != heads[0].get_all_text(strip=True) and len(t) <= 70), None)
        img = card.css("img")
        add(heads[0].get_all_text(strip=True), role, (img[0].attrib.get("src") or img[0].attrib.get("data-src")) if img else None, "page-markup", 0.5)


def _page_video_urls(page: Selector, url: str) -> list[str]:
    """Videos the page itself publishes: <video> sources and YouTube / Vimeo embeds. Never a search for a related video."""
    out: list[str] = []
    for el in page.css("video[src], video source[src]"):
        v = urljoin(url, el.attrib.get("src", ""))
        if urlparse(v).scheme in ("http", "https") and v not in out:
            out.append(v)
    for el in page.css("iframe[src], iframe[data-src]"):
        v = (el.attrib.get("src") or el.attrib.get("data-src") or "").strip()
        if v.startswith("//"):
            v = "https:" + v
        if _VIDEO_EMBED_RE.match(v) and v not in out:
            out.append(v.split("?")[0])
    return out[:4]


def _faq_items(page: Selector, nodes: list[dict], url: str, into: list, seen: set[str]) -> None:
    """Questions and answers the page publishes: FAQPage JSON-LD, <details><summary> pairs, or a question heading / <dt> followed by its answer. Nothing is written."""
    def add(q: str | None, a: str | None, method: str, conf: float) -> None:
        q, a = (q or "").strip(), re.sub(r"\s+", " ", a or "").strip()
        if not (8 <= len(q) <= 200) or not (10 <= len(a) <= 800) or q.lower() in seen or len(into) >= 30:
            return
        seen.add(q.lower())
        into.append(FaqItem(question=q, answer=a, source_url=url, method=method, confidence=conf))

    for node in nodes:
        if "faqpage" in {k.lower() for k in _types(node)}:
            for q in _as_list(node.get("mainEntity")):
                if isinstance(q, dict):
                    ans = q.get("acceptedAnswer")
                    add(_s(q.get("name")), _s(ans.get("text")) if isinstance(ans, dict) else None, "json-ld", 0.9)
    for d in page.css("details"):
        summary = d.css("summary")
        if not summary:
            continue
        q = summary[0].get_all_text(strip=True)
        if q.endswith("?"):
            add(q, d.get_all_text(strip=True).removeprefix(q).strip(), "page-markup", 0.6)
    # A question heading (or <dt>) followed by its answer: the usual FAQ page without any structured data.
    for q_el in page.css("h2, h3, h4, h5, dt"):
        q = q_el.get_all_text(strip=True)
        if not q.endswith("?"):
            continue
        nxt = q_el.next
        if nxt is None or nxt.tag in ("h1", "h2", "h3", "h4", "h5", "h6", "dt"):
            continue
        add(q, nxt.get_all_text(strip=True), "page-markup", 0.6)


def _event_items(nodes: list[dict], url: str, into: list) -> None:
    for node in nodes:
        if not any(k.lower().endswith("event") for k in _types(node)):
            continue
        name = _s(node.get("name"))
        if not name or any(e.name == name for e in into) or len(into) >= 20:
            continue
        loc = node.get("location")
        place = _s(loc.get("name")) if isinstance(loc, dict) else _s(loc)
        into.append(PublishedEvent(name=name, start_date=_s(node.get("startDate")), end_date=_s(node.get("endDate")),
                                   location=place, url=_s(node.get("url")), source_url=url, method="json-ld", confidence=0.85))


def _tracked(page: Selector, selector: str, identifier: str, store: Any, accept: Any) -> Any:
    """The first element for `selector` that `accept` approves. With an adaptive store the approved element is
    remembered, and when a redesign leaves the selector matching nothing, the remembered one is looked for again
    (Scrapling relocation). An element is only remembered or returned when `accept` approves its content, so a
    wrong relocation yields nothing. Without a store this is a plain selector lookup."""
    try:
        els = page.css(selector, identifier=identifier, adaptive=True, percentage=60) if store is not None else page.css(selector)
    except Exception:
        els = page.css(selector)
    for el in els:
        if accept(el):
            if store is not None:
                try:
                    page.save(el._root, identifier)
                except Exception as exc:
                    _log.warning("adaptive save failed for %s: %s", identifier, type(exc).__name__)
            return el
    return None


_PHONE_SEL = ".phone, .tel, .telephone, .contact-phone, .call-us, [class*='phone']"
_ADDRESS_SEL = ".address, .location-address, .store-address, [class*='address']"
_HEADLINE_SEL = ".hero-title, .headline, .hero h1, .hero h2, .banner-title"
_LOGO_SEL = ".logo img, .site-logo img, a.brand img, img.logo, img.site-logo"
_OFFER_EL_SEL = ".promo, .offer, .special, .deal, [class*='promo']"


def _tracked_facts(page: Selector, url: str, store: Any, profile: BusinessProfile, brand: BrandProfile,
                   location_keys: set[str], seen_offer: set[str], first_page: bool) -> bool:
    """Facts read from class-named elements, remembered so they survive a redesign: phone, address, headline,
    logo, offer. Each only fills a gap the structured and text passes left. Returns True when the
    brand profile changed."""
    touched = False
    text_of = lambda el: re.sub(r"\s+", " ", el.get_all_text(separator=" ", strip=True))  # noqa: E731
    if True:  # always look, so a found element is remembered; it only fills a gap below
        el = _tracked(page, _PHONE_SEL, "phone-el", store, lambda e: 7 <= len(re.sub(r"\D", "", text_of(e))) <= 15 and len(text_of(e)) <= 40)
        if el is not None and profile.phone is None:
            profile.phone = BusinessContact(value=text_of(el), source_url=url, method="tracked-element", confidence=0.55)
    if True:  # always look, so a found element is remembered; it only fills a gap below
        el = _tracked(page, _ADDRESS_SEL, "address-el", store, lambda e: 8 <= len(text_of(e)) <= 200 and re.search(r"\d", text_of(e)) and re.search(r"[A-Za-z]{3}", text_of(e)))
        if el is not None and not profile.locations:
            text = text_of(el)
            location_keys.add(text.lower())
            profile.locations.append({"location_id": f"loc_{len(location_keys)}", "name": None, "address": text, "city": None,
                                      "phone": None, "source_url": url, "method": "tracked-element", "confidence": 0.5})
    if first_page:
        el = _tracked(page, _HEADLINE_SEL, "headline-el", store, lambda e: 8 <= len(text_of(e)) <= 120)
        if el is not None and not brand.headline:
            brand.headline, touched = text_of(el), True
    if True:  # always look, so a found element is remembered; it only fills a gap below
        el = _tracked(page, _LOGO_SEL, "logo-el", store, lambda e: bool((e.attrib.get("src") or "").strip()))
        if el is not None and not brand.logo_variants:
            brand.logo_variants.append(urljoin(url, el.attrib["src"].strip()))
            touched = True
    if True:  # always look, so a found element is remembered; it only fills a gap below
        el = _tracked(page, _OFFER_EL_SEL, "offer-el", store, lambda e: 8 <= len(text_of(e)) <= 140 and bool(_OFFER_RE.search(text_of(e))))
        if el is not None and not profile.offers and text_of(el) not in seen_offer:
            seen_offer.add(text_of(el))
            profile.offers.append(Offer(text=text_of(el), source_url=url, method="tracked-element", confidence=0.5))
    return touched


def _about_text(page: Selector) -> str | None:
    main = main_paragraphs(page, min_len=60, limit=3)  # boilerplate-free paragraphs of the page's main content
    if main:
        return " ".join(main)
    paras = [p.get_all_text(strip=True) for p in page.css("main p, article p, .about p, #about p, p")]
    good = [p for p in paras if 60 <= len(p) <= 600 and not re.search(r"cookie|©|all rights reserved|privacy policy", p, re.I)]
    return " ".join(good[:3]) or None


def content_hash(profile: BusinessProfile) -> str:
    """Stable fingerprint of the extracted facts (not timestamps) for change detection."""
    parts = [
        profile.name, profile.address, profile.phone.value if profile.phone else None,
        sorted((p.name, p.price) for p in profile.products),
        sorted((s.name,) for s in profile.services),
        sorted(o.text for o in profile.offers),
        sorted(t.text for t in profile.testimonials),
        [(h.day, h.open, h.close) for h in profile.opening_hours],
    ]
    return hashlib.sha256(json.dumps(parts, default=str, sort_keys=True).encode()).hexdigest()[:16]


def is_stale(previous_hash: str | None, profile: BusinessProfile) -> bool:
    return bool(previous_hash) and previous_hash != content_hash(profile)


def extract_business_profile(pages: dict[str, str], website_url: str, adaptive_store: Any = None) -> BusinessProfile:
    """Build one profile from {page_url: html}. The first entry should be the homepage.

    `adaptive_store` (adaptive_store.SupabaseAdaptiveStorage) lets the opening-hours block be found again after a site
    redesign. It is read and written in memory only; loading and flushing it is the caller's job."""
    profile = BusinessProfile(website=website_url, extraction_method="scrapling_static", extracted_at=_now())
    host = (urlparse(website_url).hostname or "").lower()
    seen_prod: set[str] = set()
    seen_svc: set[str] = set()
    seen_quote: set[str] = set()
    seen_cta: set[str] = set()
    seen_offer: set[str] = set()
    location_keys: set[str] = set()
    brand = BrandProfile(source_url=website_url, confidence=0.6)
    seen_sell: set[str] = set()
    seen_faq: set[str] = set()
    special_seen: set[str] = set()
    json_ld_about: tuple[str, str] | None = None
    seen_hist: set[str] = set()
    seen_people: set[str] = set()
    brand_touched = False

    for url, html in pages.items():
        if not html:
            continue
        try:
            page = Selector(html, url=url, adaptive=adaptive_store is not None, _storage=adaptive_store)
        except Exception:
            continue

        nodes = json_ld_nodes(page)
        prod_before, svc_before = len(profile.products), len(profile.services)
        page_items: set[tuple[str, str]] = set()  # the products / services this page's own data describes, new or already seen on an earlier page
        _faq_items(page, nodes, url, profile.faqs, seen_faq)
        _event_items(nodes, url, profile.events)
        for node in nodes:
            kinds = _types(node)
            if _is_business(node, kinds):
                addr, city = _address(node.get("address"))
                tel, mail = _s(node.get("telephone")), _s(node.get("email"))
                profile.name = profile.name or _s(node.get("name"))
                if not profile.category:
                    profile.category = _business_category(node, kinds)
                _specialties(node, url, profile.selling_points, special_seen)
                desc = _s(node.get("description"))
                if desc and len(desc) >= 30 and not json_ld_about:
                    json_ld_about = (desc[:600], url)
                if addr and not profile.address:
                    profile.address, profile.city = addr, city
                if tel and not profile.phone:
                    profile.phone = BusinessContact(value=tel, source_url=url, method="json-ld", confidence=0.9)
                if mail and not profile.email:
                    profile.email = BusinessContact(value=mail.replace("mailto:", ""), source_url=url, method="json-ld", confidence=0.9)
                for link in _as_list(node.get("sameAs")):
                    link = _s(link)
                    if link:
                        h = (urlparse(link).hostname or "").lower().removeprefix("www.")
                        key = h.split(".")[0] if h else ""
                        if key and key not in profile.social_profiles:
                            profile.social_profiles[key] = link
                if not profile.opening_hours:
                    profile.opening_hours = _hours(node, url) or _hours_open_spec(node, url)
                if addr:
                    lk = addr.lower()
                    if lk not in location_keys:
                        location_keys.add(lk)
                        profile.locations.append({
                            "location_id": f"loc_{len(location_keys)}", "name": _s(node.get("name")),
                            "address": addr, "city": city, "phone": tel, "source_url": url,
                            "method": "json-ld", "confidence": 0.85,
                        })
                slogan = _s(node.get("slogan"))
                if slogan and not brand.slogan:
                    brand.slogan, brand_touched = slogan, True
                logo = _image(node.get("logo"), url)
                if logo and logo not in brand.logo_variants:
                    brand.logo_variants.append(logo)
                    brand_touched = True
            vertical = _vertical(kinds) if "product" not in kinds else None
            if "product" in kinds or vertical:
                name = _vertical_name(node, vertical) if vertical else _s(node.get("name"))
                if name:
                    page_items.add(("p", name.lower()))
                if name and name.lower() not in seen_prod and len(profile.products) < _MAX_ITEMS:
                    seen_prod.add(name.lower())
                    det = catalog_detail(node, url)
                    profile.products.append(ProductCatalogItem(
                        name=name, description=_s(node.get("description")), price=_price(node.get("offers")),
                        image_url=_image(node.get("image"), url), source_url=url, confidence=0.75 if node.get("_embedded") else 0.9,
                        method="embedded-data" if node.get("_embedded") else None,
                        amount=det["amount"], currency=det["currency"], availability=det["availability"], category=det["category"] or vertical,
                        variants=det["variants"], item_url=det["item_url"], image_urls=det["image_urls"], features=det["highlights"],
                        purchase_url=det["action_url"] if det["action_url"] and det["action_url"] != det["item_url"] else None))
            if "service" in kinds:
                name = _s(node.get("name"))
                if name:
                    page_items.add(("s", name.lower()))
                if name and name.lower() not in seen_svc and len(profile.services) < _MAX_ITEMS:
                    seen_svc.add(name.lower())
                    det = catalog_detail(node, url)
                    profile.services.append(ServiceCatalogItem(
                        name=name, description=_s(node.get("description")), price=_price(node.get("offers")),
                        image_url=_image(node.get("image"), url), source_url=url, confidence=0.9,
                        amount=det["amount"], currency=det["currency"], category=det["category"] or _s(node.get("serviceType")),
                        area_served=det["area_served"], item_url=det["item_url"], image_urls=det["image_urls"], features=det["props"], benefits=det["outputs"],
                        booking_url=det["action_url"] if det["action_url"] and det["action_url"] != det["item_url"] else None))
            if "review" in kinds:
                body = _s(node.get("reviewBody"))
                author = node.get("author")
                author = _s(author.get("name")) if isinstance(author, dict) else _s(author)
                if body and body not in seen_quote and len(profile.testimonials) < 20:
                    seen_quote.add(body)
                    rr = node.get("reviewRating")
                    rating = _num(rr.get("ratingValue")) if isinstance(rr, dict) else None
                    reviewed = node.get("itemReviewed")
                    about = _s(node.get("_about")) or (_s(reviewed.get("name")) if isinstance(reviewed, dict) else _s(reviewed))
                    profile.testimonials.append(Testimonial(text=body, author=author, source_url=url, confidence=0.9, rating=rating, kind="review",
                                                            date=_s(node.get("datePublished")), about=about))
            agg = node.get("aggregateRating")
            if isinstance(agg, dict) and profile.rating_summary is None:
                value = _num(agg.get("ratingValue"))
                count = _num(agg.get("reviewCount") if agg.get("reviewCount") is not None else agg.get("ratingCount"))
                if value is not None and 0 < value <= 100:
                    profile.rating_summary = RatingSummary(value=value, count=int(count) if count is not None and count >= 0 else None,
                                                           best=_num(agg.get("bestRating")), source_url=url)
            if "offer" in kinds and (_s(node.get("description")) or _s(node.get("name"))):
                text = _s(node.get("description")) or _s(node.get("name"))
                if text and text not in seen_offer and _OFFER_RE.search(text):
                    seen_offer.add(text)
                    profile.offers.append(Offer(text=text, valid_until=_s(node.get("priceValidUntil")),
                                                source_url=url, method="json-ld", confidence=0.8))
            if "videoobject" in kinds:
                v = _s(node.get("contentUrl")) or _s(node.get("embedUrl"))
                if v and v not in profile.videos:
                    profile.videos.append(urljoin(url, v))

        # Page-level facts.
        # A page about exactly one product or service (not the homepage) may list its benefits. A list on a page that shows several
        # items, or on the homepage, cannot be told apart from the business's own and is left unattributed.
        new_products, new_services = profile.products[prod_before:], profile.services[svc_before:]
        _mark_featured(page, [*new_products, *new_services])
        # A product first met on a listing page is enriched here too, when this detail page is about exactly that one item.
        own = next(iter(page_items)) if len(page_items) == 1 else None
        item = None
        if own and urlparse(url).path.strip("/"):
            pool = profile.products if own[0] == "p" else profile.services
            item = next((it for it in pool if (it.name or "").lower() == own[1]), None)
        if item is not None:
            if not getattr(item, "benefits", None):
                found = _page_benefits(page)
                if found:
                    item.benefits = found
            if not item.video_urls:
                item.video_urls = _page_video_urls(page, url)
            # The page's own buy / book link, for the one item it is about.
            link_field, wanted = ("purchase_url", "purchase") if own and own[0] == "p" else ("booking_url", "booking")
            if not getattr(item, link_field, None):
                for a in page.css("a[href]"):
                    href = urljoin(url, a.attrib.get("href", ""))
                    if urlparse(href).scheme in ("http", "https") and _cta_intent(a.get_all_text(strip=True), href) == wanted:
                        setattr(item, link_field, href)
                        break
        for card in _cards_from_page(page, url):
            if card["name"].lower() not in seen_prod and len(profile.products) < _MAX_ITEMS:
                seen_prod.add(card["name"].lower())
                num = re.search(r"\d[\d,]*(?:\.\d+)?", card["price"])
                profile.products.append(ProductCatalogItem(
                    name=card["name"], price=card["price"], image_url=card["image"],
                    source_url=url, confidence=0.6, amount=num.group(0).replace(",", "") if num else None,
                    item_url=card.get("link"), featured=card.get("featured")))
        _selling_points(page, url, seen_sell, profile.selling_points)
        _reasons(page, url, seen_sell, profile.selling_points)
        if url == next(iter(pages)) or re.search(r"about|history|story|who-we-are|team|company", urlparse(url).path, re.I):
            _history_facts(page, nodes, url, profile.history, seen_hist)
        _people(page, nodes, url, profile.people, seen_people)
        if profile.about_text is None and re.search(r"about|our-story|who-we-are|team", urlparse(url).path, re.I):
            about = _about_text(page)
            if about:
                profile.about_text, profile.about_source_url = about, url
        for el in page.css("video[src], video source[src]"):
            v = urljoin(url, el.attrib.get("src", ""))
            if urlparse(v).scheme in ("http", "https") and v not in profile.videos:
                profile.videos.append(v)
        for el in page.css("iframe[src], iframe[data-src]"):
            v = (el.attrib.get("src") or el.attrib.get("data-src") or "").strip()
            if v.startswith("//"):
                v = "https:" + v
            if _VIDEO_EMBED_RE.match(v) and v not in profile.videos and len(profile.videos) < 30:
                profile.videos.append(v.split("?")[0])
        if not profile.opening_hours:
            profile.opening_hours = _hours_html(page, url, adaptive_store)
        for el in page.css("address"):
            text = re.sub(r"\s+", " ", el.get_all_text(separator=" ", strip=True))
            key = text.lower()
            if 8 <= len(text) <= 200 and re.search(r"\d", text) and key not in location_keys and len(profile.locations) < 20:
                location_keys.add(key)
                profile.locations.append({
                    "location_id": f"loc_{len(location_keys)}", "name": None, "address": text, "city": None,
                    "phone": None, "source_url": url, "method": "html-address", "confidence": 0.5,
                })
        for el in page.css("blockquote"):
            cls = (el.attrib.get("class", "") + " " + (el.parent.attrib.get("class", "") if el.parent else "")).lower()
            text = el.get_all_text(strip=True)
            if ("testimonial" in cls or "review" in cls) and text and text not in seen_quote and len(profile.testimonials) < 20:
                author = _testimonial_author(el)
                if author and text.endswith(author):
                    text = text[: -len(author)].strip(" \n\t-–—~")  # the quote without the attribution line that follows it
                seen_quote.add(text)
                profile.testimonials.append(Testimonial(text=text, author=author, source_url=url, confidence=0.6 if author else 0.5))
        for el in page.css("[class*='case-study' i], [class*='success-story' i], [class*='customer-story' i]"):
            heading = el.css("h1, h2, h3, h4")
            para = el.css("p")
            title = heading[0].get_all_text(strip=True)[:120] if len(heading) else None
            body = para[0].get_all_text(strip=True)[:400] if len(para) else ""
            if len(body) >= 40 and body not in seen_quote and len(profile.testimonials) < 20:
                seen_quote.add(body)
                profile.testimonials.append(Testimonial(text=body, source_url=url, confidence=0.4, kind="success_story", about=title))
        for el in page.css("h1, h2, h3, p, li"):
            text = el.get_all_text(strip=True)
            if 8 <= len(text) <= 140 and _OFFER_RE.search(text) and text not in seen_offer and len(profile.offers) < 20:
                seen_offer.add(text)
                profile.offers.append(Offer(text=text, source_url=url, method="page-text", confidence=0.5))
        for el in page.css("a[href]"):
            href = urljoin(url, el.attrib.get("href", "").strip())
            if urlparse(href).scheme not in ("http", "https") or href in seen_cta:
                continue
            text = el.get_all_text(strip=True)[:80]
            found = _cta_classify(text, href, el.attrib.get("class", ""))
            if found and text and len(profile.ctas) < 30:
                intent, cta_method = found
                seen_cta.add(href)
                base_conf = 0.7 if (urlparse(href).hostname or "").lower() == host else 0.5
                profile.ctas.append(CallToAction(url=href, text=text, intent=intent, detail=_cta_detail(intent, text, href), source_url=url, method=cta_method,
                                                 confidence=base_conf if cta_method == "anchor-text" else min(base_conf, 0.5)))

        if _tracked_facts(page, url, adaptive_store, profile, brand, location_keys, seen_offer, url == next(iter(pages))):
            brand_touched = True

        # Brand messaging from the homepage only (first page).
        if url == next(iter(pages)):
            def meta(sel: str) -> str | None:
                els = page.css(sel)
                return _s(els[0].attrib.get("content")) if len(els) else None
            profile.name = profile.name or meta('meta[property="og:site_name"]')
            desc = meta('meta[name="description"]') or meta('meta[property="og:description"]')
            if desc:
                brand.messaging, brand_touched = desc, True
            if not brand.tagline:
                for el in page.css('[class*="tagline" i], [id*="tagline" i], [class*="strapline" i]'):
                    line = re.sub(r"\s+", " ", el.get_all_text(strip=True))
                    if 8 <= len(line) <= 100:
                        brand.tagline, brand_touched = line, True
                        break
            h1 = page.css("h1")
            if len(h1):
                brand.headline = _s(h1[0].get_all_text(strip=True)); brand_touched = brand_touched or bool(brand.headline)
            theme = meta('meta[name="theme-color"]')
            if theme and re.fullmatch(r"#[0-9a-fA-F]{3,8}", theme):
                brand.primary_color, brand_touched = theme, True

    for offer in profile.offers:
        if offer.season is None:
            offer.season = _season_of(offer.text)
        for key, value in _offer_detail(offer.text).items():
            if getattr(offer, key, None) is None:
                setattr(offer, key, value)
    if profile.about_text is None and json_ld_about:
        # What the business wrote about itself in its structured data beats the first paragraph of a page that happens to be first.
        profile.about_text, profile.about_source_url = json_ld_about
    if profile.about_text is None and pages:
        first = next(iter(pages.values()))
        try:
            sel = Selector(first, url=website_url)
            # The page's own one-line summary says what the business is better than whichever paragraph happens to come first.
            summary = ""
            for q in ('meta[name="description"]', 'meta[property="og:description"]'):
                found = sel.css(q)
                summary = re.sub(r"\s+", " ", (found[0].attrib.get("content") or "").strip()) if len(found) else ""
                if summary:
                    break
            profile.about_text = summary if 30 <= len(summary) <= 300 else _about_text(sel)
            profile.about_source_url = website_url if profile.about_text else None
        except Exception:
            pass
    if brand_touched:
        profile.brand = brand
    profile.multi_location = len(profile.locations) > 1
    try:
        profile.video_items = collect_video_items(pages, profile.products, profile.services)
    except Exception:  # video metadata is a bonus: it must never fail a crawl
        profile.video_items = []
    profile.content_hash = content_hash(profile)
    return profile


def _norm_img(url: str | None) -> str:
    if not url:
        return ""
    p = urlparse(url)
    return f"{p.netloc.lower()}{p.path}"  # ignore CDN resize query strings


def associate_assets(assets: list, profile: BusinessProfile) -> int:
    """Tag discovered images that are a catalog entry's image with that product / service.

    Only exact (query-insensitive) URL matches are used, so nothing is guessed.
    Returns the number of associated assets.
    """
    index: dict[str, tuple[str, str]] = {}
    for p in profile.products:
        if _norm_img(p.image_url):
            index.setdefault(_norm_img(p.image_url), (p.name, "product"))
    for s in profile.services:
        if _norm_img(s.image_url):
            index.setdefault(_norm_img(s.image_url), (s.name, "service"))
    n = 0
    for a in assets:
        hit = index.get(_norm_img(a.source_url))
        if hit:
            a.related_name, a.related_kind = hit
            if a.category in ("brand", "irrelevant"):
                a.category = hit[1]
            n += 1
    return n


def restrict_profile(profile: BusinessProfile, sections: Iterable[str]) -> BusinessProfile:
    """Keep only the requested parts of a profile; everything else is emptied, so a request for offers never returns
    contact details. Empty `sections` keeps everything. Source and method on the kept facts are untouched."""
    wanted = set(sections)
    if not wanted:
        return profile
    kept = BusinessProfile(website=profile.website, extraction_method=profile.extraction_method, extracted_at=profile.extracted_at)
    if "info" in wanted:
        for f in ("name", "category", "address", "city", "opening_hours", "selling_points", "about_text", "about_source_url", "faqs", "events", "history", "people"):
            setattr(kept, f, getattr(profile, f))
    if "contact" in wanted:
        kept.phone, kept.email, kept.social_profiles = profile.phone, profile.email, profile.social_profiles
    for name in ("products", "services", "testimonials", "offers", "ctas", "videos", "video_items"):
        if name in wanted:
            setattr(kept, name, getattr(profile, name))
    if "testimonials" in wanted:
        kept.rating_summary = profile.rating_summary
    if "locations" in wanted:
        kept.locations, kept.multi_location = profile.locations, profile.multi_location
    if profile.brand is not None and wanted & {"brand", "messaging"}:
        brand = profile.brand.model_copy(deep=True)
        if "messaging" not in wanted:
            brand.headline = brand.messaging = brand.slogan = brand.tagline = brand.personality = brand.tone_of_voice = None
        if "brand" not in wanted:
            brand.primary_color = brand.secondary_color = brand.accent_color = brand.background_color = brand.typography = brand.heading_font = brand.body_font = None
            brand.heading_weight = brand.body_weight = brand.heading_style = brand.body_style = None
            brand.palette, brand.logo_variants = [], []
        kept.brand = brand
    kept.content_hash = content_hash(kept)
    return kept
