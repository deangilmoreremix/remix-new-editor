"""
Deterministic asset detail: a finer kind than the 10 top-level categories, the size the page declares, the
aspect ratio, whether transparency is likely, and a one-line reason a person can read. No network, no AI.

Everything here comes from the image URL, its alt text, the text around it and the width/height the page declares.
When the evidence does not say, the answer is "unknown" or absent. Nothing is guessed from pixels.
"""
from __future__ import annotations

import re
from urllib.parse import urlsplit

_TOKEN = re.compile(r"[a-z0-9]+")
_ALPHA_EXT = (".svg", ".png", ".webp", ".gif", ".avif")


def _tokens(*parts: str | None) -> set[str]:
    out: set[str] = set()
    for p in parts:
        out.update(_TOKEN.findall((p or "").lower()))
    return out


def _num(v: object) -> int | None:
    m = re.match(r"\s*(\d{1,5})(?:\.\d+)?\s*(?:px)?\s*$", str(v or ""))
    return int(m.group(1)) if m else None


def size_of(width: object, height: object) -> tuple[int | None, int | None, float | None, str | None]:
    """(width, height, aspect_ratio, orientation) from declared attributes. Percent or auto sizes give None."""
    w, h = _num(width), _num(height)
    if not w or not h:
        return w, h, None, None
    ratio = round(w / h, 3)
    orient = "square" if 0.9 <= ratio <= 1.1 else ("landscape" if ratio > 1.1 else "portrait")
    return w, h, ratio, orient


def transparency_hint(url: str, alt: str | None = None, context: str | None = None) -> str:
    """'likely' | 'possible' | 'unlikely'. A guess from the file type and name, never a pixel check."""
    path = urlsplit(url).path.lower()
    toks = _tokens(path, alt, context)
    if path.endswith(".svg"):
        return "likely"
    if {"transparent", "cutout", "nobg", "no", "bg"} & toks and ("transparent" in toks or "cutout" in toks or "nobg" in toks):
        return "likely" if path.endswith(_ALPHA_EXT) else "possible"
    if path.endswith((".jpg", ".jpeg")):
        return "unlikely"
    if path.endswith(_ALPHA_EXT):
        return "possible"
    return "unlikely"


_LOGO_SUBTYPE = [
    ({"favicon", "apple", "touch"}, "favicon"),
    ({"icon", "mark", "symbol", "monogram", "emblem", "glyph"}, "icon"),
    ({"white", "light", "reversed", "inverse", "negative", "knockout"}, "light_on_dark"),
    ({"dark", "black", "positive"}, "dark_on_light"),
    ({"horizontal", "wide", "landscape", "lockup", "wordmark"}, "horizontal"),
    ({"vertical", "stacked", "portrait"}, "vertical"),
    ({"secondary", "alt", "alternate", "alternative", "footer"}, "secondary"),
]


def logo_subtype(toks: set[str], orientation: str | None) -> str:
    for keys, name in _LOGO_SUBTYPE:
        if toks & keys:
            return name
    if orientation == "square":
        return "icon"
    if orientation == "landscape":
        return "horizontal"
    if orientation == "portrait":
        return "vertical"
    return "primary"


def subtype_for(category: str, toks: set[str], orientation: str | None) -> str | None:
    if category == "logo":
        return logo_subtype(toks, orientation)
    if category == "product":
        if toks & {"package", "packaging", "box", "bottle", "label", "pack"}: return "packaging"
        if toks & {"lifestyle", "in", "use", "model", "lookbook"} and toks & {"lifestyle", "use", "lookbook"}: return "lifestyle"
        if toks & {"detail", "closeup", "zoom", "macro"}: return "detail"
        if toks & {"gallery", "slide", "thumb", "alt", "angle"}: return "gallery"
        return "main"
    if category == "storefront":
        # A picture filed with the storefront whose own name says it is the inside, or a plant, is not an exterior shot.
        if toks & {"interior", "inside", "lobby", "dining", "showroom"}: return "interior"
        if toks & {"facility", "plant", "warehouse", "factory"}: return "facility"
        return "exterior"
    if category == "office":
        if toks & {"interior", "inside", "lobby", "dining", "showroom"}: return "interior"
        if toks & {"facility", "plant", "warehouse", "factory", "shop"}: return "facility"
        return "office"
    if category == "team":
        if toks & {"owner", "founder", "ceo", "president", "principal"}: return "owner"
        if toks & {"spokesperson", "ambassador", "host", "presenter"}: return "spokesperson"
        return "staff"
    if category == "person":
        if toks & {"owner", "founder", "ceo"}: return "owner"
        return "portrait"
    if category == "service":
        if toks & {"before", "after"}: return "before_after"
        if toks & {"equipment", "tools", "machine"}: return "equipment"
        return "service"
    if category == "completed_work":
        return "before_after" if toks & {"before", "after"} else "project"
    if category == "branded_vehicle":
        return "vehicle"
    if category == "brand":
        if toks & {"hero", "banner", "background", "bg", "cover"}: return "background"
        if toks & {"promo", "promotion", "sale", "offer", "special", "campaign", "banner"}: return "promo_graphic"
        if toks & {"lifestyle"}: return "lifestyle"
        return None
    return None


