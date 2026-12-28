"""
Phase 26 signals: FAQs, published ratings/reviews, events, public team members, page headlines and industry hints.

Free and deterministic: JSON-LD, microdata, OpenGraph, semantic HTML and Scrapling selectors. No AI, no paid calls, no guessing.
Every row carries `source_url`, `method` and `confidence` (a heuristic, not a probability). A page without the markup gives nothing.

Privacy: team members are NAME + ROLE (+ a profile page URL the page itself links) only. Personal email/phone are never read.
Ratings are only what the site itself publishes; the rating's own publisher/author is kept as `source_name` when the markup names one.

Entry point: extract_site_signals({url: html}) -> {faqs, ratings, events, team_members, headlines, industry_hints}.
"""
from __future__ import annotations

import json
import re
from typing import Any, Iterable
from urllib.parse import urljoin, urlparse

from scrapling.parser import Selector

LIMITS = {"faqs": 30, "ratings": 20, "events": 30, "team_members": 40, "headlines": 20, "industry_hints": 15}

_TEXT = 400
_WS = re.compile(r"\s+")
_TAGS = re.compile(r"<[^>]*>")


# ── small helpers ────────────────────────────────────────────────────────────

def _clean(v: Any, limit: int = _TEXT) -> str:
    if v is None or isinstance(v, (dict, list, bool)):
        return ""
    text = _TAGS.sub(" ", str(v))
    text = re.sub(r"[\x00-\x1f\x7f]", " ", text)
    return _WS.sub(" ", text).strip()[:limit]


def _as_list(v: Any) -> list:
    if v is None:
        return []
    return v if isinstance(v, list) else [v]


def _types(node: dict) -> set[str]:
    return {str(t).rsplit("/", 1)[-1] for t in _as_list(node.get("@type")) if t}


def _walk(data: Any) -> Iterable[dict]:
    if isinstance(data, list):
        for x in data:
            yield from _walk(x)
    elif isinstance(data, dict):
        yield data
        for v in data.values():
            if isinstance(v, (dict, list)):
                yield from _walk(v)


def _ld_nodes(page: Selector) -> list[dict]:
    out: list[dict] = []
    for el in page.css('script[type="application/ld+json"]'):
        raw = (el.text or "").strip()
        if not raw:
            continue
        try:
            out.extend(_walk(json.loads(raw)))
        except (ValueError, TypeError):
            continue
    return out


def _num(v: Any) -> float | None:
    if isinstance(v, bool) or v is None:
        return None
    try:
        return float(str(v).replace(",", "").strip())
    except ValueError:
        return None


def _name_of(v: Any) -> str:
    """A schema.org value that is a string or an object with a name."""
    if isinstance(v, dict):
        return _clean(v.get("name"), 160)
    return _clean(v, 160)


def _attr(el: Any, name: str) -> str:
    return (el.attrib.get(name) or "").strip() if el is not None else ""


def _class_id(el: Any) -> str:
    return f"{_attr(el, 'class')} {_attr(el, 'id')}".lower()


def _text(el: Any, limit: int = _TEXT) -> str:
    return _clean(el.get_all_text(strip=True), limit) if el is not None else ""


def _prop(scope: Any, prop: str) -> str:
    """Value of the first itemprop inside a microdata scope (content/datetime/href attribute wins over text)."""
    for el in scope.css(f'[itemprop="{prop}"]'):
        for a in ("content", "datetime", "href", "src"):
            if _attr(el, a):
                return _clean(_attr(el, a), 300)
        t = _text(el, 300)
        if t:
            return t
    return ""


def _scopes(page: Selector, type_name: str) -> list[Any]:
    return list(page.css(f'[itemscope][itemtype$="/{type_name}"], [itemscope][itemtype$=":{type_name}"]'))


# ── 1. FAQs ──────────────────────────────────────────────────────────────────

