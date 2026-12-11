"""
Shopify catalog import. A Shopify store publishes its catalog at /products.json (public, no login), which gives
exact names, prices and images instead of guessing from page markup. Pure parsing here; the crawler does the fetch
(through the same SSRF-checked, robots-aware, size-capped path as every other request).
"""
from __future__ import annotations

import json
import re
from urllib.parse import urlsplit, urlunsplit

MAX_PRODUCTS = 60
_SHOPIFY_MARKERS = ("cdn.shopify.com", "Shopify.theme", "myshopify.com", "shopify-section")


def looks_like_shopify(html: str) -> bool:
    head = html[:200_000]
    return any(m in head for m in _SHOPIFY_MARKERS)


def products_json_url(site_url: str) -> str:
    p = urlsplit(site_url)
    return urlunsplit((p.scheme, p.netloc, "/products.json", "limit=60", ""))


def _clean(v: object, n: int = 160) -> str:
    return re.sub(r"\s+", " ", str(v or "")).strip()[:n]


def parse_products(body: str, site_url: str) -> list[dict]:
    """Returns [{name, price, image_url, source_url}] — only products that have a name and a real product page."""
    try:
        data = json.loads(body)
    except (ValueError, TypeError):
        return []
    items = data.get("products") if isinstance(data, dict) else None
    if not isinstance(items, list):
        return []
    p = urlsplit(site_url)
    out: list[dict] = []
    for it in items[:MAX_PRODUCTS]:
        if not isinstance(it, dict):
            continue
        name, handle = _clean(it.get("title")), _clean(it.get("handle"), 120)
        if not name or not re.fullmatch(r"[a-z0-9][a-z0-9_-]*", handle, re.I):
            continue
        variants = it.get("variants") if isinstance(it.get("variants"), list) else []
        prices = [str(v.get("price")) for v in variants if isinstance(v, dict) and v.get("price") not in (None, "")]
        price = None
        if prices:
            try:
                low = min(float(x) for x in prices)
                price = f"{low:.2f}"  # the store's own number; the currency is not in this feed, so none is invented
            except ValueError:
                price = prices[0]
        image = None
        imgs = it.get("images") if isinstance(it.get("images"), list) else []
        if imgs and isinstance(imgs[0], dict):
            src = str(imgs[0].get("src") or "")
            image = src if src.startswith("https://") else None
        out.append({
            "name": name,
            "price": price,
            "image_url": image,
            "source_url": urlunsplit((p.scheme, p.netloc, f"/products/{handle}", "", "")),
        })
    return out
