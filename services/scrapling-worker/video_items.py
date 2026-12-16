"""Published business videos, normalized: what each one is, where it is, and which product or service it is about.

Only what a page itself publishes is read (<video>, YouTube / Vimeo embeds, JSON-LD VideoObject, Open Graph video). Nothing is searched for,
downloaded or bypassed here. A video is `direct` (a plain https media file the browser can play), `embed` (hosted on YouTube or Vimeo:
a reference only, never importable) or `reference` (a link or stream that is not a plain file, e.g. HLS / DASH, which may be protected).
`import_eligible` is true only for `direct`; whether the site's owner allows reuse is for the customer to confirm, never assumed.
"""
from __future__ import annotations

import hashlib
import json
import re
from typing import Any, Iterable
from urllib.parse import urljoin, urlparse

from scrapling.parser import Selector

from schemas import VideoItem

MAX_ITEMS = 30
_DIRECT_EXT = re.compile(r"\.(mp4|webm|mov|m4v)$", re.I)
_STREAM_EXT = re.compile(r"\.(m3u8|mpd)$", re.I)
_EMBED_RE = re.compile(r"^https?://(?:www\.)?(?:youtube\.com/embed/|youtube-nocookie\.com/embed/|player\.vimeo\.com/video/)[\w-]+", re.I)
_PURPOSE_WORDS = (
    ("testimonial", re.compile(r"testimonial|review|customer stor|client stor", re.I)),
    ("facility", re.compile(r"\b(tour|facility|facilities|showroom|workshop|office|warehouse|kitchen|storefront|behind the scenes)\b", re.I)),
    ("promotional", re.compile(r"\b(promo|promotion|intro|introduction|about us|our story|brand|commercial|welcome|trailer|meet)\b", re.I)),
)
_ISO_DURATION = re.compile(r"^P(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)$", re.I)
_STOP = {"the", "and", "for", "with", "your", "our", "new", "best", "pro", "set"}


def _norm(v: str | None) -> str:
    return re.sub(r"[^a-z0-9]+", " ", (v or "").lower()).strip()


def _s(v: Any) -> str | None:
    if isinstance(v, str):
        v = v.strip()
        return v or None
    return None


def _first(v: Any) -> Any:
    return v[0] if isinstance(v, list) and v else v


def _https(u: str | None, base: str) -> str | None:
    if not u or u.startswith("data:") or u.startswith("blob:"):
        return None
    absolute = urljoin(base, u.strip())
    p = urlparse(absolute)
    return absolute if p.scheme in ("http", "https") and p.hostname else None


def _seconds(v: Any) -> float | None:
    if isinstance(v, (int, float)) and not isinstance(v, bool):
        return float(v) if 0 < v < 36000 else None
    t = _s(v)
    if not t:
        return None
    m = _ISO_DURATION.match(t)
    if m and any(m.groups()):
        h, mi, s = (float(g) if g else 0.0 for g in m.groups())
        total = h * 3600 + mi * 60 + s
        return total if 0 < total < 36000 else None
    return None


def _dim(v: Any) -> int | None:
    try:
        n = int(float(str(v).strip().rstrip("px")))
    except (TypeError, ValueError):
        return None
    return n if 16 <= n <= 8192 else None


def classify(url: str) -> tuple[str, str | None, bool, str | None]:
    """(kind, provider, import_eligible, note) for a media address."""
    if _EMBED_RE.match(url):
        provider = "youtube" if "youtube" in url.lower() else "vimeo"
        return "embed", provider, False, f"Hosted on {provider.title()}: it can be viewed there but not imported."
    path = urlparse(url).path
    if _STREAM_EXT.search(path):
        return "reference", None, False, "A streaming playlist, which may be protected: kept as a reference only."
    if _DIRECT_EXT.search(path) and url.lower().startswith("https://"):
        return "direct", None, True, None
    if _DIRECT_EXT.search(path):
        return "reference", None, False, "Not served over https, so it cannot be imported."
    return "reference", None, False, "Not a plain video file: kept as a reference only."


def _key(url: str) -> str:
    p = urlparse(url)
    return f"{(p.hostname or '').lower().removeprefix('www.')}{p.path}"


def _words(name: str) -> list[str]:
    return [w for w in _norm(name).split() if len(w) >= 3 and w not in _STOP]


def _matches(name: str, text: str) -> bool:
    """The whole name appears in the text, or (for a name of 2+ words) all its words do. A single short word never matches on its own."""
    n = _norm(name)
    if not n:
        return False
    t = f" {_norm(text)} "
    if f" {n} " in t:
        return True
    w = _words(name)
    return len(w) >= 2 and all(f" {x} " in t for x in w)


def _associate(candidate: dict, products: list, services: list) -> tuple[str | None, str | None]:
    """The one product and the one service this video is about, only when exactly one matches. An ambiguous match stays unattributed."""
    url = candidate["url"]
    own_p = [p.name for p in products if url in (getattr(p, "video_urls", None) or []) or _key(url) in {_key(u) for u in (getattr(p, "video_urls", None) or [])}]
    own_s = [s.name for s in services if url in (getattr(s, "video_urls", None) or []) or _key(url) in {_key(u) for u in (getattr(s, "video_urls", None) or [])}]
    text = " ".join(filter(None, [candidate.get("title"), candidate.get("description"), urlparse(url).path.replace("-", " ").replace("_", " ")]))
    pm = own_p or [p.name for p in products if p.name and _matches(p.name, text)]
    sm = own_s or [s.name for s in services if s.name and _matches(s.name, text)]
    return (pm[0] if len(pm) == 1 else None), (sm[0] if len(sm) == 1 else None)