def _heading_answer(h: Any) -> str:
    """Text of the siblings after a heading up to the next heading (paragraphs, lists, divs), capped."""
    parts: list[str] = []
    node = h.next
    hops = 0
    while node is not None and hops < 6:
        hops += 1
        if node.tag in ("h1", "h2", "h3", "h4", "h5", "h6", "hr"):
            break
        if node.tag in ("p", "div", "ul", "ol", "dl", "blockquote", "section"):
            t = _text(node, 400)
            if t:
                parts.append(t)
        if sum(len(x) for x in parts) >= 400:
            break
        node = node.next
    return _clean(" ".join(parts), 400)


def faqs_from_page(page: Selector, url: str) -> list[dict]:
    out: list[dict] = []
    # JSON-LD FAQPage / Question nodes (also catches Questions nested in QAPage and mainEntity lists).
    for node in _ld_nodes(page):
        if "Question" in _types(node):
            q = _clean(node.get("name"), 200)
            ans = node.get("acceptedAnswer")
            ans = ans[0] if isinstance(ans, list) and ans else ans
            a = _clean(ans.get("text") if isinstance(ans, dict) else "", 400)
            if q:
                out.append({"question": q, "answer": a or None, "source_url": url, "method": "json-ld", "confidence": 0.95})
    # Microdata Question.
    for scope in _scopes(page, "Question"):
        q = _prop(scope, "name")
        a = ""
        for ans in scope.css('[itemprop="acceptedAnswer"]'):
            a = _prop(ans, "text") or _text(ans, 400)
            break
        if q:
            out.append({"question": q[:200], "answer": a or None, "source_url": url, "method": "microdata", "confidence": 0.9})
    # <details><summary>Question?</summary>answer</details>
    for det in page.css("details"):
        sums = det.css("summary")
        if not len(sums):
            continue
        q = _text(sums[0], 200)
        if not q:
            continue
        full = _text(det, 800)
        a = _clean(full[len(q):] if full.startswith(q) else full.replace(q, "", 1), 400)
        if not a:
            continue  # an expander with no answer is not an FAQ
        if q.endswith("?") or "faq" in _class_id(det.parent) or "faq" in _class_id(det) or "accordion" in _class_id(det.parent):
            out.append({"question": q, "answer": a, "source_url": url, "method": "details-summary", "confidence": 0.75})
    # Headings that are questions, answered by the text that follows them.
    for h in page.css("h2, h3, h4, h5"):
        q = _text(h, 200)
        if 8 <= len(q) <= 200 and q.endswith("?"):
            a = _heading_answer(h)
            if a:
                out.append({"question": q, "answer": a, "source_url": url, "method": "question-heading", "confidence": 0.5})
    return out


# ── 2. Published ratings / reviews ───────────────────────────────────────────

def _rating_row(node: dict, kind: str, url: str, method: str, confidence: float, item_name: str, item_type: str) -> dict | None:
    value = _num(node.get("ratingValue"))
    if value is None:
        return None
    best = _num(node.get("bestRating")) or 5.0
    if value < 0 or value > best:
        return None  # a value outside its own scale is not a rating
    row = {
        "kind": kind, "rating_value": value, "best_rating": best, "worst_rating": _num(node.get("worstRating")),
        "review_count": None, "rating_count": None, "item_name": item_name or None, "item_type": item_type or None,
        "source_url": url, "method": method, "confidence": confidence, "published_by": "site",
    }
    rc, nc = _num(node.get("reviewCount")), _num(node.get("ratingCount"))
    row["review_count"] = int(rc) if rc is not None else None
    row["rating_count"] = int(nc) if nc is not None else None
    return row


