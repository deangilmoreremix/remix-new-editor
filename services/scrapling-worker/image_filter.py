"""
Junk-image filter: drops tracking pixels, spacers, sprites, favicons and ad/tracker hosts before they ever become
"assets" the user has to wade through. Deterministic and conservative: when unsure, keep the image.
"""
from __future__ import annotations

import re
from urllib.parse import urlsplit

MIN_SIDE_PX = 64
_JUNK_PATH = re.compile(r"(?:^|[/_.-])(?:1x1|pixel|spacer|blank|sprite|sprites|beacon|tracking|favicon|loader|spinner|placeholder)(?:[/_.-]|$)", re.I)
_JUNK_HOSTS = ("doubleclick.net", "googletagmanager.com", "google-analytics.com", "googleadservices.com", "facebook.com/tr",
               "scorecardresearch.com", "adservice.google.com", "bat.bing.com", "pixel.wp.com", "stats.wp.com")


def _num(v: object) -> int | None:
    m = re.match(r"\s*(\d+)", str(v or ""))
    return int(m.group(1)) if m else None


def is_junk_image(url: str, width: object = None, height: object = None) -> bool:
    parts = urlsplit(url)
    host_path = f"{parts.netloc}{parts.path}".lower()
    if any(h in host_path for h in _JUNK_HOSTS):
        return True
    if _JUNK_PATH.search(parts.path):
        return True
    w, h = _num(width), _num(height)
    # Declared size only: an image with no width/height attributes is never rejected for size.
    if (w is not None and w < MIN_SIDE_PX) or (h is not None and h < MIN_SIDE_PX):
        return True
    return False