def _purpose(candidate: dict, product: str | None, service: str | None) -> str:
    if product:
        return "product_demo"
    if service:
        return "service_demo"
    text = " ".join(filter(None, [candidate.get("title"), candidate.get("description"), urlparse(candidate["url"]).path.replace("-", " ").replace("_", " ")]))
    for name, rx in _PURPOSE_WORDS:
        if rx.search(text):
            return name
    return "other"


def _ld_videos(page: Selector, url: str) -> Iterable[dict]:
    def walk(n: Any) -> Iterable[dict]:
        if isinstance(n, list):
            for x in n:
                yield from walk(x)
        elif isinstance(n, dict):
            yield n
            for v in n.values():
                if isinstance(v, (dict, list)):
                    yield from walk(v)

    for el in page.css('script[type="application/ld+json"]'):
        try:
            data = json.loads((el.text or "").strip())
        except (ValueError, TypeError):
            continue
        for n in walk(data):
            kinds = {str(t).lower() for t in (n.get("@type") if isinstance(n.get("@type"), list) else [n.get("@type")])}
            if "videoobject" not in kinds:
                continue
            media = _https(_s(n.get("contentUrl")) or _s(n.get("embedUrl")), url)
            if not media:
                continue
            yield {
                "url": media, "title": _s(n.get("name")), "description": _s(n.get("description")),
                "poster_url": _https(_s(_first(n.get("thumbnailUrl"))) or _s((_first(n.get("thumbnail")) or {}).get("url") if isinstance(_first(n.get("thumbnail")), dict) else None), url),
                "duration_seconds": _seconds(n.get("duration")), "width": _dim(n.get("width")), "height": _dim(n.get("height")), "method": "json-ld",
            }


def _html_videos(page: Selector, url: str) -> Iterable[dict]:
    for el in page.css("video"):
        poster = _https(_s(el.attrib.get("poster")), url)
        title = _s(el.attrib.get("title")) or _s(el.attrib.get("aria-label"))
        w, h = _dim(el.attrib.get("width")), _dim(el.attrib.get("height"))
        srcs = [_s(el.attrib.get("src"))] + [_s(s.attrib.get("src")) for s in el.css("source[src]")]
        for src in srcs:
            media = _https(src, url)
            if media:
                yield {"url": media, "title": title, "poster_url": poster, "width": w, "height": h, "method": "html-video"}
    for el in page.css("iframe[src], iframe[data-src]"):
        v = (el.attrib.get("src") or el.attrib.get("data-src") or "").strip()
        if v.startswith("//"):
            v = "https:" + v
        if _EMBED_RE.match(v):
            yield {"url": v.split("?")[0], "title": _s(el.attrib.get("title")), "method": "html-embed"}


def _og_videos(page: Selector, url: str) -> Iterable[dict]:
    def meta(prop: str) -> str | None:
        for el in page.css(f'meta[property="{prop}"]'):
            c = _s(el.attrib.get("content"))
            if c:
                return c
        return None

    media = _https(meta("og:video:secure_url") or meta("og:video:url") or meta("og:video"), url)
    if media:
        yield {
            "url": media, "title": meta("og:title"), "description": meta("og:description"), "poster_url": _https(meta("og:image"), url),
            "width": _dim(meta("og:video:width")), "height": _dim(meta("og:video:height")), "method": "open-graph",
        }


def collect_video_items(pages: dict[str, str], products: list, services: list, adaptive_store: Any = None) -> list[VideoItem]:
    """Every distinct video the crawled pages publish, classified and associated. Metadata only: nothing is fetched."""
    seen: dict[str, VideoItem] = {}
    for page_url, html in pages.items():
        if not html or len(seen) >= MAX_ITEMS:
            continue
        try:
            page = Selector(html)
        except Exception:
            continue
        for gen in (_ld_videos, _html_videos, _og_videos):
            try:
                cands = list(gen(page, page_url))
            except Exception:
                continue
            for c in cands:
                key = _key(c["url"])
                prev = seen.get(key)
                if prev is not None:  # the same video seen again: keep the richer record, fill what is missing
                    for f in ("title", "description", "poster_url", "duration_seconds", "width", "height"):
                        if getattr(prev, f) is None and c.get(f) is not None:
                            setattr(prev, f, c[f])
                    continue
                if len(seen) >= MAX_ITEMS:
                    break
                kind, provider, eligible, note = classify(c["url"])
                product, service = _associate(c, products, services)
                purpose = _purpose(c, product, service)
                seen[key] = VideoItem(
                    video_id="vid_" + hashlib.sha1(key.encode()).hexdigest()[:10], url=c["url"], kind=kind, provider=provider,
                    title=c.get("title"), description=(c.get("description") or None) and c["description"][:300], poster_url=c.get("poster_url"),
                    duration_seconds=c.get("duration_seconds"), width=c.get("width"), height=c.get("height"),
                    purpose=purpose, product=product, service=service, source_url=page_url, method=c["method"],
                    confidence=0.9 if c["method"] == "json-ld" else 0.7, import_eligible=eligible, note=note,
                )
    return list(seen.values())