def ratings_from_page(page: Selector, url: str) -> list[dict]:
    out: list[dict] = []
    for node in _ld_nodes(page):
        kinds = _types(node)
        agg = node.get("aggregateRating")
        for a in _as_list(agg):
            if isinstance(a, dict):
                row = _rating_row(a, "aggregate", url, "json-ld", 0.9, _clean(node.get("name"), 120), next(iter(sorted(kinds)), ""))
                if row and (row["review_count"] or row["rating_count"]):
                    out.append(row)
        if "AggregateRating" in kinds and node is not agg:
            row = _rating_row(node, "aggregate", url, "json-ld", 0.85, _name_of(node.get("itemReviewed")), "AggregateRating")
            if row and (row["review_count"] or row["rating_count"]):
                out.append(row)
        if "Review" in kinds:
            rr = node.get("reviewRating")
            rr = rr[0] if isinstance(rr, list) and rr else rr
            if isinstance(rr, dict):
                row = _rating_row(rr, "review", url, "json-ld", 0.85, _name_of(node.get("itemReviewed")) or _clean(node.get("name"), 120), "Review")
                if row:
                    row["author"] = _name_of(node.get("author")) or None
                    row["text"] = _clean(node.get("reviewBody"), 300) or None
                    row["date"] = _clean(node.get("datePublished"), 40) or None
                    row["source_name"] = _name_of(node.get("publisher")) or None
                    out.append(row)
    for scope in _scopes(page, "AggregateRating"):
        row = _rating_row(
            {"ratingValue": _prop(scope, "ratingValue"), "bestRating": _prop(scope, "bestRating"), "worstRating": _prop(scope, "worstRating"),
             "reviewCount": _prop(scope, "reviewCount"), "ratingCount": _prop(scope, "ratingCount")},
            "aggregate", url, "microdata", 0.85, _prop(scope, "itemReviewed") or "", "AggregateRating")
        if row and (row["review_count"] or row["rating_count"]):
            out.append(row)
    return out


# ── 3. Events ────────────────────────────────────────────────────────────────

_EVENT_TYPES = {
    "Event", "BusinessEvent", "ChildrensEvent", "ComedyEvent", "CourseInstance", "DanceEvent", "DeliveryEvent", "EducationEvent",
    "EventSeries", "ExhibitionEvent", "Festival", "FoodEvent", "Hackathon", "LiteraryEvent", "MusicEvent", "PublicationEvent",
    "SaleEvent", "ScreeningEvent", "SocialEvent", "SportsEvent", "TheaterEvent", "VisualArtsEvent",
}


def _place(v: Any) -> str:
    v = v[0] if isinstance(v, list) and v else v
    if isinstance(v, dict):
        name = _clean(v.get("name"), 120)
        addr = v.get("address")
        if isinstance(addr, dict):
            addr = ", ".join(_clean(addr.get(k), 80) for k in ("streetAddress", "addressLocality", "addressRegion") if _clean(addr.get(k), 80))
        addr = _clean(addr, 160)
        return ", ".join(x for x in (name, addr) if x)
    return _clean(v, 160)


def events_from_page(page: Selector, url: str) -> list[dict]:
    out: list[dict] = []
    for node in _ld_nodes(page):
        if _types(node) & _EVENT_TYPES:
            name = _clean(node.get("name"), 160)
            if not name:
                continue
            link = _clean(node.get("url"), 300)
            out.append({
                "name": name, "start_date": _clean(node.get("startDate"), 40) or None, "end_date": _clean(node.get("endDate"), 40) or None,
                "location": _place(node.get("location")) or None, "url": urljoin(url, link) if link else None,
                "description": _clean(node.get("description"), 300) or None,
                "status": _clean(node.get("eventStatus"), 80).rsplit("/", 1)[-1] or None,
                "source_url": url, "method": "json-ld", "confidence": 0.9,
            })
    for t in _EVENT_TYPES:
        for scope in _scopes(page, t):
            name = _prop(scope, "name")
            if not name:
                continue
            link = _prop(scope, "url")
            out.append({
                "name": name[:160], "start_date": _prop(scope, "startDate") or None, "end_date": _prop(scope, "endDate") or None,
                "location": _prop(scope, "location") or None, "url": urljoin(url, link) if link else None,
                "description": _prop(scope, "description")[:300] or None, "status": None,
                "source_url": url, "method": "microdata", "confidence": 0.85,
            })
    return out


