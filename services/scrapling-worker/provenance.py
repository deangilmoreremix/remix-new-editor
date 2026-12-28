"""Which facts were read straight off the site and which were worked out by a rule (VO-05).

Every fact the worker returns already carries its `source_url`. This module adds the second half of the question: was the fact
`extracted` (the site published it as structured data, a meta tag, a link, a heading, a price field: its words are the site's own)
or `inferred` (a rule decided that a stretch of ordinary text, a class name or a layout means something: a guarantee, a team card,
a call to action, a picture's category)? It only labels; it never adds, changes or drops a fact, and a section with no facts says
`none` rather than guessing.

`annotate(profile, assets)` sets `basis` on every fact row and fills `profile.provenance`, a per-section summary keyed by the
business discovery categories (business_name, description, logos, brand_colors, products, product_images, product_prices,
services, service_images, people, locations, videos, offers, testimonials, contact, headlines, ctas, booking_purchase_links,
other_assets).
"""

from __future__ import annotations

from typing import Any, Iterable

# Read from the site's own markup or fields, verbatim.
EXTRACTED_METHODS = frozenset({
    "json-ld", "microdata", "opengraph", "meta-tag", "mailto", "tel", "html-h1", "video-tag", "iframe", "og-video", "link", "form",
    "html-address", "obfuscated-decoded", "anchor-text", "details-summary", "shopify_products_json", "css", "brand-css",
})
# A rule interpreted unstructured text or layout.
INFERRED_METHODS = frozenset({
    "page-text", "text", "tracked-element", "team-section", "question-heading", "hero-section", "cta-class", "booking-platform", "page-markup",
})
# Rows with no `method` of their own (products, services, quotes ...) were scored by the extractor: structured data scores 0.9,
# a DOM card guess 0.6 or less. At or above this score the row is labelled extracted.
EXTRACTED_CONFIDENCE = 0.85


def basis_of(method: str | None, confidence: float | None = None) -> str:
    if method in EXTRACTED_METHODS:
        return "extracted"
    if method in INFERRED_METHODS:
        return "inferred"
    return "extracted" if (confidence or 0.0) >= EXTRACTED_CONFIDENCE else "inferred"


def _get(row: Any, key: str, default: Any = None) -> Any:
    return row.get(key, default) if isinstance(row, dict) else getattr(row, key, default)


def _tag(row: Any) -> str:
    b = basis_of(_get(row, "method"), _get(row, "confidence"))
    if isinstance(row, dict):
        row["basis"] = b
    else:
        try:
            row.basis = b
        except Exception:
            pass
    return b


def _summary(rows: Iterable[Any], *, url_key: str = "source_url") -> dict:
    rows = list(rows)
    if not rows:
        return {"count": 0, "basis": "none", "methods": [], "source_urls": []}
    bases = {_tag(r) for r in rows}
    methods = sorted({str(_get(r, "method") or _get(r, "extraction_method") or "") for r in rows} - {""})
    urls: list[str] = []
    for r in rows:
        u = _get(r, url_key)
        if u and u not in urls:
            urls.append(str(u))
    return {"count": len(rows), "basis": bases.pop() if len(bases) == 1 else "mixed", "methods": methods, "source_urls": urls[:5]}


def _single(present: bool, source_url: str | None, method: str | None, confidence: float | None = None) -> dict:
    if not present:
        return {"count": 0, "basis": "none", "methods": [], "source_urls": []}
    return {"count": 1, "basis": basis_of(method, confidence), "methods": [method] if method else [], "source_urls": [source_url] if source_url else []}


def _asset_rows(assets: Iterable[Any], pred) -> list[dict]:
    """Assets as rows: the picture's address is read from the page (extracted); which category it is was decided by a rule (inferred)
    unless the source is the site's own product feed."""
    out = []
    for a in assets:
        if pred(a):
            m = getattr(a, "extraction_method", None)
            basis = "extracted" if m == "shopify_products_json" else "inferred"
            try:
                a.basis = basis
            except Exception:
                pass
            out.append({"source_url": getattr(a, "source_page", None) or getattr(a, "source_url", None), "method": m, "basis": basis})
    return out


