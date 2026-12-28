"""
Brand typography and colours from the site's own CSS. Pure: the crawler hands in CSS text it already fetched
(inline <style> plus a few same-site stylesheets). Facts only: a font or colour is reported when the CSS names it.
"""
from __future__ import annotations

import re

_GENERIC = {"inherit", "initial", "unset", "serif", "sans-serif", "monospace", "cursive", "fantasy", "system-ui", "ui-sans-serif",
            "ui-serif", "ui-monospace", "-apple-system", "blinkmacsystemfont", "segoe ui", "roboto", "helvetica", "helvetica neue",
            "arial", "emoji", "apple color emoji", "segoe ui emoji", "noto color emoji"}
_FONT_DECL = re.compile(r"font-family\s*:\s*([^;}{]+)", re.I)
_HEX = re.compile(r"#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b")
_VAR = re.compile(r"--(?:color-)?(primary|brand|accent|secondary)[a-z0-9-]*\s*:\s*([^;}{]+)", re.I)


def _norm_hex(h: str) -> str:
    h = h.lower()
    return "#" + "".join(c * 2 for c in h[1:]) if len(h) == 4 else h


def fonts(css: str, limit: int = 3) -> list[str]:
    """Most-used non-generic font families, in order of use."""
    counts: dict[str, int] = {}
    first_seen: dict[str, int] = {}
    for m in _FONT_DECL.finditer(css or ""):
        for raw in m.group(1).split(","):
            name = raw.strip().strip("'\"").strip()
            if not name or name.lower() in _GENERIC or name.startswith("var(") or len(name) > 40:
                continue
            counts[name] = counts.get(name, 0) + 1
            first_seen.setdefault(name, len(first_seen))
    # Most used first; a tie goes to whichever the stylesheet declared first (normally the body font).
    return [n for n, _ in sorted(counts.items(), key=lambda kv: (-kv[1], first_seen[kv[0]]))][:limit]


_RULE = re.compile(r"([^{}]+)\{([^{}]*)\}")
_HEADING_SEL = re.compile(r"(?:^|[\s,>+~])h[1-3](?![\w-])|\.[\w-]*(?:heading|title|headline|display)[\w-]*", re.I)
_BODY_SEL = re.compile(r"(?:^|[\s,>+~])(?:body|html|p)(?![\w-])", re.I)


def _first_family(decl: str) -> str | None:
    for raw in decl.split(","):
        name = raw.strip().strip("'\"").strip()
        if name and name.lower() not in _GENERIC and not name.startswith("var(") and len(name) <= 40:
            return name
    return None


def roles(css: str) -> dict:
    """{'heading', 'body'}: the family the CSS gives h1-h3 / heading classes, and the one it gives body / html / p. A role the CSS
    does not name stays None; nothing is guessed from how often a font appears."""
    counts: dict[str, dict[str, int]] = {"heading": {}, "body": {}}
    for sel, block in _RULE.findall(css or ""):
        decl = _FONT_DECL.search(block)
        family = _first_family(decl.group(1)) if decl else None
        if not family:
            continue
        for role, pattern in (("heading", _HEADING_SEL), ("body", _BODY_SEL)):
            if pattern.search(sel.strip()):
                counts[role][family] = counts[role].get(family, 0) + 1
    pick = lambda c: max(c.items(), key=lambda kv: (kv[1], kv[0]))[0] if c else None  # noqa: E731
    return {"heading": pick(counts["heading"]), "body": pick(counts["body"])}


_WEIGHT_DECL = re.compile(r"(?<![\w-])font-weight\s*:\s*([^;}{!]+)", re.I)
_STYLE_DECL = re.compile(r"(?<![\w-])font-style\s*:\s*([^;}{!]+)", re.I)
_WEIGHT_WORDS = {"normal": 400, "bold": 700}


def _weight(raw: str) -> int | None:
    """A weight the CSS states outright: 100-900 in steps of 100, or normal/bold. lighter, bolder and var() depend on the
    parent, so they are not reported."""
    t = raw.strip().lower()
    if t in _WEIGHT_WORDS:
        return _WEIGHT_WORDS[t]
    return int(t) if t.isdigit() and 100 <= int(t) <= 900 and int(t) % 100 == 0 else None