# ── 4. Public team members ───────────────────────────────────────────────────

_PERSON_KEYS = ("employee", "employees", "member", "members", "founder", "founders", "alumni", "staff")
_TEAM_CONTAINER = re.compile(r"\b(team|staff|our-people|people|leadership|founders?|meet-the|management|crew|doctors|therapists|stylists|instructors)\b", re.I)
_MEMBER_CARD = re.compile(r"(member|person|people|staff|profile|bio|employee|card|team-item|team__|teammate)", re.I)
_ROLE_CLASS = re.compile(r"(role|title|position|job|designation|subtitle|occupation|speciality|specialty)", re.I)
_NAME_RE = re.compile(r"^(?:(?:Dr|Mr|Mrs|Ms|Prof)\.?\s+)?[A-Z][A-Za-z'’.\-]+(?:\s+(?:[A-Z][A-Za-z'’.\-]+|de|van|von|da|di|del|la|bin|al|mc)){1,3}(?:,\s?[A-Z][A-Za-z.]{1,6})?$")


def _person_row(node: dict, url: str, method: str, confidence: float) -> dict | None:
    name = _clean(node.get("name"), 120)
    if not name and (node.get("givenName") or node.get("familyName")):
        name = _clean(f"{node.get('givenName', '')} {node.get('familyName', '')}", 120)
    if not name:
        return None
    role = _clean(node.get("jobTitle") or node.get("roleName") or node.get("role"), 120)
    link = node.get("url")
    link = _clean(link, 300) if isinstance(link, str) else ""
    return {"name": name, "role": role or None, "profile_url": urljoin(url, link) if link else None,
            "source_url": url, "method": method, "confidence": confidence}


def team_from_page(page: Selector, url: str) -> list[dict]:
    out: list[dict] = []
    # JSON-LD: people attached to an organisation as employees/members/founders, plus standalone Person nodes that state a job title.
    # A Person that is only a Review/Article author is NOT a team member and is skipped.
    nodes = _ld_nodes(page)
    attached: list[dict] = []
    for node in nodes:
        for key in _PERSON_KEYS:
            for p in _as_list(node.get(key)):
                if isinstance(p, dict) and (_types(p) & {"Person"} or not p.get("@type")):
                    attached.append(p)
    attached_ids = {id(p) for p in attached}
    for node in nodes:
        if "Person" in _types(node) and (id(node) in attached_ids or _clean(node.get("jobTitle"), 120)):
            row = _person_row(node, url, "json-ld", 0.9 if node.get("jobTitle") else 0.8)
            if row:
                out.append(row)
    for p in attached:
        if id(p) not in {id(n) for n in nodes if "Person" in _types(n)}:
            row = _person_row(p, url, "json-ld", 0.8)
            if row:
                out.append(row)
    # Microdata Person.
    for scope in _scopes(page, "Person"):
        name = _prop(scope, "name")
        role = _prop(scope, "jobTitle")
        if name and role:
            link = _prop(scope, "url")
            out.append({"name": name[:120], "role": role[:120], "profile_url": urljoin(url, link) if link else None,
                        "source_url": url, "method": "microdata", "confidence": 0.85})
    # Team-section markup: a container that names itself a team, with member cards inside it.
    for box in page.css("section, div, ul, article"):
        if not _TEAM_CONTAINER.search(_class_id(box)):
            continue
        cards = [c for c in box.children if c.tag in ("div", "li", "article", "figure") and (_MEMBER_CARD.search(_class_id(c)) or len(c.children) <= 6)]
        if len(cards) < 2:
            continue  # one lone card is not evidence of a team section
        for card in cards[:30]:
            heads = card.css("h2, h3, h4, h5, h6, [itemprop='name'], .name, [class*='name']")
            name = _text(heads[0], 120) if len(heads) else ""
            if not name or not _NAME_RE.match(name):
                continue
            role = ""
            for el in card.css("*"):
                if el.tag in ("p", "span", "div", "h4", "h5", "h6", "small", "em") and _ROLE_CLASS.search(_class_id(el)):
                    role = _text(el, 120)
                    if role and role != name:
                        break
                    role = ""
            confidence = 0.65
            if not role:
                for el in card.css("p, small, span, em, h5, h6"):
                    t = _text(el, 120)
                    if t and t != name and len(t) <= 60 and not re.search(r"[.!?@]|\d{3}", t):
                        role, confidence = t, 0.45
                        break
            if _attr(card, "id") and not role:
                continue
            link = None
            for a in card.css("a[href]"):
                href = _attr(a, "href")
                if href and not href.lower().startswith(("mailto:", "tel:", "javascript:")):
                    link = urljoin(url, href)
                    break
            out.append({"name": name, "role": role or None, "profile_url": link, "source_url": url, "method": "team-section", "confidence": confidence})
    return out