_GALLERY_PAGE = re.compile(r"/(gallery|galleries|portfolio|photos?|projects?|our-work|work|showcase)(/|$|\.|\?)", re.I)
# Subtypes that only say "an ordinary picture of this kind". On a gallery page they become "gallery"; a specific one (interior, owner, packaging...) stays.
_GENERIC_SUBTYPES = {None, "main", "office", "service"}


def describe_asset(url: str, alt: str | None, context: str | None, category: str, width: object = None, height: object = None, source_page: str | None = None) -> dict:
    """The extra detail kept on every discovered asset."""
    w, h, ratio, orient = size_of(width, height)
    toks = _tokens(urlsplit(url).path, alt, context)
    sub = subtype_for(category, toks, orient)
    from_gallery = bool(source_page and _GALLERY_PAGE.search(urlsplit(source_page).path or "")) and category != "logo"
    if from_gallery and sub in _GENERIC_SUBTYPES:
        sub = "gallery"
    trans = transparency_hint(url, alt, context)
    why: list[str] = []
    matched = sorted(toks & {
        "logo", "team", "staff", "product", "products", "service", "services", "storefront", "exterior", "interior",
        "office", "vehicle", "truck", "gallery", "portfolio", "owner", "founder", "hero", "banner", "menu",
    })
    if matched:
        why.append(f"words in its address or text: {', '.join(matched[:3])}")
    if w and h:
        why.append(f"declared size {w}×{h}")
    if sub:
        why.append(f"kind: {sub.replace('_', ' ')}")
    if from_gallery:
        why.append("found on a gallery or portfolio page")
    return {
        "subtype": sub, "width": w, "height": h, "aspect_ratio": ratio, "orientation": orient,
        "transparency_hint": trans, "reason": "; ".join(why) or "no strong evidence; kept as a general brand image",
    }


# ── Ranking: how good a picture looks to use, and how well it fits what it was classified as ──────────────────
# Both are 0-1 and deterministic: declared size, file type, the words in the file name, and where on the site it was found.
# Nothing is judged from pixels, so a picture whose HTML gives no size is neither rewarded nor punished for its size.

_PAGE_FITS = (
    ({"product", "completed_work"}, re.compile(r"/(products?|shop|store|menu|catalog|collections?|gallery|portfolio|projects?|our-work)(/|$|\.|\?)", re.I), 0.1),
    ({"service"}, re.compile(r"/(services?|what-we-do|solutions|treatments?)(/|$|\.|\?)", re.I), 0.1),
    ({"team", "person"}, re.compile(r"/(about|team|our-team|staff|meet|people|leadership)(/|$|\.|\?|-)", re.I), 0.1),
    ({"storefront", "office"}, re.compile(r"/(about|contact|locations?|visit|find-us|showroom)(/|$|\.|\?)", re.I), 0.05),
)
_GENERIC_ALT = {"image", "photo", "picture", "img", "banner", "graphic", ""}


def score_asset(
    url: str, alt: str | None, context: str | None, category: str, detail: dict, source_page: str | None,
    first_on_page: bool = False, from_meta: bool = False,
) -> dict:
    path = urlsplit(url).path.lower()
    toks = _tokens(path, alt)
    longest = max(detail.get("width") or 0, detail.get("height") or 0)

    quality = 0.5
    if longest >= 1200: quality += 0.3
    elif longest >= 600: quality += 0.2
    elif longest >= 300: quality += 0.1
    elif 0 < longest <= 64: quality -= 0.35
    elif 0 < longest < 150: quality -= 0.25
    if path.endswith(".svg") and category == "logo": quality += 0.2          # resolution independent
    elif path.endswith(".gif"): quality -= 0.1
    elif path.endswith(".ico"): quality -= 0.2
    if toks & {"thumb", "thumbnail", "sprite", "placeholder", "blur", "small", "tiny"}: quality -= 0.2
    if toks & {"large", "full", "original", "hires", "highres", "2x", "retina"}: quality += 0.1

    relevance = {"person": 0.55, "brand": 0.4}.get(category, 0.6)
    alt_clean = (alt or "").strip().lower()
    if alt_clean not in _GENERIC_ALT: relevance += 0.1
    if toks & {category, category + "s"} or (category == "completed_work" and toks & {"project", "gallery", "portfolio"}): relevance += 0.1
    page_path = urlsplit(source_page or "").path or ""
    for cats, pattern, bonus in _PAGE_FITS:
        if category in cats and pattern.search(page_path):
            relevance += bonus
            break
    if detail.get("subtype") in {"background", "promo_graphic"}: relevance -= 0.05
    if from_meta: relevance += 0.1                                               # the picture the site itself chose to share
    if first_on_page: relevance += 0.05

    clamp = lambda v: round(min(1.0, max(0.05, v)), 2)
    return {"quality_score": clamp(quality), "relevance_score": clamp(relevance)}