def role_styles(css: str) -> dict:
    """{'heading_weight', 'body_weight', 'heading_style', 'body_style'}: the weight and style the CSS gives h1-h3 / heading
    classes and body / html / p. Only what a rule states; a role with no such rule stays None."""
    weights: dict[str, dict[int, int]] = {"heading": {}, "body": {}}
    styles: dict[str, dict[str, int]] = {"heading": {}, "body": {}}
    for sel, block in _RULE.findall(css or ""):
        w = _WEIGHT_DECL.search(block)
        weight = _weight(w.group(1)) if w else None
        st = _STYLE_DECL.search(block)
        style = st.group(1).strip().lower() if st else None
        style = style if style in ("italic", "normal") else None
        if weight is None and style is None:
            continue
        for role, pattern in (("heading", _HEADING_SEL), ("body", _BODY_SEL)):
            if pattern.search(sel.strip()):
                if weight is not None:
                    weights[role][weight] = weights[role].get(weight, 0) + 1
                if style is not None:
                    styles[role][style] = styles[role].get(style, 0) + 1
    pick = lambda c: max(c.items(), key=lambda kv: (kv[1], kv[0]))[0] if c else None  # noqa: E731
    return {"heading_weight": pick(weights["heading"]), "body_weight": pick(weights["body"]),
            "heading_style": pick(styles["heading"]), "body_style": pick(styles["body"])}


def _is_neutral(h: str) -> bool:
    r, g, b = (int(h[i:i + 2], 16) for i in (1, 3, 5))
    return max(r, g, b) - min(r, g, b) < 18  # greys, white, black


def colors(css: str, limit: int = 5) -> dict:
    """{'primary', 'secondary', 'accent', 'palette'}. Named brand variables (--primary, --brand, --accent) win; otherwise the
    most-used non-grey colours. Never invents a colour the CSS does not contain."""
    named: dict[str, str] = {}
    for m in _VAR.finditer(css or ""):
        hit = _HEX.search(m.group(2))
        if hit:
            named.setdefault(m.group(1).lower(), _norm_hex(hit.group(0)))
    counts: dict[str, int] = {}
    for m in _HEX.finditer(css or ""):
        h = _norm_hex(m.group(0))
        if not _is_neutral(h):
            counts[h] = counts.get(h, 0) + 1
    ranked = [h for h, _ in sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))]
    palette: list[str] = []
    for h in [named.get("primary") or named.get("brand"), named.get("accent") or named.get("secondary"), *ranked]:
        if h and h not in palette:
            palette.append(h)
    primary = named.get("primary") or named.get("brand") or (palette[0] if palette else None)
    accent = named.get("accent") or named.get("secondary") or next((h for h in palette if h != primary), None)
    # A secondary colour is one the CSS names secondary, else the next-most-used colour that is neither the primary nor the accent.
    secondary = named.get("secondary") if named.get("secondary") not in (primary, accent) else None
    secondary = secondary or next((h for h in palette if h not in (primary, accent)), None)
    return {"primary": primary, "secondary": secondary, "accent": accent, "palette": palette[:limit]}


_BG_DECL = re.compile(r"(?<![\w-])background(?:-color)?\s*:\s*([^;}{!]+)", re.I)
_PAGE_SEL = re.compile(r"^(?:html|body|:root)$", re.I)


def background(css: str) -> str | None:
    """The colour the CSS gives the page itself (html / body / :root background), most-used first. Greys and white are kept: a white or
    dark page is the brand's background. None when no such rule states a hex colour."""
    counts: dict[str, int] = {}
    for sel, block in _RULE.findall(css or ""):
        if not any(_PAGE_SEL.match(part.strip()) for part in sel.split(",")):
            continue
        for m in _BG_DECL.finditer(block):
            hit = _HEX.search(m.group(1))
            if hit:
                h = _norm_hex(hit.group(0))
                counts[h] = counts.get(h, 0) + 1
    return max(counts.items(), key=lambda kv: (kv[1], kv[0]))[0] if counts else None


def from_computed(heading: dict | None, body: dict | None) -> dict:
    """What a browser reports for the first <h1>/<h2> and for <body> (getComputedStyle: fontFamily, fontWeight, fontStyle).
    Same keys as roles() and role_styles() together. A family list is read left to right and the first named, non-generic
    family wins, so a page that only shows a system font reports nothing for that role. Never guessed."""
    out: dict = {"heading": None, "body": None, "heading_weight": None, "body_weight": None, "heading_style": None, "body_style": None}
    for role, el in (("heading", heading), ("body", body)):
        if not isinstance(el, dict):
            continue
        out[role] = _first_family(str(el.get("family") or ""))
        weight = el.get("weight")
        out[role + "_weight"] = _weight(str(weight)) if weight is not None else None
        style = str(el.get("style") or "").strip().lower()
        out[role + "_style"] = style if style in ("italic", "normal") else None
    return out