# ── 5. Headline / hero ───────────────────────────────────────────────────────

_HERO = re.compile(r"\b(hero|banner|jumbotron|masthead|splash|intro-section|page-header)\b", re.I)


def headlines_from_page(page: Selector, url: str) -> list[dict]:
    out: list[dict] = []
    for h in list(page.css("h1"))[:3]:
        t = _text(h, 200)
        if t:
            out.append({"text": t, "subtext": None, "kind": "h1", "source_url": url, "method": "html-h1", "confidence": 0.8})
    for box in page.css("section, div, header"):
        if not _HERO.search(_class_id(box)):
            continue
        heads = box.css("h1, h2, h3")
        if not len(heads):
            continue
        t = _text(heads[0], 200)
        if not t:
            continue
        sub = ""
        for p in box.css("p"):
            sub = _text(p, 240)
            if sub and sub != t:
                break
            sub = ""
        if not any(r["text"] == t for r in out):
            out.append({"text": t, "subtext": sub or None, "kind": "hero", "source_url": url, "method": "hero-section", "confidence": 0.7})
        else:
            for r in out:
                if r["text"] == t and sub and not r["subtext"]:
                    r["subtext"] = sub
        break
    return out


# ── 6. Industry / category hints ─────────────────────────────────────────────

# Types that say what a node IS structurally, not what industry the business is in.
_GENERIC_TYPES = {
    "Organization", "Corporation", "LocalBusiness", "Thing", "WebSite", "WebPage", "WebPageElement", "CollectionPage", "AboutPage", "ContactPage",
    "FAQPage", "BreadcrumbList", "ListItem", "ItemList", "ImageObject", "VideoObject", "PostalAddress", "GeoCoordinates", "Person", "Product",
    "Offer", "AggregateOffer", "Review", "AggregateRating", "Rating", "Question", "Answer", "SearchAction", "ReadAction", "EntryPoint",
    "ContactPoint", "OpeningHoursSpecification", "Place", "Article", "BlogPosting", "NewsArticle", "SiteNavigationElement", "SearchResultsPage",
    "Service", "Brand", "PropertyValue", "QuantitativeValue", "MonetaryAmount", "Event", "JobPosting", "Menu", "MenuItem", "MenuSection",
    "ProfilePage", "CreativeWork", "Blog", "Language", "Country", "City", "State", "AdministrativeArea", "Duration", "Comment", "Action",
}
_CAMEL = re.compile(r"(?<=[a-z0-9])(?=[A-Z])")


def _label(t: str) -> str:
    return _CAMEL.sub(" ", t)


