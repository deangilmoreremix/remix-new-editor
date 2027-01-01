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

import published_facts
from schemas import (
    BrandProfile, BusinessContact, BusinessHours, BusinessProfile, CallToAction, ContactPoint,
    FaqItem, HistoryFact, Offer, PersonFact, PublishedEvent, ProductCatalogItem, RatingSummary, SellingPoint, ServiceCatalogItem, Testimonial, VideoItem,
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
        # Task 04 (VP-010): the places a business node says it has (`location`, a Place or a branch with its own address). An Event's venue is not a branch.
        if "location" in node and not any(t.endswith("event") for t in _types(node)):
            for child in _as_list(node.get("location")):
                if isinstance(child, dict) and child.get("address"):
                    yield from _flatten(child)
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


_ADDR_WORDS = {"street": "st", "avenue": "ave", "road": "rd", "boulevard": "blvd", "drive": "dr", "lane": "ln", "suite": "ste", "floor": "fl", "place": "pl", "court": "ct", "highway": "hwy", "parkway": "pkwy",
               "north": "n", "south": "s", "east": "e", "west": "w", "apartment": "apt", "building": "bldg"}


def _addr_key(text: str | None) -> str:
    """The same street address written two ways gives the same key (case, punctuation, "Street"/"St.", "Suite"/"Ste" do not matter)."""
    s = re.sub(r"[#.,;:/\\()\-]", " ", (text or "").lower().replace("&", " and "))
    return " ".join(_ADDR_WORDS.get(w, w) for w in s.split() if w not in ("usa", "us"))


def _address_parts(addr: Any) -> dict:
    """The parts of a PostalAddress as published (street, city, region, postal code, country). A plain-text address has none."""
    if not isinstance(addr, dict):
        return {}
    country = addr.get("addressCountry")
    country = _s(country.get("name")) if isinstance(country, dict) else _s(country)
    return {k: v for k, v in {"street": _s(addr.get("streetAddress")), "region": _s(addr.get("addressRegion")), "postal_code": _s(addr.get("postalCode")),
                              "country": country[:2].upper() if country and len(country) == 2 else country}.items() if v}


def _node_geo(node: dict) -> tuple[float | None, float | None]:
    geo = node.get("geo") if isinstance(node.get("geo"), dict) else {}
    lat, lng = _num(geo.get("latitude")), _num(geo.get("longitude"))
    if lat is None or lng is None or abs(lat) > 90 or abs(lng) > 180 or (lat == 0 and lng == 0):
        return None, None
    return lat, lng


def _node_map(node: dict, base: str) -> str | None:
    """`hasMap` (an address or a Map with a url), as published. Never built from the street address."""
    for m in _as_list(node.get("hasMap")):
        u = _s(m.get("url")) if isinstance(m, dict) else _s(m)
        if u and urlparse(urljoin(base, u)).scheme == "https":
            return urljoin(base, u)
    return None


def _hours_rows(rows: list) -> list[dict]:
    return [{"day": h.day, "open": h.open, "close": h.close} for h in rows if h.open and h.close]


def _merge_location(into: dict, extra: dict) -> None:
    """Fill what `into` is missing from `extra` (a second page or markup describing the same branch). Nothing already published is overwritten."""
    for k, v in extra.items():
        if v not in (None, "", [], {}) and into.get(k) in (None, "", [], {}):
            into[k] = v


def _location_record(node: dict, url: str, addr: str, city: str | None, parent: str | None) -> dict:
    """One branch from a schema.org node: name, address parts, phone, email, opening hours, map and page links, coordinates, and a time zone
    only when the node publishes one. Empty values are left out; nothing is guessed."""
    lat, lng = _node_geo(node)
    page = _s(node.get("url"))
    hours = _hours_rows(_hours(node, url) or _hours_open_spec(node, url))
    mail = _s(node.get("email"))
    rec: dict = {"name": _s(node.get("name")), "address": addr, "city": city, "phone": _s(node.get("telephone")), "email": mail.replace("mailto:", "") if mail else None,
                 "opening_hours": hours or None, "map_url": _node_map(node, url), "page_url": urljoin(url, page) if page and urlparse(urljoin(url, page)).scheme in ("http", "https") else None,
                 "latitude": lat, "longitude": lng, "timezone": _s(node.get("timezone")), "parent_name": parent, "source_url": url, "method": "json-ld", "confidence": 0.85}
    rec.update(_address_parts(node.get("address")))
    return {k: v for k, v in rec.items() if v not in (None, "", [])}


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


_PLATFORMS = (("google", r"google|g\.page|grw-|elfsight"), ("yelp", r"yelp"), ("trustpilot", r"trustpilot"), ("facebook", r"facebook|fb\.com"), ("tripadvisor", r"tripadvisor"),
              ("bbb", r"bbb\.org"), ("g2", r"g2\.com"), ("capterra", r"capterra"), ("amazon", r"amazon\."), ("yotpo", r"yotpo"), ("reviewsio", r"reviews\.io"))


def _review_platform(*hints: str | None) -> str | None:
    """A third-party review platform named by an address, a publisher name or a widget class. None when nothing names one."""
    hay = " ".join(h for h in hints if h).lower()
    for key, rx in _PLATFORMS:
        if re.search(rx, hay):
            return key
    return None


def _split_attribution(text: str) -> tuple[str, str | None, str | None]:
    """"Jane Doe, Owner at Doe Bakery" -> name, role, company. Split only on an explicit " at " / " @ "; anything else stays the name as published."""
    t = re.sub(r"^[\s\-–—~]+", "", text or "").strip()
    m = re.match(r"^(.{2,60}?)\s*[,\-–—]\s*(.{2,60}?)\s+(?:at|@)\s+(.{2,60})$", t)
    return (m.group(1), m.group(2), m.group(3)) if m else (t[:80], None, None)


def _testimonial_extras(el: Any, base: str) -> dict:
    """Role, company and photo printed next to a quote (class names role / title / job / company / avatar / photo)."""
    out: dict = {}
    scope = el.parent if el.parent is not None else el
    for key, sel in (("author_role", "[class*='role' i], [class*='job' i], [class*='position' i], [class*='title' i]"), ("author_company", "[class*='company' i], [class*='business' i]")):
        for node in [*el.css(sel), *scope.css(sel)]:
            txt = re.sub(r"\s+", " ", node.get_all_text(strip=True))
            if 2 <= len(txt) <= 80:
                out[key] = txt
                break
    for img in [*el.css("img"), *scope.css("img")]:
        cls = (img.attrib.get("class", "") + " " + img.attrib.get("alt", "")).lower()
        src = (img.attrib.get("src") or img.attrib.get("data-src") or "").strip()
        if src and not src.startswith("data:") and re.search(r"avatar|author|photo|portrait|customer|face|person", cls):
            absolute = urljoin(base, src)
            if urlparse(absolute).scheme in ("http", "https"):
                out["author_image"] = absolute
                break
    return out


_SAY_RX = re.compile(r"(what\s+(?:our\s+)?(?:customers?|clients?|people|patients?|guests?)\s+(?:are\s+)?say|testimonials?|customer\s+reviews?|reviews?|kind\s+words|happy\s+(?:customers?|clients?))", re.I)


def _in_testimonial_section(el: Any) -> bool:
    """The quote sits in a block whose class/id or heading says it is customer words ("What our customers say", "Testimonials", "Reviews")."""
    node = el
    for _ in range(5):
        node = node.parent if node is not None else None
        if node is None:
            return False
        marks = (node.attrib.get("class", "") + " " + node.attrib.get("id", "")).lower()
        if "testimonial" in marks or "review" in marks or "customers-say" in marks:
            return True
        for h in node.css("h1, h2, h3, h4"):
            if _SAY_RX.search(h.get_all_text(strip=True) or ""):
                return True
    return False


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


def _offer_terms_nearby(el: Any) -> str | None:
    """The fine print printed right after an offer line (a <small>, or an element whose class says terms / conditions / fine print), word for word. None when there is none."""
    try:
        nxt = el.next
        if nxt is None:
            return None
        cls = (nxt.attrib.get("class") or "").lower()
        if nxt.tag == "small" or re.search(r"terms|conditions|fine-?print|disclaimer|restrictions", cls):
            text = re.sub(r"\s+", " ", nxt.get_all_text(strip=True))
            return text[:200] if 6 <= len(text) <= 240 else None
    except Exception:
        return None
    return None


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


_MONTHS = {m: i + 1 for i, m in enumerate(("january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"))}
_MONTHS.update({k[:3]: v for k, v in list(_MONTHS.items())}); _MONTHS["sept"] = 9
_MONTH_RE = r"(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?"
_DATE_RES = (
    re.compile(r"\b(\d{4})-(\d{2})-(\d{2})\b"),
    re.compile(rf"\b{_MONTH_RE}\s+(\d{{1,2}})(?:st|nd|rd|th)?,?\s+(\d{{4}})\b", re.I),
    re.compile(rf"\b(\d{{1,2}})(?:st|nd|rd|th)?\s+(?:of\s+)?{_MONTH_RE},?\s+(\d{{4}})\b", re.I),
)
_END_WORDS = r"(?:ends?|ending|expires?|expiring|valid (?:through|until|till|thru)|until|through|thru|offer ends?|good (?:through|until)|by)"
_START_WORDS = r"(?:starts?|starting|begins?|beginning|from|valid from|available from|effective)"


def _iso(y: int, m: int, d: int) -> str | None:
    try:
        return datetime(y, m, d).date().isoformat()
    except ValueError:
        return None


def _dates_after(text: str, words: str) -> str | None:
    """The first complete calendar date (with a year) that follows `words` in the text, as an ISO date. A date without a year, an
    ambiguous 04/05/2026 and a relative date ("this Friday") are NOT read: nothing is guessed."""
    for m in re.finditer(rf"\b{words}\b[:\s]+(?:on\s+)?", text, re.I):
        tail = text[m.end(): m.end() + 40]
        for i, rx in enumerate(_DATE_RES):
            hit = rx.match(tail)
            if not hit:
                continue
            g = hit.groups()
            if i == 0:
                return _iso(int(g[0]), int(g[1]), int(g[2]))
            month = _MONTHS.get(g[0].lower()[:4].rstrip(".")) or _MONTHS.get(g[0].lower()[:3]) if i == 1 else _MONTHS.get(g[1].lower()[:4].rstrip(".")) or _MONTHS.get(g[1].lower()[:3])
            if month:
                return _iso(int(g[2]), month, int(g[1])) if i == 1 else _iso(int(g[2]), month, int(g[0]))
    return None


def _published_dates(*texts: str | None) -> tuple[str | None, str | None]:
    """(valid_from, valid_until) as ISO dates, only from text that states them in full."""
    blob = " ".join(t for t in texts if t)
    return _dates_after(blob, _START_WORDS), _dates_after(blob, _END_WORDS)


def _discount_parts(text: str) -> dict:
    """Percentage and amount of a discount, only when the words state them ("20% off" -> 20.0; "$50 off" -> "$50")."""
    out: dict = {}
    m = re.search(r"\b(\d{1,2}(?:\.\d)?)\s?%\s?(?:off|discount)\b", text, re.I) or re.search(r"\bsave (?:up to )?(\d{1,2}(?:\.\d)?)\s?%", text, re.I)
    if m:
        out["discount_percent"] = float(m.group(1))
    m = re.search(r"([$€£]\s?\d[\d,]*(?:\.\d\d)?)\s?off\b", text, re.I) or re.search(r"\bsave (?:up to )?([$€£]\s?\d[\d,]*(?:\.\d\d)?)", text, re.I)
    if m:
        out["discount_amount"] = re.sub(r"\s+", "", m.group(1))
    return out


def _availability_word(v: Any) -> str | None:
    s = _s(v)
    return s.rstrip("/").rsplit("/", 1)[-1][:40] if s else None


_OFFER_PARENTS = {"product", "event", "service", "course", "individualproduct", "productgroup", "localbusiness"}


def _offer_row(raw: dict, parent: dict | None, kinds: set[str], url: str) -> Offer | None:
    """One schema.org Offer as an Offer row, or None when it is not a promotion. A plain product price is not an offer: it needs promotional words
    (20% off, free quote, limited time ...) or, for a standalone / event / service offer, a published validity date."""
    name = _s(raw.get("name")) or (_s(parent.get("name")) if parent else None)
    desc = _s(raw.get("description"))
    text = desc or _s(raw.get("name")) or (_s(parent.get("name")) if parent else None)
    if not text:
        return None
    promo = bool(_OFFER_RE.search(text) or (name and _OFFER_RE.search(name)))
    until = _s(raw.get("validThrough")) or _s(raw.get("priceValidUntil"))
    since = _s(raw.get("validFrom"))
    dated = bool(until or since)
    parent_kinds = _types(parent) if parent else set()
    if not (promo or (dated and (parent is None or parent_kinds & {"event", "service", "course"}))):
        return None
    price = raw.get("price") if raw.get("price") is not None else raw.get("lowPrice")
    price_text = str(price).strip() if isinstance(price, (str, int, float)) and not isinstance(price, bool) and str(price).strip() else None
    detail = _offer_detail(text)
    dp = _discount_parts(text)
    link = _s(raw.get("url")) or (_s(parent.get("url")) if parent else None)
    link = urljoin(url, link) if link else None
    if link and urlparse(link).scheme not in ("http", "https"):
        link = None
    return Offer(
        text=text, title=name if name and name != text else None, description=desc if desc and desc != text else None,
        valid_until=until, valid_from=since, price=price_text, price_currency=_s(raw.get("priceCurrency")),
        discount=detail.get("discount"), promo_code=detail.get("promo_code"), conditions=detail.get("conditions"), limited=detail.get("limited"),
        availability=_availability_word(raw.get("availability")),
        image_url=_image(raw.get("image"), url) or (_image(parent.get("image"), url) if parent else None), url=link,
        source_url=url, method="json-ld", confidence=0.8, **dp)


def _json_ld_offers(node: dict, kinds: set[str], url: str, seen: set[str], into: list[Offer]) -> None:
    """Offers a JSON-LD node publishes: a standalone Offer / AggregateOffer, or the `offers` of a Product, Event or Service (the parent's name,
    picture and link fill what the offer itself lacks). Never calls anything an offer that the page does not state as one."""
    rows: list[Offer | None] = []
    if kinds & {"offer", "aggregateoffer"}:
        rows.append(_offer_row(node, None, kinds, url))
    if kinds & _OFFER_PARENTS or "offers" in node:
        for o in _as_list(node.get("offers")):
            if isinstance(o, dict) and not (_types(o) <= {"aggregateoffer"} and isinstance(o.get("offers"), list) and False):
                rows.append(_offer_row(o, node, _types(o), url))
                for inner in _as_list(o.get("offers")):   # AggregateOffer.offers
                    if isinstance(inner, dict):
                        rows.append(_offer_row(inner, node, _types(inner), url))
    for row in rows:
        if row is None or len(into) >= 20:
            continue
        key = f"{(row.title or row.text).lower()}|{row.valid_until or ''}|{row.discount or ''}"
        if key in seen:
            continue
        seen.add(key)
        seen.add(row.text)
        into.append(row)


_OFFER_BLOCK_SEL = "[class*='banner' i], [class*='promo' i], [class*='announcement' i], [class*='coupon' i], [class*='sale' i], [class*='offer' i], [id*='promo' i], [id*='announcement' i]"


def _offer_context(el: Any, url: str) -> dict:
    """The link, picture and published dates that belong to one offer line: inside the element, or inside its immediate parent when that
    parent is small (a card or banner), never from further away. The dates are read only from complete dates in the offer's own text and fine print."""
    out: dict = {}
    scopes = [el]
    try:
        par = el.parent
        label = ((par.attrib.get("class") or "") + " " + (par.attrib.get("id") or "")).lower() if par is not None else ""
        if par is not None and par.tag in ("div", "section", "article", "li", "aside", "figure") and re.search(r"offer|promo|banner|card|deal|sale|special|coupon|announce", label) \
                and len(par.get_all_text(strip=True)) <= 400:
            scopes.append(par)   # only a container that is itself an offer / promo / banner card, never a header, nav, footer or the page body
    except Exception:
        pass
    for sc in scopes:
        if "url" not in out:
            for a in sc.css("a[href]"):
                href = urljoin(url, (a.attrib.get("href") or "").strip())
                if urlparse(href).scheme in ("http", "https") and not href.startswith(url.rstrip("/") + "#"):
                    out["url"] = href.split("#")[0]
                    break
        if "image_url" not in out:
            for im in sc.css("img[src]"):
                src = _image((im.attrib.get("src") or "").strip(), url)
                if src and not re.search(r"logo|icon|sprite|avatar", f"{src} {im.attrib.get('alt', '')} {im.attrib.get('class', '')}", re.I):
                    out["image_url"] = src
                    break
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
        # A sentence the card itself prints (a paragraph that is not the price or the name), never composed.
        desc = next((t for t in (p.get_all_text(strip=True) for p in c.css("p")) if 12 <= len(t) <= 300 and not re.search(_PRICE_RE, t) and t.lower() != name.lower()), None)
        out.append({"name": name[:120], "price": price.group(0).replace(" ", ""), "description": desc,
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


_SERVICE_HEAD_RE = re.compile(r"^(our |the |all |what we )?(services?|what we do|what we offer|treatments?|specialt(?:y|ies)|offerings|solutions)\b", re.I)


def _service_list_rows(page: Selector, url: str) -> list[dict]:
    """Services listed under a services heading ("Our services", "What we do"): the list or card group right after it, with each item's
    own heading (or the text before a colon / dash), its sentence and its picture when it has one. Needs two or more entries, so a
    heading followed by a paragraph is never mistaken for a list. Only what the page prints; nothing is composed."""
    out: list[dict] = []
    for head in page.css("h2, h3"):
        label = head.get_all_text(strip=True)
        if not label or len(label) > 60 or not _SERVICE_HEAD_RE.search(label):
            continue
        block = head.next
        for _ in range(2):   # an intro paragraph may sit between the heading and the list
            if block is not None and block.tag == "p":
                block = block.next
        if block is None:
            continue
        entries = block.css("li") if block.tag in ("ul", "ol") else [c for c in block.children if c.tag in ("div", "article", "li", "section")]
        rows: list[dict] = []
        for e in entries:
            title_el = e.css("h3, h4, h5, strong, b")
            title = title_el[0].get_all_text(strip=True) if len(title_el) else ""
            body = e.get_all_text(strip=True)
            if not title:
                m = re.match(r"^(.{3,60}?)\s*(?::|\u2013|\u2014| - )\s+(.+)$", body)
                title = m.group(1) if m else (body if len(body) <= 40 else "")
            if not title or len(title) > 80:
                continue
            para = next((t for t in (p.get_all_text(strip=True) for p in e.css("p")) if 12 <= len(t) <= 300), None)
            if not para and body.lower() != title.lower():
                rest = body[len(title):].lstrip(" :\u2013\u2014-").strip() if body.startswith(title) else ""
                para = rest if 12 <= len(rest) <= 300 else None
            img = e.css("img")[0].attrib if len(e.css("img")) else {}
            raw = img.get("src") or img.get("data-src") or img.get("data-lazy-src") or ""
            link = e.css("a::attr(href)").get()
            rows.append({"name": title[:120], "description": para, "image": urljoin(url, raw) if raw and not raw.startswith("data:") else None,
                         "link": urljoin(url, link) if link else None})
        if len(rows) >= 2:
            out.extend(rows)
    return out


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


# ── Videos and contact details the site publishes (Task 03: VP-007, VP-009) ──────────────────────────────
_VIDEO_FILE_RE = re.compile(r"\.(?:mp4|webm|mov|m4v|ogv|m3u8)(?:[?#]|$)", re.I)
_MAX_VIDEO_ITEMS = 24
_MAX_CONTACT_POINTS = 24
_CONTACT_NODE_KINDS = {"organization", "corporation", "ngo", "localbusiness", "store", "restaurant", "professionalservice", "medicalbusiness"}
_GENERIC_LINK_TEXT = re.compile(r"^(?:watch|play|video|click here|here|more|learn more|view|see more|read more)\W*$", re.I)
_EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+'-]{1,64}@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$")
_FILE_TLDS = {"png", "jpg", "jpeg", "gif", "webp", "svg", "css", "js", "ico", "avif", "woff", "woff2", "pdf"}
# A top-level domain that is a core one (com, org, net ...) with letters stuck on the end ("orgpostal") is two words run together, not a real TLD.
_CORE_TLD_PREFIX_RE = re.compile(r"^(?:com|org|net|edu|gov|mil|int|info|biz)[a-z]+$")
_REAL_LONG_TLDS = {"comcast", "commbank", "community", "company", "compare", "computer", "comsec", "organic", "netbank", "netflix", "network", "education", "international", "intuit"}
_CONTACT_PATH_RE = re.compile(r"^/(?:contact(?:-us|us)?|get-in-touch|reach-us|contact-us/?[a-z-]*)/?$", re.I)


def classify_video_url(url: str) -> tuple[str, str | None, str] | None:
    """(kind, provider, key) for an address that is a video, else None. kind is "file" (a hosted file or HLS playlist) or "embed" (a provider's player or watch page); key is what two
    addresses of the same video share. Only YouTube, Vimeo and Wistia are recognised as embeds; nothing else is guessed to be a video."""
    try:
        u = urlparse(url.strip())
    except ValueError:
        return None
    if u.scheme not in ("http", "https") or not u.hostname:
        return None
    host = u.hostname.lower().removeprefix("www.")
    path = u.path or ""
    if host in ("youtube.com", "m.youtube.com", "youtube-nocookie.com"):
        m = re.match(r"^/(?:embed|shorts|live)/([\w-]{6,})", path)
        if m:
            return "embed", "youtube", f"youtube:{m.group(1)}"
        if path == "/watch":
            v = re.search(r"(?:^|&)v=([\w-]{6,})", u.query)
            if v:
                return "embed", "youtube", f"youtube:{v.group(1)}"
    if host == "youtu.be":
        m = re.match(r"^/([\w-]{6,})", path)
        if m:
            return "embed", "youtube", f"youtube:{m.group(1)}"
    if host == "player.vimeo.com":
        m = re.match(r"^/video/(\d+)", path)
        if m:
            return "embed", "vimeo", f"vimeo:{m.group(1)}"
    if host == "vimeo.com":
        m = re.match(r"^/(?:channels/[\w-]+/|groups/[\w-]+/videos/)?(\d{5,})", path)
        if m:
            return "embed", "vimeo", f"vimeo:{m.group(1)}"
    if host in ("fast.wistia.net", "fast.wistia.com") or host.endswith(".wistia.com") or host == "wistia.com":
        m = re.search(r"/(?:embed/iframe|embed/medias|medias)/([a-z0-9]{6,})", path, re.I)
        if m:
            return "embed", "wistia", f"wistia:{m.group(1).lower()}"
    if _VIDEO_FILE_RE.search(path + ("?" if u.query else "")) or _VIDEO_FILE_RE.search(path):
        return "file", None, f"{host}{path}"
    return None


def _clean_title(text: str | None, limit: int = 120) -> str | None:
    t = re.sub(r"\s+", " ", text or "").strip()
    return t[:limit] if len(t) >= 3 and not _GENERIC_LINK_TEXT.match(t) else None


def _page_video_items(page: Selector, nodes: list[dict], url: str, into: list[VideoItem], seen: set[str]) -> None:
    """Every video this page itself publishes, with the title and thumbnail it printed: <video>/<source> tags, YouTube / Vimeo / Wistia embeds and watch links, JSON-LD VideoObject,
    og:video, and direct links to a video file. Never a search for a related video, never derived thumbnails, never downloaded."""
    def add(raw: str | None, method: str, conf: float, title: str | None = None, thumb: str | None = None) -> None:
        if not raw or len(into) >= _MAX_VIDEO_ITEMS:
            return
        raw = raw.strip()
        if raw.startswith("//"):
            raw = "https:" + raw
        full = urljoin(url, raw)
        found = classify_video_url(full)
        if not found:
            return
        kind, provider, key = found
        thumb_url = urljoin(url, thumb.strip()) if thumb and urlparse(urljoin(url, thumb.strip())).scheme in ("http", "https") else None
        if key in seen:
            had = next((v for v in into if (classify_video_url(v.url) or ("", None, ""))[2] == key), None)
            if had is not None:   # a later mention of the same video can add what the first one lacked
                had.title = had.title or _clean_title(title)
                had.thumbnail_url = had.thumbnail_url or thumb_url
            return
        seen.add(key)
        canonical = full.split("#")[0] if kind == "file" else full.split("#")[0]
        into.append(VideoItem(url=canonical, kind=kind, provider=provider, title=_clean_title(title), thumbnail_url=thumb_url, source_url=url, method=method, confidence=conf))

    for node in nodes:
        if "videoobject" in {k.lower() for k in _types(node)}:
            thumb = node.get("thumbnailUrl")
            thumb = _s(thumb[0] if isinstance(thumb, list) and thumb else thumb)
            add(_s(node.get("contentUrl")), "json-ld", 0.9, _s(node.get("name")), thumb)
            add(_s(node.get("embedUrl")), "json-ld", 0.9, _s(node.get("name")), thumb)
    for el in page.css("video"):
        poster = el.attrib.get("poster")
        title = el.attrib.get("title") or el.attrib.get("aria-label")
        src = el.attrib.get("src")
        if src:
            add(src, "video-tag", 0.85, title, poster)
        for srcel in el.css("source[src]"):
            add(srcel.attrib.get("src"), "video-tag", 0.85, title, poster)
    for el in page.css("iframe[src], iframe[data-src]"):
        add(el.attrib.get("src") or el.attrib.get("data-src"), "iframe", 0.85, el.attrib.get("title") or el.attrib.get("aria-label"))
    og_video = [m.attrib.get("content") for m in page.css('meta[property="og:video"], meta[property="og:video:url"], meta[property="og:video:secure_url"]')]
    og_image = next((m.attrib.get("content") for m in page.css('meta[property="og:image"]') if m.attrib.get("content")), None)
    og_title = next((m.attrib.get("content") for m in page.css('meta[property="og:title"]') if m.attrib.get("content")), None)
    for v in og_video:
        add(v, "og-video", 0.8, og_title, og_image)
    for a in page.css("a[href]"):
        href = (a.attrib.get("href") or "").strip()
        if href and not href.startswith(("#", "javascript:", "mailto:", "tel:")):
            add(href, "link", 0.6, a.attrib.get("title") or a.get_all_text(strip=True))


def _email_ok(addr: str) -> bool:
    tld = addr.rsplit(".", 1)[-1].lower()
    stitched = len(tld) > 24 or (bool(_CORE_TLD_PREFIX_RE.match(tld)) and tld not in _REAL_LONG_TLDS)
    return bool(_EMAIL_RE.match(addr)) and ".." not in addr and tld not in _FILE_TLDS and not stitched


def _digits(v: str) -> str:
    return re.sub(r"\D", "", v)


def _contact_points(page: Selector, url: str, profile: BusinessProfile, seen: set[str]) -> None:
    """Phone and email links (tel: / mailto:), the contact page link and contact forms of one page. The first phone and email found also fill profile.phone / profile.email
    when structured data gave none; every one is kept in profile.contact_points with its source. Only what the page prints: nothing is guessed from a name or domain."""
    host = (urlparse(url).hostname or "").lower().removeprefix("www.")
    points = profile.contact_points

    def add(kind: str, value: str, label: str | None, method: str, conf: float) -> None:
        key = f"{kind}:{_digits(value) if kind == 'phone' else value.lower()}"
        if key in seen or len(points) >= _MAX_CONTACT_POINTS:
            return
        seen.add(key)
        points.append(ContactPoint(kind=kind, value=value, label=_clean_title(label, 80), source_url=url, method=method, confidence=conf))

    for a in page.css("a[href]"):
        href = (a.attrib.get("href") or "").strip()
        low = href.lower()
        text = a.get_all_text(strip=True)
        if low.startswith("tel:"):
            num = re.sub(r"\s+", " ", href[4:].split(";")[0].split("?")[0]).strip().replace("%20", " ").replace("%2B", "+")
            if 7 <= len(_digits(num)) <= 15 and not re.search(r"[A-Za-z]", num):
                add("phone", num, text if _digits(text) != _digits(num) else None, "tel", 0.8)
        elif low.startswith("mailto:"):
            addr = href[7:].split("?")[0].strip().replace("%40", "@")
            if _email_ok(addr):
                add("email", addr.lower(), None, "mailto", 0.8)
        else:
            full = urljoin(url, href).split("#")[0].split("?")[0]
            u = urlparse(full)
            if u.scheme in ("http", "https") and (u.hostname or "").lower().removeprefix("www.") == host and _CONTACT_PATH_RE.match(u.path or "") and u.path.strip("/"):
                add("contact_page", full, text, "link", 0.7)
    for form in page.css("form"):
        kinds = {(i.attrib.get("type") or "text").lower() for i in form.css("input")}
        if "search" in kinds or "password" in kinds or not len(form.css("textarea")):
            continue   # a search box, a sign-in or a newsletter box is not a way to contact the business
        action = (form.attrib.get("action") or "").strip()
        target = urljoin(url, action) if action and not action.startswith(("#", "javascript:")) else url
        if urlparse(target).scheme in ("http", "https"):
            add("contact_form", target.split("#")[0], form.attrib.get("aria-label") or form.attrib.get("name"), "form", 0.6)


def _add_contact(profile: BusinessProfile, kind: str, value: str | None, label: str | None, url: str, method: str, conf: float,
                 loc: dict | None = None, ctype: str | None = None) -> None:
    """Add one published contact detail, or tie an already found identical one to its branch. A phone/email/address is the same detail however it is
    spelled (digits only for a phone, lower case for an email / address); the first source and method are kept. Nothing is derived."""
    value = re.sub(r"\s+", " ", value or "").strip()
    if not value or len(value) > 300:
        return
    norm = _digits(value) if kind == "phone" else value.lower()
    if kind == "phone" and not 7 <= len(norm) <= 15:
        return
    if kind == "email":
        value = value.removeprefix("mailto:").split("?")[0].strip()
        norm = value.lower()
        if not _email_ok(value):
            return
        value = norm
    lid, lname = (loc.get("location_id"), loc.get("name")) if loc else (None, None)
    for c in profile.contact_points:
        same = (_digits(c.value) if kind == "phone" else c.value.lower()) == norm
        if c.kind == kind and same and (c.location_id in (None, lid)):
            if lid and not c.location_id:
                c.location_id, c.location_name = lid, lname
            if ctype and not c.contact_type:
                c.contact_type = ctype
            return
    if len(profile.contact_points) >= _MAX_CONTACT_POINTS:
        return
    profile.contact_points.append(ContactPoint(kind=kind, value=value, label=_clean_title(label, 80), source_url=url, method=method, confidence=conf,
                                               location_id=lid, location_name=lname, contact_type=_s(ctype)))


def _ld_contacts(node: dict, kinds: set[str], url: str, profile: BusinessProfile, loc: dict | None) -> None:
    """Contact details of a schema.org Organization / LocalBusiness / ContactPoint node: its own telephone and email (tied to its branch when the node
    describes one), every `contactPoint`, its postal address and its opening-hours text. Published values only."""
    business = bool(kinds & _CONTACT_NODE_KINDS) or _is_business(node, kinds)
    if not business and "contactpoint" not in kinds:
        return
    name = _s(node.get("name"))
    if business:
        _add_contact(profile, "phone", _s(node.get("telephone")), None, url, "json-ld", 0.9, loc)
        _add_contact(profile, "email", _s(node.get("email")), None, url, "json-ld", 0.9, loc)
        addr, _city = _address(node.get("address"))
        _add_contact(profile, "address", addr, name if loc else None, url, "json-ld", 0.85, loc)
        hours = [h for h in (_s(x) for x in _as_list(node.get("openingHours"))) if h]
        if hours:
            _add_contact(profile, "hours", "; ".join(hours), None, url, "json-ld", 0.8, loc)
    points = [n for n in _as_list(node.get("contactPoint")) if isinstance(n, dict)]
    if "contactpoint" in kinds:
        points.append(node)
    for cp in points:
        ctype = _s(cp.get("contactType"))
        for tel in _as_list(cp.get("telephone")):
            _add_contact(profile, "phone", _s(tel), ctype, url, "json-ld", 0.85, loc, ctype)
        for mail in _as_list(cp.get("email")):
            _add_contact(profile, "email", _s(mail), ctype, url, "json-ld", 0.85, loc, ctype)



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
        loc = loc[0] if isinstance(loc, list) and loc else loc
        if isinstance(loc, dict):
            addr = loc.get("address")
            place = _s(loc.get("name")) or (_s(addr) if isinstance(addr, str) else _s(addr.get("streetAddress")) if isinstance(addr, dict) else None)
        else:
            place = _s(loc)
        link = _s(node.get("url"))
        link = urljoin(url, link) if link else None
        if link and urlparse(link).scheme not in ("http", "https"):
            link = None
        into.append(PublishedEvent(name=name[:160], start_date=(_s(node.get("startDate")) or "")[:60] or None, end_date=(_s(node.get("endDate")) or "")[:60] or None,
                                   location=place[:160] if place else None, url=link, source_url=url, method="json-ld", confidence=0.85))


def _published_extras(page: Selector, url: str, profile: Any, seen_faq: set[str], rating_candidates: list) -> None:
    """Microdata and clearly labelled visible text, after JSON-LD: pairs, events and the one published rating. Nothing computed."""
    for f in published_facts.faq_pairs(page, url):
        weaker = next((x for x in profile.faqs if x.question.lower() == f.question.lower() and x.source_url == url and x.confidence < f.confidence), None)
        if weaker is not None:  # the heading heuristic already caught it; microdata is the stronger statement of the same pair
            profile.faqs[profile.faqs.index(weaker)] = f
            continue
        if f.question.lower() not in seen_faq and len(profile.faqs) < published_facts.MAX_FAQS:
            seen_faq.add(f.question.lower())
            profile.faqs.append(f)
    for e in published_facts.event_items(page, url):
        if len(profile.events) < published_facts.MAX_EVENTS and not any(x.name == e.name and x.start_date == e.start_date for x in profile.events):
            profile.events.append(e)
    found = published_facts.rating_summary(page, url)
    if found is not None:
        rating_candidates.append(found)  # used only if no page's JSON-LD publishes one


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
            location_keys.add(_addr_key(text))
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
    rating_candidates: list = []
    special_seen: set[str] = set()
    json_ld_about: tuple[str, str] | None = None
    seen_hist: set[str] = set()
    seen_people: set[str] = set()
    seen_video: set[str] = set()
    seen_contact: set[str] = set()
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
        _page_video_items(page, nodes, url, profile.video_items, seen_video)
        _contact_points(page, url, profile, seen_contact)
        _published_extras(page, url, profile, seen_faq, rating_candidates)
        for node in nodes:
            kinds = _types(node)
            node_loc: dict | None = None
            if _is_business(node, kinds):
                addr, city = _address(node.get("address"))
                tel, mail = _s(node.get("telephone")), _s(node.get("email"))
                branch_only = "place" in kinds   # a Place under `location` is a branch, not the business itself
                if not branch_only:
                    if not profile.name and _s(node.get("name")):
                        profile.name, profile.name_source_url, profile.name_method = _s(node.get("name")), url, "json-ld"
                if not profile.category:
                    profile.category = _business_category(node, kinds)
                _specialties(node, url, profile.selling_points, special_seen)
                desc = _s(node.get("description"))
                if desc and len(desc) >= 30 and not json_ld_about:
                    json_ld_about = (desc[:600], url)
                if addr and not profile.address and not branch_only:
                    profile.address, profile.city = addr, city
                if tel and not profile.phone and not branch_only:
                    profile.phone = BusinessContact(value=tel, source_url=url, method="json-ld", confidence=0.9)
                if mail and not profile.email and not branch_only:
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
                    lk = _addr_key(addr)
                    parent = node.get("branchOf") or node.get("parentOrganization")
                    parent = _s(parent.get("name")) if isinstance(parent, dict) else _s(parent)
                    rec = _location_record(node, url, addr, city, parent)
                    node_loc = next((l for l in profile.locations if _addr_key(l.get("address")) == lk), None)
                    if node_loc is None and len(profile.locations) < 20:
                        location_keys.add(lk)
                        node_loc = {"location_id": f"loc_{len(location_keys)}", "name": None, "address": addr, "city": city, "phone": tel, "source_url": url, "method": "json-ld", "confidence": 0.85}
                        profile.locations.append(node_loc)
                    if node_loc is not None:
                        _merge_location(node_loc, rec)
                        if "place" not in kinds and mail and not node_loc.get("email"):
                            node_loc["email"] = mail.replace("mailto:", "")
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
                        image_url=_image(node.get("image"), url), source_url=url, confidence=0.9,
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
                    best = _num(rr.get("bestRating")) if isinstance(rr, dict) else None
                    auth = node.get("author") if isinstance(node.get("author"), dict) else {}
                    works = auth.get("worksFor")
                    publisher = node.get("publisher")
                    publisher = _s(publisher.get("name")) if isinstance(publisher, dict) else _s(publisher)
                    review_url = _s(node.get("url"))
                    platform = _review_platform(publisher, review_url, _s(node.get("isBasedOn")) if isinstance(node.get("isBasedOn"), str) else None)
                    profile.testimonials.append(Testimonial(
                        text=body, author=author, source_url=url, confidence=0.9, rating=rating, kind="review", date=_s(node.get("datePublished")), about=about,
                        author_role=_s(auth.get("jobTitle")), author_company=_s(works.get("name")) if isinstance(works, dict) else _s(works),
                        author_image=_image(auth.get("image"), url) if auth else None, best_rating=best,
                        published_by="third_party" if platform else None, source_name=publisher if platform else None, platform=platform))
            agg = node.get("aggregateRating")
            if isinstance(agg, dict) and profile.rating_summary is None:
                value = _num(agg.get("ratingValue"))
                count = _num(agg.get("reviewCount") if agg.get("reviewCount") is not None else agg.get("ratingCount"))
                if value is not None and 0 < value <= 100:
                    profile.rating_summary = RatingSummary(value=value, count=int(count) if count is not None and count >= 0 else None,
                                                           best=_num(agg.get("bestRating")), source_url=url)
            _ld_contacts(node, kinds, url, profile, node_loc)
            _json_ld_offers(node, kinds, url, seen_offer, profile.offers)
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
                    name=card["name"], price=card["price"], image_url=card["image"], description=card.get("description"),
                    source_url=url, confidence=0.6, amount=num.group(0).replace(",", "") if num else None,
                    item_url=card.get("link"), featured=card.get("featured")))
        for row in _service_list_rows(page, url):
            if row["name"].lower() not in seen_svc and len(profile.services) < _MAX_ITEMS:
                seen_svc.add(row["name"].lower())
                profile.services.append(ServiceCatalogItem(name=row["name"], description=row["description"], image_url=row["image"], item_url=row["link"],
                                                           source_url=url, confidence=0.6))
        _selling_points(page, url, seen_sell, profile.selling_points)
        _reasons(page, url, seen_sell, profile.selling_points)
        if url == next(iter(pages)) or re.search(r"about|history|story|who-we-are|team|company", urlparse(url).path, re.I):
            _history_facts(page, nodes, url, profile.history, seen_hist)
        _people(page, nodes, url, profile.people, seen_people)
        if profile.about_text is None and re.search(r"about|our-story|who-we-are|team", urlparse(url).path, re.I):
            about = _about_text(page)
            if about:
                profile.about_text, profile.about_source_url, profile.about_method = about, url, "page-text"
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
            key = _addr_key(text)
            if 8 <= len(text) <= 200 and re.search(r"\d", text) and key not in location_keys and len(profile.locations) < 20:
                location_keys.add(key)
                profile.locations.append({
                    "location_id": f"loc_{len(location_keys)}", "name": None, "address": text, "city": None,
                    "phone": None, "source_url": url, "method": "html-address", "confidence": 0.5,
                })
                head = el.css("h1, h2, h3, h4, strong, .name")   # a branch name printed in its own <address> block, or the heading just before it
                label = head[0].get_all_text(strip=True) if len(head) else None
                if not label and el.parent is not None:
                    prev = [h for h in el.parent.css("h2, h3, h4") if h.get_all_text(strip=True)]
                    label = prev[0].get_all_text(strip=True) if prev else None
                if label and 2 <= len(label) <= 80 and label.lower() != text.lower() and not re.search(r"\d{3,}", label):
                    profile.locations[-1]["name"] = label
                maps = [a.attrib.get("href", "") for a in el.css("a[href]") if re.search(r"(google\.[a-z.]+/maps|maps\.google|goo\.gl/maps|maps\.apple|openstreetmap|waze\.com)", a.attrib.get("href", ""), re.I)]
                if maps and urlparse(urljoin(url, maps[0])).scheme == "https":
                    profile.locations[-1]["map_url"] = urljoin(url, maps[0])
                mail_a = next((a for a in el.css("a[href^='mailto:']")), None)
                if mail_a is not None:
                    profile.locations[-1]["email"] = (mail_a.attrib.get("href") or "")[7:].split("?")[0].strip() or None
                tel_a = next((a for a in el.css("a[href^='tel:']")), None)
                if tel_a is not None:   # a phone printed inside the branch's own <address> block belongs to that branch
                    profile.locations[-1]["phone"] = re.sub(r"\s+", " ", (tel_a.attrib.get("href") or "")[4:].split(";")[0].split("?")[0]).strip() or None
                _add_contact(profile, "address", text, None, url, "html-address", 0.5, profile.locations[-1])
                if profile.locations[-1].get("phone"):
                    _add_contact(profile, "phone", profile.locations[-1]["phone"], None, url, "tel", 0.7, profile.locations[-1])
        for el in page.css("blockquote"):
            cls = (el.attrib.get("class", "") + " " + (el.parent.attrib.get("class", "") if el.parent else "")).lower()
            text = el.get_all_text(strip=True)
            if ("testimonial" in cls or "review" in cls or _in_testimonial_section(el)) and text and text not in seen_quote and len(profile.testimonials) < 20:
                author = _testimonial_author(el)
                if author and text.endswith(author):
                    text = text[: -len(author)].strip(" \n\t-–—~")  # the quote without the attribution line that follows it
                name, role, company = _split_attribution(author) if author else (None, None, None)
                extras = _testimonial_extras(el, url)
                platform = _review_platform(cls, el.attrib.get("cite"), el.attrib.get("data-source"))
                seen_quote.add(text)
                profile.testimonials.append(Testimonial(text=text, author=name or None, source_url=url, confidence=0.6 if author else 0.5,
                                                        author_role=role or extras.get("author_role"), author_company=company or extras.get("author_company"), author_image=extras.get("author_image"),
                                                        published_by="third_party" if platform else None, source_name=platform.capitalize() if platform else None, platform=platform))
        for el in page.css("[class*='case-study' i], [class*='success-story' i], [class*='customer-story' i]"):
            heading = el.css("h1, h2, h3, h4")
            para = el.css("p")
            title = heading[0].get_all_text(strip=True)[:120] if len(heading) else None
            body = para[0].get_all_text(strip=True)[:400] if len(para) else ""
            if len(body) >= 40 and body not in seen_quote and len(profile.testimonials) < 20:
                seen_quote.add(body)
                profile.testimonials.append(Testimonial(text=body, source_url=url, confidence=0.4, kind="success_story", about=title))
        for el in [*page.css("h1, h2, h3, p, li"), *page.css(_OFFER_BLOCK_SEL)]:
            text = re.sub(r"\s+", " ", el.get_all_text(separator=" ", strip=True))
            if 8 <= len(text) <= (200 if el.tag not in ("h1", "h2", "h3", "p", "li") else 140) and _OFFER_RE.search(text) and text not in seen_offer and len(profile.offers) < 20:
                seen_offer.add(text)
                terms = _offer_terms_nearby(el)
                start, end = _published_dates(text, terms)
                profile.offers.append(Offer(text=text, conditions=terms, valid_from=start, valid_until=end, **_discount_parts(text), **_offer_context(el, url),
                                            source_url=url, method="page-text", confidence=0.5))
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
            if not profile.name and meta('meta[property="og:site_name"]'):
                profile.name, profile.name_source_url, profile.name_method = meta('meta[property="og:site_name"]'), url, "opengraph"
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

    # A page's own tel: / mailto: link fills the main phone and email only when no structured data gave one (the first link found, in page order).
    if profile.phone is None:
        first = next((c for c in profile.contact_points if c.kind == "phone"), None)
        if first:
            profile.phone = BusinessContact(value=first.value, source_url=first.source_url, method="tel", confidence=first.confidence)
    if profile.email is None:
        first = next((c for c in profile.contact_points if c.kind == "email"), None)
        if first:
            profile.email = BusinessContact(value=first.value, source_url=first.source_url, method="mailto", confidence=first.confidence)
    for offer in profile.offers:
        if offer.season is None:
            offer.season = _season_of(offer.text)
        for key, value in _offer_detail(offer.text).items():
            if getattr(offer, key, None) is None:
                setattr(offer, key, value)
    if profile.about_text is None and json_ld_about:
        # What the business wrote about itself in its structured data beats the first paragraph of a page that happens to be first.
        profile.about_text, profile.about_source_url = json_ld_about
        profile.about_method = "json-ld"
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
            profile.about_method = ("meta-tag" if summary and profile.about_text == summary else "page-text") if profile.about_text else None
        except Exception:
            pass
    if brand_touched:
        profile.brand = brand
    profile.multi_location = len(profile.locations) > 1
    if profile.rating_summary is None and rating_candidates:
        profile.rating_summary = rating_candidates[0]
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
        for u in [p.image_url, *p.image_urls]:
            if _norm_img(u):
                index.setdefault(_norm_img(u), (p.name, "product"))
    for s in profile.services:
        for u in [s.image_url, *s.image_urls]:
            if _norm_img(u):
                index.setdefault(_norm_img(u), (s.name, "service"))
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
        for f in ("name", "name_source_url", "name_method", "category", "address", "city", "opening_hours", "selling_points", "about_text", "about_source_url", "about_method", "faqs", "events", "history", "people"):
            setattr(kept, f, getattr(profile, f))
    if "contact" in wanted:
        kept.phone, kept.email, kept.social_profiles = profile.phone, profile.email, profile.social_profiles
        kept.contact_points = profile.contact_points
    for name in ("products", "services", "testimonials", "offers", "ctas", "videos", "video_items"):
        if name in wanted or (name == "video_items" and "videos" in wanted):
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