def _rows_summary(rows: list[dict]) -> dict:
    if not rows:
        return {"count": 0, "basis": "none", "methods": [], "source_urls": []}
    bases = {r["basis"] for r in rows}
    urls: list[str] = []
    for r in rows:
        if r.get("source_url") and r["source_url"] not in urls:
            urls.append(str(r["source_url"]))
    return {"count": len(rows), "basis": bases.pop() if len(bases) == 1 else "mixed",
            "methods": sorted({str(r["method"]) for r in rows if r.get("method")}), "source_urls": urls[:5]}


def annotate(profile: Any, assets: list[Any] | None = None) -> dict:
    """Label every fact row and set `profile.provenance`. Safe to call twice. Never raises into a crawl."""
    assets = assets or []
    try:
        p = profile
        brand = p.brand
        colour_fields = [c for c in (getattr(brand, "primary_color", None), getattr(brand, "secondary_color", None), getattr(brand, "accent_color", None), getattr(brand, "background_color", None)) if c] if brand else []
        # Brand colours come from the site's CSS / theme-color tags, as written: read, not guessed.
        if brand:
            brand.basis = basis_of("css" if colour_fields else None, brand.confidence)
        products_priced = [x for x in p.products if x.price or x.amount]
        for x in p.products:
            _tag(x)
        for x in p.services:
            _tag(x)
        booking = [c for c in p.ctas if c.intent in ("booking", "purchase")]
        link_rows = [{"source_url": x.source_url, "method": "link", "basis": "extracted"} for x in p.products if x.purchase_url] + \
                    [{"source_url": x.source_url, "method": "link", "basis": "extracted"} for x in p.services if x.booking_url]
        out = {
            "business_name": _single(bool(p.name), getattr(p, "name_source_url", None) or p.website, getattr(p, "name_method", None)),
            "description": _single(bool(p.about_text), p.about_source_url, getattr(p, "about_method", None)),
            "logos": _rows_summary(_asset_rows(assets, lambda a: a.category == "logo")),
            "brand_colors": _single(bool(colour_fields), brand.source_url if brand else None, "css" if colour_fields else None),
            "products": _summary(p.products),
            "product_images": _rows_summary(_asset_rows(assets, lambda a: a.category == "product" or a.related_kind == "product")),
            "product_prices": _rows_summary([{"source_url": x.source_url, "method": None, "basis": basis_of(None, x.confidence)} for x in products_priced]),
            "services": _summary(p.services),
            "service_images": _rows_summary(_asset_rows(assets, lambda a: a.category == "service" or a.related_kind == "service")),
            "people": _summary([*p.people, *p.team_members]),
            "locations": _summary(p.locations),
            "videos": _summary(p.video_items),
            "offers": _summary(p.offers),
            "testimonials": _summary([*p.testimonials, *p.ratings]),
            "contact": _summary([*p.contact_points, *[c for c in (p.phone, p.email) if c]]),
            "headlines": _summary(p.headlines),
            "ctas": _summary(p.ctas),
            "booking_purchase_links": _rows_summary([*({"source_url": c.source_url, "method": c.method or "anchor-text", "basis": basis_of(c.method, c.confidence)} for c in booking), *link_rows]),
            "other_assets": _rows_summary(_asset_rows(assets, lambda a: a.category not in ("logo", "product", "service") and a.related_kind not in ("product", "service"))),
        }
        for rows in (p.people, p.faqs, p.events, p.selling_points, p.history, p.video_items, p.contact_points, p.offers, p.testimonials, p.ctas, p.unanswered_questions):
            for r in rows:
                _tag(r)
        for rows in (p.team_members, p.headlines, p.industry_hints, p.ratings):
            for r in rows:
                _tag(r)
        for c in (p.phone, p.email):
            if c:
                _tag(c)
        p.provenance = out
        return out
    except Exception:  # noqa: BLE001 - labelling must never fail a crawl
        return {}
