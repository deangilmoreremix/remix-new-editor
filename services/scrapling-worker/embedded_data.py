"""Embedded application data: the product and business records a public page ships as JSON for its own scripts.

Many shop and restaurant sites (Next.js, Nuxt, Remix, custom stores) show their catalog from data that sits in the page itself
(`<script id="__NEXT_DATA__">`, `<script type="application/json">`, `window.__INITIAL_STATE__ = {...}`) and publish no JSON-LD.
This reads only what the page already contains, never makes a request, and returns records in the same shape JSON-LD nodes have, so the
existing extractor handles them unchanged. Each node carries `_embedded: True` so a caller can lower its confidence; nothing here guesses a
field a record does not name.
"""
from __future__ import annotations

import json
import re
from typing import Any, Iterator

from scrapling.parser import Selector

MAX_BLOB_CHARS = 1_500_000  # one embedded blob; larger is skipped rather than parsed
MAX_NODES = 400
MAX_DEPTH = 14
# `__NUXT_DATA__` is a flattened reference array, not a tree of records: walking it would invent objects, so it is left alone.
SKIP_IDS = {"__nuxt_data__"}
_STATE_ASSIGN = re.compile(r"window\.(__[A-Z0-9_]+__|__[a-zA-Z0-9_]+)\s*=\s*", re.I)

_PRICE_KEYS = ("price", "priceamount", "pricerange", "saleprice", "regularprice", "minprice", "lowprice", "prices", "pricing")
_IMAGE_KEYS = ("image", "images", "imageurl", "image_url", "featuredimage", "thumbnail", "photo", "photos", "media")
_ID_KEYS = ("sku", "handle", "slug", "url", "href", "path", "producturl", "permalink")
_PHONE_KEYS = ("telephone", "phone", "phonenumber", "phone_number")
_ADDRESS_KEYS = ("address", "streetaddress", "street", "addresslocality", "city")


def _lower_keys(d: dict) -> dict[str, Any]:
    return {str(k).lower(): v for k, v in d.items()}


def _text(v: Any) -> str | None:
    if isinstance(v, str):
        v = v.strip()
        return v or None
    return None


def _price_of(lk: dict[str, Any]) -> tuple[str | None, str | None]:
    """(amount, currency) from the many shapes shops use. Cents-style integers are not guessed at."""
    currency = _text(lk.get("pricecurrency")) or _text(lk.get("currency")) or _text(lk.get("currencycode"))
    for key in _PRICE_KEYS:
        v = lk.get(key)
        if isinstance(v, bool) or v is None:
            continue
        if isinstance(v, dict):
            inner = _lower_keys(v)
            for k in ("amount", "value", "price", "min", "from"):
                a = inner.get(k)
                if isinstance(a, (int, float)) and not isinstance(a, bool):
                    return (f"{a:g}", currency or _text(inner.get("currencycode")) or _text(inner.get("currency")))
                if isinstance(a, str) and re.fullmatch(r"\s*[$€£]?\s*\d[\d.,]*\s*", a):
                    return (a.strip(), currency or _text(inner.get("currencycode")) or _text(inner.get("currency")))
            continue
        if isinstance(v, (int, float)):
            return (f"{v:g}", currency)
        if isinstance(v, str) and re.fullmatch(r"\s*[$€£]?\s*\d[\d.,]*\s*", v):
            return (v.strip(), currency)
    return (None, currency)


def _image_of(lk: dict[str, Any]) -> str | None:
    for key in _IMAGE_KEYS:
        v = lk.get(key)
        stack = [v]
        while stack:
            cur = stack.pop(0)
            if isinstance(cur, str) and re.match(r"(https?:)?//|/[^/]", cur.strip()):
                return cur.strip()
            if isinstance(cur, dict):
                inner = _lower_keys(cur)
                stack[:0] = [inner.get(k) for k in ("url", "src", "originalsrc", "secure_url", "image")]
            elif isinstance(cur, list):
                stack[:0] = cur[:6]
    return None


def _walk(node: Any, depth: int = 0) -> Iterator[dict]:
    if depth > MAX_DEPTH:
        return
    if isinstance(node, dict):
        yield node
        for v in node.values():
            if isinstance(v, (dict, list)):
                yield from _walk(v, depth + 1)
    elif isinstance(node, list):
        for v in node[:500]:
            if isinstance(v, (dict, list)):
                yield from _walk(v, depth + 1)