def industry_from_page(page: Selector, url: str) -> list[dict]:
    out: list[dict] = []

    def add(value: str, kind: str, method: str, confidence: float, label: str | None = None) -> None:
        value = _clean(value, 120)
        if value:
            out.append({"value": value, "label": label or value, "kind": kind, "source_url": url, "method": method, "confidence": confidence})

    for node in _ld_nodes(page):
        for t in sorted(_types(node) - _GENERIC_TYPES):
            if t.endswith(("Event", "Action", "Object", "Specification", "Page", "Element", "Posting", "Offer")):
                continue
            add(t, "schema-type", "json-ld", 0.9, _label(t))
        if _types(node) & {"Organization", "LocalBusiness", "Corporation"} or any(t.endswith("Business") or t.endswith("Store") for t in _types(node)):
            for key in ("additionalType", "category", "knowsAbout", "naics", "isicV4"):
                for v in _as_list(node.get(key)):
                    s = _name_of(v)
                    if s:
                        add(s.rsplit("/", 1)[-1] if s.startswith("http") else s, {"naics": "naics", "isicV4": "isic"}.get(key, key), "json-ld", 0.8)
    for scope in page.css("[itemscope][itemtype]"):
        t = _attr(scope, "itemtype").rstrip("/").rsplit("/", 1)[-1]
        if t and t not in _GENERIC_TYPES and not t.endswith(("Event", "Action", "Object", "Specification", "Page", "Element", "Posting", "Offer", "Rating")):
            add(t, "schema-type", "microdata", 0.8, _label(t))

    def meta(sel: str) -> str:
        els = page.css(sel)
        return _clean(_attr(els[0], "content"), 120) if len(els) else ""

    og_type = meta('meta[property="og:type"]')
    if og_type and og_type.lower() not in ("website", "article", "product", "profile", "video.other", "music.song", "blog", "object") and "." in og_type:
        add(og_type, "og-type", "opengraph", 0.7)
    section = meta('meta[property="article:section"]')
    if section:
        add(section, "og-section", "opengraph", 0.5)
    for name in ("category", "classification"):
        v = meta(f'meta[name="{name}"]')
        if v:
            add(v, "meta-category", "meta-tag", 0.6)
    return out


# ── Merge across pages ───────────────────────────────────────────────────────

def _key(field: str, item: dict) -> str:
    if field == "faqs":
        return item["question"].lower()
    if field == "ratings":
        return "|".join(str(item.get(k)) for k in ("kind", "rating_value", "review_count", "rating_count", "author", "item_name")).lower()
    if field == "events":
        return f"{item['name']}|{item.get('start_date')}".lower()
    if field == "team_members":
        return item["name"].lower()
    if field == "headlines":
        return item["text"].lower()
    return f"{item['value']}|{item['kind']}".lower()


def merge_rows(field: str, *groups: list[dict]) -> list[dict]:
    """Union of rows, one per key; when two rows share a key the higher-confidence one wins. Capped per field."""
    best: dict[str, dict] = {}
    order: list[str] = []
    for rows in groups:
        for row in rows:
            k = _key(field, row)
            if not k:
                continue
            if k not in best:
                best[k] = row
                order.append(k)
            elif (row.get("confidence") or 0) > (best[k].get("confidence") or 0):
                best[k] = row
    return [best[k] for k in order][: LIMITS[field]]


def extract_site_signals(pages: dict[str, str]) -> dict[str, list[dict]]:
    """Signals of every fetched page ({url: html}). One bad page never stops the others."""
    fns = {
        "faqs": faqs_from_page, "ratings": ratings_from_page, "events": events_from_page, "team_members": team_from_page,
        "headlines": headlines_from_page, "industry_hints": industry_from_page,
    }
    collected: dict[str, list[dict]] = {k: [] for k in fns}
    for url, html in pages.items():
        if not html:
            continue
        try:
            page = Selector(html, url=url)
        except Exception:
            continue
        for field, fn in fns.items():
            try:
                collected[field].extend(fn(page, url))
            except Exception:
                continue
    return {field: merge_rows(field, rows) for field, rows in collected.items()}
