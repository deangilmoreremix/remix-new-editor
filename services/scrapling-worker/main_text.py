"""Main-content extraction without a new dependency: the paragraphs a page is actually about, minus navigation, footers, cookie banners and link lists.

Trafilatura and Readability do this with larger libraries; the business profile only needs the descriptive paragraphs, so this keeps the same idea
(prefer <main>/<article>, drop boilerplate containers, score blocks by text length against link text) in a few lines that run on the Scrapling
Selector the extractor already has.
"""
from __future__ import annotations

import re

from scrapling.parser import Selector

_BOILERPLATE_TAGS = ("nav", "header", "footer", "aside", "form", "script", "style", "noscript", "template")
_BOILERPLATE_HINT = re.compile(r"cookie|consent|gdpr|banner|newsletter|subscribe|breadcrumb|sidebar|menu|nav(bar)?\b|footer|popup|modal|share|social|comment|related|widget", re.I)
_NOISE_TEXT = re.compile(r"cookie|©|all rights reserved|privacy policy|terms (of|&) (use|service)|subscribe|sign up|log ?in|skip to", re.I)
_MAIN_SELECTORS = ("main", "article", '[role="main"]', "#content", "#main", ".content", ".main-content", ".entry-content", ".post-content", ".about", "#about")


def _text(el) -> str:
    return re.sub(r"\s+", " ", el.get_all_text(strip=True) or "").strip()


def _is_boilerplate(el) -> bool:
    """True when the element, or an ancestor, is a navigation/footer/banner container."""
    node = el
    for _ in range(12):
        if node is None:
            return False
        tag = (getattr(node, "tag", "") or "").lower()
        if tag in _BOILERPLATE_TAGS:
            return True
        attrs = node.attrib if hasattr(node, "attrib") else {}
        hint = f"{attrs.get('class', '')} {attrs.get('id', '')} {attrs.get('role', '')}"
        if hint.strip() and (_BOILERPLATE_HINT.search(hint) or attrs.get("role") in ("navigation", "banner", "contentinfo", "complementary")):
            return True
        node = node.parent
    return False


def _link_density(el) -> float:
    total = len(_text(el)) or 1
    return sum(len(_text(a)) for a in el.css("a")) / total


def _score(container) -> float:
    paras = [p for p in container.css("p") if not _is_boilerplate(p)]
    chars = sum(len(_text(p)) for p in paras if len(_text(p)) >= 40)
    return chars * (1.0 - min(_link_density(container), 0.9))


def main_paragraphs(page: Selector, *, min_len: int = 40, max_len: int = 600, limit: int = 6) -> list[str]:
    """The descriptive paragraphs of the page's main content, in reading order. Empty when the page has none."""
    best, best_score = None, 0.0
    for sel in _MAIN_SELECTORS:
        for c in page.css(sel):
            s = _score(c)
            if s > best_score:
                best, best_score = c, s
    scope = best if best is not None else page
    out: list[str] = []
    for p in scope.css("p"):
        if _is_boilerplate(p):
            continue
        t = _text(p)
        if min_len <= len(t) <= max_len and not _NOISE_TEXT.search(t) and _link_density(p) < 0.5 and t not in out:
            out.append(t)
        if len(out) >= limit:
            break
    return out
