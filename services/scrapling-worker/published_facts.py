"""Questions, events and ratings a page publishes beyond JSON-LD: schema.org microdata, then clearly labelled visible text.

Free-first and conservative: nothing here invents, computes or averages a value. A rating is only taken from an
AggregateRating block or from text that says outright it is a rating (for example "Rated 4.8 out of 5 from 120 reviews").
Every item keeps the page it came from, and every list and string is capped."""
from __future__ import annotations

import re
from typing import Any, Optional
from urllib.parse import urljoin, urlparse

from scrapling.parser import Selector

from schemas import FaqItem, PublishedEvent, RatingSummary

MAX_FAQS = 30
MAX_EVENTS = 20
_SPACE = re.compile(r"\s+")


def _clean(text: Any, limit: int) -> Optional[str]:
    if not isinstance(text, str):
        return None
    text = _SPACE.sub(" ", text).strip()
    return text[:limit] if text else None


def _text(el: Any) -> str:
    try:
        return _SPACE.sub(" ", el.get_all_text(strip=True) or "").strip()
    except Exception:
        return ""


def _prop(scope: Any, name: str) -> Any:
    """The first element inside `scope` carrying itemprop=`name`, or None."""
    found = scope.css(f'[itemprop~="{name}"]')
    return found[0] if found else None


def _prop_value(scope: Any, name: str) -> Optional[str]:
    """What microdata publishes for a property: content/datetime/href/src attribute first, else the visible text."""
    el = _prop(scope, name)
    if el is None:
        return None
    for attr in ("content", "datetime", "href", "src"):
        v = el.attrib.get(attr)
        if v and v.strip():
            return v.strip()
    return _text(el) or None


def _http(url: Optional[str], base: str) -> Optional[str]:
    if not url:
        return None
    absolute = urljoin(base, url.strip())
    return absolute[:500] if urlparse(absolute).scheme in ("http", "https") else None


# ── FAQ ─────────────────────────────────────────────────────────────────────

def faq_pairs(page: Selector, url: str) -> list[FaqItem]:
    """Microdata Question/Answer pairs, then pairs marked by a faq-class question and answer. Confidence stays below JSON-LD."""
    out: list[FaqItem] = []
    for q in page.css('[itemtype*="schema.org/Question"]'):
        name = _clean(_text(_prop(q, "name")) if _prop(q, "name") is not None else None, 200)
        ans = _prop(q, "acceptedAnswer") or _prop(q, "suggestedAnswer")
        answer_el = (_prop(ans, "text") if ans is not None else None) or ans
        answer = _clean(_text(answer_el), 800) if answer_el is not None else None
        if name and answer:
            out.append(FaqItem(question=name, answer=answer, source_url=url, method="microdata", confidence=0.85))
    for q in page.css('[class*="faq" i] [class*="question" i], [class*="accordion" i] [class*="question" i]'):
        question = _clean(_text(q), 200)
        nxt = q.next
        if not question or not question.endswith("?") or nxt is None:
            continue
        answer = _clean(_text(nxt), 800)
        if answer:
            out.append(FaqItem(question=question, answer=answer, source_url=url, method="page-markup", confidence=0.55))
    return out


# ── Events ──────────────────────────────────────────────────────────────────

_EVENT_BOX = '[class*="event" i], [id*="event" i]'


def _place(scope: Any) -> Optional[str]:
    loc = _prop(scope, "location")
    if loc is None:
        return None
    named = _prop(loc, "name")
    if named is not None and _text(named):
        return _clean(_text(named), 160)
    return _clean(_text(loc), 160)