def _product_from(d: dict) -> dict | None:
    lk = _lower_keys(d)
    name = _text(lk.get("name")) or _text(lk.get("title"))
    if not name or not (2 <= len(name) <= 140):
        return None
    amount, currency = _price_of(lk)
    if amount is None:
        return None  # a record with no price is not shown as a product: layout objects have names and images too
    image = _image_of(lk)
    has_id = any(lk.get(k) not in (None, "", [], {}) for k in _ID_KEYS)
    if not (image or has_id):
        return None
    node: dict[str, Any] = {"@type": "Product", "name": name, "_embedded": True}
    desc = _text(lk.get("description")) or _text(lk.get("summary"))
    if desc:
        node["description"] = desc[:600]
    if image:
        node["image"] = image
    offers: dict[str, Any] = {"price": amount}
    if currency:
        offers["priceCurrency"] = currency
    avail = _text(lk.get("availability"))
    if avail:
        offers["availability"] = avail
    node["offers"] = offers
    for k in ("url", "producturl", "permalink", "href"):
        u = _text(lk.get(k))
        if u:
            node["url"] = u
            break
    sku = _text(lk.get("sku"))
    if sku:
        node["sku"] = sku
    return node


def _business_from(d: dict) -> dict | None:
    lk = _lower_keys(d)
    name = _text(lk.get("name")) or _text(lk.get("businessname"))
    phone = next((_text(lk[k]) for k in _PHONE_KEYS if _text(lk.get(k))), None)
    if not (name and phone and 2 <= len(name) <= 140):
        return None
    if not any(lk.get(k) not in (None, "", [], {}) for k in _ADDRESS_KEYS):
        return None
    node: dict[str, Any] = {"@type": "LocalBusiness", "name": name, "telephone": phone, "_embedded": True}
    addr = lk.get("address")
    if isinstance(addr, (dict, str)):
        node["address"] = addr
    else:
        parts = {k: _text(lk.get(k)) for k in ("streetaddress", "city")}
        node["address"] = {"streetAddress": parts["streetaddress"], "addressLocality": parts["city"]}
    email = _text(lk.get("email"))
    if email:
        node["email"] = email
    return node


def _balanced_object(text: str, start: int) -> str | None:
    """The `{...}` that starts at `start`, found by counting braces outside strings. None when it never closes within the cap."""
    if start >= len(text) or text[start] != "{":
        return None
    depth, in_str, esc = 0, False, False
    limit = min(len(text), start + MAX_BLOB_CHARS)
    for i in range(start, limit):
        c = text[i]
        if in_str:
            if esc:
                esc = False
            elif c == "\\":
                esc = True
            elif c == '"':
                in_str = False
            continue
        if c == '"':
            in_str = True
        elif c == "{":
            depth += 1
        elif c == "}":
            depth -= 1
            if depth == 0:
                return text[start:i + 1]
    return None


def _blobs(page: Selector) -> Iterator[Any]:
    for el in page.css("script"):
        sid = str(el.attrib.get("id", "")).lower()
        typ = str(el.attrib.get("type", "")).lower()
        raw = (el.text or "")
        if not raw or len(raw) > MAX_BLOB_CHARS:
            continue
        if sid in SKIP_IDS or typ == "application/ld+json":
            continue
        if typ == "application/json" or sid == "__next_data__":
            try:
                yield json.loads(raw)
            except (ValueError, TypeError):
                pass
            continue
        if typ in ("", "text/javascript", "application/javascript") and "window.__" in raw:
            for m in _STATE_ASSIGN.finditer(raw):
                obj = _balanced_object(raw, m.end())
                if obj:
                    try:
                        yield json.loads(obj)
                    except (ValueError, TypeError):
                        continue


def embedded_nodes(page: Selector) -> list[dict]:
    """JSON-LD-shaped Product and LocalBusiness records found in the page's embedded app data. Empty when there is none."""
    out: list[dict] = []
    seen: set[tuple[str, str]] = set()
    try:
        for blob in _blobs(page):
            for d in _walk(blob):
                node = _product_from(d) or _business_from(d)
                if not node:
                    continue
                key = (node["@type"], str(node["name"]).lower())
                if key in seen:
                    continue
                seen.add(key)
                out.append(node)
                if len(out) >= MAX_NODES:
                    return out
    except Exception:  # a malformed or hostile blob must never fail the crawl
        return out
    return out
