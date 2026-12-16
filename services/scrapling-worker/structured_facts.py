"""
Structured signals the shared business profile does not carry: FAQs, job postings, menu items, property listings and credentials.

Only what a page's OWN schema.org JSON-LD says is used, each item tied to the page it came from. A page without structured data gives nothing here:
nothing is guessed from the visible text.
"""

from __future__ import annotations

import json
import re
from typing import Any, Optional

TEXT_LIMIT = 400
_JSONLD = re.compile(r'<script[^>]+type=["\']application/ld\+json["\'][^>]*>(.*?)</script>', re.I | re.S)


def _clean(value: Any, limit: int = TEXT_LIMIT) -> str:
    text = re.sub(r"<[^>]*>", " ", str(value or ""))
    text = re.sub(r"[\x00-\x1f\x7f]", " ", text)
    return re.sub(r"\s+", " ", text).strip()[:limit]


def _types(node: dict) -> set[str]:
    t = node.get("@type")
    return {str(x) for x in (t if isinstance(t, list) else [t])} if t else set()


def _walk(data: Any):
    if isinstance(data, list):
        for x in data:
            yield from _walk(x)
    elif isinstance(data, dict):
        yield data
        for v in data.values():
            if isinstance(v, (dict, list)):
                yield from _walk(v)


def _price(node: dict) -> Optional[str]:
    offers = node.get("offers")
    if isinstance(offers, list):
        offers = offers[0] if offers else None
    if isinstance(offers, dict) and offers.get("price"):
        return _clean(f"{offers.get('priceCurrency', '')} {offers['price']}".strip(), 60)
    return None


def page_facts(html: str, page_url: str) -> dict[str, list]:
    """The five signal lists found on ONE page. Pure; safe to call on any HTML."""
    out: dict[str, list] = {"faqs": [], "jobs": [], "menu_items": [], "listings": [], "credentials": []}
    for raw in _JSONLD.findall(html or ""):
        try:
            data = json.loads(raw)
        except Exception:
            continue
        for node in _walk(data):
            kinds = _types(node)
            name = _clean(node.get("name"), 160)
            if "Question" in kinds and name:
                ans = node.get("acceptedAnswer")
                out["faqs"].append({"question": _clean(node.get("name"), 200), "answer": _clean(ans.get("text") if isinstance(ans, dict) else "", 400) or None, "source_url": page_url, "method": "json-ld", "confidence": 0.95})
            if "JobPosting" in kinds and (node.get("title") or name):
                out["jobs"].append({"title": _clean(node.get("title") or name, 160), "posted": _clean(node.get("datePosted"), 40) or None, "source_url": page_url})
            if "MenuItem" in kinds and name:
                out["menu_items"].append({"name": name, "description": _clean(node.get("description"), TEXT_LIMIT) or None, "price": _price(node), "source_url": page_url})
            if "RealEstateListing" in kinds and name:
                out["listings"].append({"name": name, "price": _price(node), "source_url": page_url})
            for key, kind in (("award", "award"), ("hasCredential", "credential"), ("memberOf", "membership")):
                raw = node.get(key)
                # A page can publish anything here (a number, true, null): only a string, an object or a list of them is read; the rest is skipped, never an error.
                for item in ([raw] if isinstance(raw, (str, dict)) else raw if isinstance(raw, list) else []):
                    if not isinstance(item, (str, dict)):
                        continue  # a number or true inside the list is not a name
                    text = _clean(item.get("name") if isinstance(item, dict) else item, 160)
                    if text:
                        out["credentials"].append({"kind": kind, "text": text, "source_url": page_url})
            rating = node.get("aggregateRating")
            if isinstance(rating, dict) and rating.get("ratingValue") and (rating.get("reviewCount") or rating.get("ratingCount")):
                text = _clean(f"{rating['ratingValue']} out of {rating.get('bestRating') or 5} from {rating.get('reviewCount') or rating.get('ratingCount')} reviews, as published on the page", 160)
                out["credentials"].append({"kind": "rating", "text": text, "source_url": page_url})
    return out


def structured_facts(pages: dict[str, str]) -> dict[str, list]:
    """Merge the signals of every page fetched (url -> html). Duplicates (same question, title, name or text) appear once; lists are capped."""
    limits = {"faqs": 20, "jobs": 20, "menu_items": 40, "listings": 20, "credentials": 20}
    merged: dict[str, list] = {k: [] for k in limits}
    seen: dict[str, set] = {k: set() for k in limits}
    for url, html in pages.items():
        for field, rows in page_facts(html, url).items():
            for item in rows:
                key = str(item.get("question") or item.get("title") or item.get("name") or item.get("text") or "").lower()
                if key and key not in seen[field] and len(merged[field]) < limits[field]:
                    seen[field].add(key)
                    merged[field].append(item)
    return merged