def event_items(page: Selector, url: str) -> list[PublishedEvent]:
    """Microdata Event blocks, then list items / articles inside an events section that show a <time datetime> and a heading or link.
    Dates stay exactly as published; a place is only kept when the markup names one."""
    out: list[PublishedEvent] = []
    for ev in page.css('[itemtype*="schema.org/Event"]'):
        name = _clean(_prop_value(ev, "name"), 160)
        if not name:
            continue
        out.append(PublishedEvent(name=name, start_date=_clean(_prop_value(ev, "startDate"), 60), end_date=_clean(_prop_value(ev, "endDate"), 60),
                                  location=_place(ev), url=_http(_prop_value(ev, "url"), url), source_url=url, method="microdata", confidence=0.8))
    for box in page.css(_EVENT_BOX):
        for item in box.css("li, article"):
            times = item.css("time[datetime]")
            titles = item.css("h2, h3, h4, h5, a")
            if not times or not titles:
                continue
            name = _clean(_text(titles[0]), 160)
            if not name or len(name) < 3:
                continue
            venue = item.css('[class*="venue" i], [class*="location" i]')
            link = item.css("a[href]")
            out.append(PublishedEvent(name=name, start_date=_clean(times[0].attrib.get("datetime"), 60), end_date=None,
                                      location=_clean(_text(venue[0]), 160) if venue else None,
                                      url=_http(link[0].attrib.get("href"), url) if link else None, source_url=url, method="page-markup", confidence=0.5))
    return out


# ── Ratings ─────────────────────────────────────────────────────────────────

_NUM = r"(\d(?:[.,]\d{1,2})?)"
_COUNT = r"(\d[\d,]*)\s*(?:customer |verified |google )?(?:reviews?|ratings?)"
_LABELLED = (
    # "Rated 4.8 out of 5 based on 120 reviews" (the count is optional)
    re.compile(r"\brated\s+" + _NUM + r"\s*(?:/|out of)\s*(\d{1,3})(?:\D{0,25}?" + _COUNT + r")?", re.I),
    # "4.8/5 (120 reviews)", "4.8 out of 5 stars - 120 reviews"
    re.compile(r"\b" + _NUM + r"\s*(?:/|out of)\s*(\d{1,3})\s*(?:stars?)?\D{0,25}?" + _COUNT, re.I),
    # "4.8 stars from 120 reviews": the scale is not stated
    re.compile(r"\b" + _NUM + r"\s*stars?\s*(?:average )?(?:rating )?(?:from|based on|\()\s*" + _COUNT, re.I),
)


def _number(raw: Optional[str]) -> Optional[float]:
    if raw is None:
        return None
    try:
        return float(raw.replace(",", "."))
    except ValueError:
        return None


def _count(raw: Optional[str]) -> Optional[int]:
    if not raw:
        return None
    digits = raw.replace(",", "")
    return int(digits) if digits.isdigit() and int(digits) < 10_000_000 else None


def _valid(value: Optional[float], best: Optional[float]) -> bool:
    return value is not None and value > 0 and (best is None or (best > 0 and value <= best)) and (best or 5) <= 100


def rating_summary(page: Selector, url: str) -> Optional[RatingSummary]:
    """A rating the page publishes: an AggregateRating microdata block, else a visible sentence that labels itself as a rating.
    The value is copied as written; it is never averaged from reviews and a count is only kept when the page states it."""
    for agg in page.css('[itemtype*="schema.org/AggregateRating"]'):
        value = _number(_prop_value(agg, "ratingValue"))
        best = _number(_prop_value(agg, "bestRating"))
        count = _count(_prop_value(agg, "reviewCount") or _prop_value(agg, "ratingCount"))
        if _valid(value, best):
            return RatingSummary(value=value, count=count, best=best, source_url=url, method="microdata")
    for el in page.css('[class*="rating" i], [class*="review" i], [class*="stars" i], [aria-label*="rating" i]'):
        label = _text(el) or el.attrib.get("aria-label", "")
        if not label or len(label) > 160:
            continue
        for pattern in _LABELLED:
            m = pattern.search(label)
            if not m:
                continue
            groups = m.groups()
            if len(groups) == 3:
                value, best, count = _number(groups[0]), _number(groups[1]), _count(groups[2])
            else:  # "<value> stars from <count> reviews": the scale is not stated, so it is left empty
                value, best, count = _number(groups[0]), None, _count(groups[1])
            if _valid(value, best):
                return RatingSummary(value=value, count=count, best=best, source_url=url, method="page-text")
    return None
