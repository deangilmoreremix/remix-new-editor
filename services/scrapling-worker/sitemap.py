"""Pure sitemap.xml / sitemap-index parsing (no network, no entity expansion)."""
from __future__ import annotations

import re

_LOC = re.compile(r"<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)\s*(?:\]\]>)?\s*</loc>", re.I)


def parse_sitemap(xml: str) -> list[str]:
    """http(s) URLs from <loc> elements. Regex-based on purpose: no XML entity expansion."""
    out: list[str] = []
    for m in _LOC.finditer(xml or ""):
        url = m.group(1).replace("&amp;", "&")
        if url.lower().startswith(("http://", "https://")):
            out.append(url)
    return out
