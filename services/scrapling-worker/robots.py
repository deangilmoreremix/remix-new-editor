"""
robots.txt parsing for the discovery worker (pure, no network).

Semantics follow RFC 9309: the group for the most specific matching
user-agent wins (falling back to `*`); within a group the longest matching
rule wins and `Allow` wins ties; `*` and a trailing `$` are supported.
Missing file (404/410) = allow all. Unreachable / server error = disallow all
(fail closed). `Crawl-delay` is exposed so the crawler can slow down.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Optional

AGENT_TOKENS = ("openhiggsboltbot", "scrapling")


@dataclass
class RobotsRules:
    rules: list[tuple[bool, str]] = field(default_factory=list)  # (allow, pattern)
    crawl_delay: Optional[float] = None
    sitemaps: list[str] = field(default_factory=list)
    disallow_all: bool = False

    def is_allowed(self, path: str) -> bool:
        if self.disallow_all:
            return False
        path = path or "/"
        best_len, best_allow = -1, True
        for allow, pattern in self.rules:
            if not pattern:
                continue  # empty Disallow = allow everything
            if _matches(pattern, path):
                n = len(pattern)
                if n > best_len or (n == best_len and allow):
                    best_len, best_allow = n, allow
        return best_allow


def _matches(pattern: str, path: str) -> bool:
    anchored = pattern.endswith("$")
    if anchored:
        pattern = pattern[:-1]
    rx = "".join(".*" if c == "*" else re.escape(c) for c in pattern)
    return re.match(rx + ("$" if anchored else ""), path) is not None


def parse_robots(body: str) -> RobotsRules:
    groups: list[tuple[list[str], list[tuple[bool, str]], Optional[float]]] = []
    agents: list[str] = []
    rules: list[tuple[bool, str]] = []
    delay: Optional[float] = None
    in_rules = False
    sitemaps: list[str] = []

    def flush() -> None:
        nonlocal agents, rules, delay, in_rules
        if agents:
            groups.append((agents, rules, delay))
        agents, rules, delay, in_rules = [], [], None, False

    for raw in body.splitlines():
        line = raw.split("#", 1)[0].strip()
        if ":" not in line:
            continue
        key, _, value = line.partition(":")
        key, value = key.strip().lower(), value.strip()
        if key == "user-agent":
            if in_rules:
                flush()
            agents.append(value.lower())
        elif key in ("allow", "disallow"):
            in_rules = True
            rules.append((key == "allow", value))
        elif key == "crawl-delay":
            in_rules = True
            try:
                delay = float(value)
            except ValueError:
                pass
        elif key == "sitemap" and value:
            sitemaps.append(value)
    flush()

    chosen = None
    for tokens in (AGENT_TOKENS, ("*",)):
        for ags, rls, dl in groups:
            if any(a == t or (t != "*" and t in a) for a in ags for t in tokens):
                chosen = (rls, dl)
                break
        if chosen:
            break
    rls, dl = chosen if chosen else ([], None)
    return RobotsRules(rules=rls, crawl_delay=dl, sitemaps=sitemaps)


def robots_from_response(status: Optional[int], body: str) -> RobotsRules:
    """None status = network failure."""
    if status is None or status >= 500 or status in (401, 403):
        return RobotsRules(disallow_all=True)
    if status in (404, 410) or status >= 400:
        return RobotsRules()
    return parse_robots(body)
