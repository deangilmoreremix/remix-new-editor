"""
SSRF safeguards for the Scrapling Beam worker.

Validates initial URLs, redirects, DNS resolution, and blocks:
- IPv4/IPv6 private networks (RFC1918, loopback, link-local, CGNAT, etc.)
- Cloud metadata addresses (169.254.169.254, metadata.google.internal, etc.)
- Loopback and link-local addresses
- Non-HTTP(S) schemes
- Embedded credentials

Respects robots.txt and stops on CAPTCHA / auth walls / explicit blocks.
No proxy rotation, no fingerprint spoofing, no access-control bypass.
"""

from __future__ import annotations

import ipaddress
import re
from typing import Optional

# ── Blocked host names (well-known internal / metadata names) ────────────────

BLOCKED_HOST_NAMES = {
    "localhost",
    "ip6-localhost",
    "ip6-loopback",
    "metadata",
    "metadata.google.internal",
    "metadata.goog",
    "instance-data",
}

BLOCKED_HOST_SUFFIXES = (
    ".localhost",
    ".local",
    ".localdomain",
    ".internal",
    ".intranet",
    ".corp",
    ".home",
    ".lan",
    ".onion",
    ".test",
    ".invalid",
    ".example",
)

# ── IPv4 private / reserved ranges ───────────────────────────────────────────

_PRIVATE_IPV4_NETS = [
    ipaddress.ip_network("0.0.0.0/8"),
    ipaddress.ip_network("10.0.0.0/8"),      # private
    ipaddress.ip_network("100.64.0.0/10"),   # CGNAT
    ipaddress.ip_network("127.0.0.0/8"),     # loopback
    ipaddress.ip_network("169.254.0.0/16"),  # link-local + metadata
    ipaddress.ip_network("172.16.0.0/12"),   # private (with Cloudflare exception below)
    ipaddress.ip_network("192.0.0.0/24"),
    ipaddress.ip_network("192.0.2.0/24"),    # TEST-NET-1
    ipaddress.ip_network("192.168.0.0/16"),  # private
    ipaddress.ip_network("198.18.0.0/15"),
    ipaddress.ip_network("198.51.100.0/24"), # TEST-NET-2
    ipaddress.ip_network("203.0.113.0/24"),  # TEST-NET-3
    ipaddress.ip_network("224.0.0.0/4"),     # multicast
    ipaddress.ip_network("240.0.0.0/4"),     # reserved
]

# Public CDN anycast ranges that fall inside RFC1918 private space and must
# NOT be blocked (e.g. Cloudflare 172.66.x.x).
_PUBLIC_CDN_EXCEPTIONS = [
    ipaddress.ip_network("172.66.0.0/16"),   # Cloudflare anycast
]

# ── IPv6 private / reserved ranges ───────────────────────────────────────────

_PRIVATE_IPV6_NETS = [
    ipaddress.ip_network("::/128"),           # unspecified (connects to this host)
    ipaddress.ip_network("::1/128"),          # loopback
    ipaddress.ip_network("100::/64"),         # discard-only
    ipaddress.ip_network("fe80::/10"),        # link-local
    ipaddress.ip_network("fc00::/7"),         # unique-local
    ipaddress.ip_network("ff00::/8"),         # multicast
    ipaddress.ip_network("2001::/32"),        # Teredo
    ipaddress.ip_network("2002::/16"),        # 6to4
    ipaddress.ip_network("64:ff9b::/96"),     # NAT64
]


class SSRFError(ValueError):
    """Raised when a URL is not a verifiable public destination."""


def _is_blocked_ipv4(addr: str) -> bool:
    try:
        ip = ipaddress.IPv4Address(addr)
    except ValueError:
        return False  # not an IPv4 address
    # Block RFC1918 private ranges, but allow public CDN anycast ranges
    # that fall inside them (e.g. Cloudflare 172.66.x.x).
    if any(ip in net for net in _PUBLIC_CDN_EXCEPTIONS):
        return False
    return any(ip in net for net in _PRIVATE_IPV4_NETS)


def _is_blocked_ipv6(addr: str) -> bool:
    try:
        ip = ipaddress.IPv6Address(addr)
    except ValueError:
        return False  # not an IPv6 address
    # ::ffff:10.0.0.1 and friends are IPv4 addresses in IPv6 clothing: judge the embedded IPv4.
    if ip.ipv4_mapped is not None:
        return _is_blocked_ipv4(str(ip.ipv4_mapped))
    return any(ip in net for net in _PRIVATE_IPV6_NETS)


def is_blocked_hostname(hostname: str) -> bool:
    """Structural hostname gate — no network I/O."""
    if not hostname:
        return True
    name = hostname.lower().strip("[]").rstrip(".")
    if len(name) > 253:
        return True
    if re.search(r"[\s\x00]", name):
        return True
    if name in BLOCKED_HOST_NAMES or name.endswith(BLOCKED_HOST_SUFFIXES):
        return True
    # IP literals are classified by address, not name.
    try:
        ipaddress.IPv4Address(name)
        return False  # caller must still classify the resolved address
    except ValueError:
        pass
    try:
        ipaddress.IPv6Address(name)
        return False
    except ValueError:
        pass
    # Single-label names are not public destinations.
    if "." not in name:
        return True
    labels = name.split(".")
    label_re = re.compile(r"^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$")
    return any(not label_re.match(l) for l in labels)


def is_blocked_address(address: str) -> bool:
    """Classify a resolved IP address."""
    return _is_blocked_ipv4(address) or _is_blocked_ipv6(address)


def _validate(url: str) -> tuple[str, str, list[str]]:
    """Validate a URL once. Returns (url, hostname, the public addresses the host name resolved to). Raises SSRFError on unsafe targets."""
    if not url or not isinstance(url, str):
        raise SSRFError("A URL is required")
    url = url.strip()
    if len(url) > 2048:
        raise SSRFError("URL exceeds maximum length")

    # Parse and require http/https scheme.
    scheme_match = re.match(r"^([a-z][a-z0-9+.-]*)://", url, re.IGNORECASE)
    if not scheme_match:
        raise SSRFError("Only http/https protocols are allowed")
    scheme = scheme_match.group(1).lower()
    if scheme not in ("http", "https"):
        raise SSRFError("Only http/https protocols are allowed")

    # Reject embedded credentials.
    at_idx = url.find("@")
    scheme_end = url.find("://") + 3
    if at_idx != -1 and scheme_end < at_idx:
        raise SSRFError("URLs with embedded credentials are not allowed")

    # Extract hostname.
    try:
        from urllib.parse import urlparse
        parsed = urlparse(url)
        hostname = (parsed.hostname or "").lower()
    except Exception:
        raise SSRFError("The URL could not be parsed")

    if not hostname:
        raise SSRFError("The URL has no host name")

    if is_blocked_hostname(hostname):
        raise SSRFError(f"Destination rejected: hostname '{hostname}' is not a public destination")

    # Resolve the hostname and classify the resolved IP address against private
    # ranges. DNS resolution may fail in sandboxed environments; in that case
    # reject the URL rather than risk an SSRF bypass.
    try:
        import socket
        addr_info = socket.getaddrinfo(hostname, None)
        addresses: list[str] = []
        for family, _, _, _, sockaddr in addr_info:
            ip = sockaddr[0]
            if is_blocked_address(ip):
                raise SSRFError(
                    f"Destination rejected: resolved IP '{ip}' is not a public destination"
                )
            if ip not in addresses:
                addresses.append(ip)
        if not addresses:
            raise SSRFError(f"Destination rejected: could not resolve host '{hostname}'")
    except socket.gaierror:
        raise SSRFError(f"Destination rejected: could not resolve host '{hostname}'")
    except SSRFError:
        raise
    except Exception:
        # Non-DNS errors: fail closed.
        raise SSRFError(f"Destination rejected: could not validate host '{hostname}'")

    return url, hostname, addresses


def validate_url(url: str) -> str:
    """Validate and normalize a URL for scraping. Raises SSRFError on unsafe targets."""
    return _validate(url)[0]


def validate_url_pinned(url: str) -> tuple[str, str, str]:
    """Validate a URL and return (url, hostname, address) from ONE name lookup. The caller connects to that address, so the
    connection cannot land somewhere the check did not see (a second lookup could return a different, private address)."""
    checked, hostname, addresses = _validate(url)
    return checked, hostname, addresses[0]


def validate_redirect(location: str, current_url: str) -> Optional[str]:
    """Validate a redirect Location header against the current URL context."""
    from urllib.parse import urljoin, urlparse

    try:
        absolute = urljoin(current_url, location)
    except Exception:
        return None
    try:
        validate_url(absolute)
    except SSRFError:
        return None
    return absolute


_SCRIPT_STYLE_RE = re.compile(r"<(script|style|noscript)\b.*?</\1>", re.I | re.S)
_TAG_RE = re.compile(r"<[^>]+>")
_TITLE_RE = re.compile(r"<title[^>]*>(.*?)</title>", re.I | re.S)

# A page that says one of these in its title is a block or challenge page.
_BLOCK_TITLES = (
    "just a moment", "attention required", "access denied", "403 forbidden", "429 too many requests",
    "are you a robot", "security check", "captcha", "verify you are human", "checking your browser",
)
# Phrases that mean a block when the page has almost no real content (a challenge or error page).
_BLOCK_PHRASES = (
    "captcha", "access denied", "unauthorized", "authentication required", "sign in to continue", "login to view",
    "rate limit", "too many requests", "bot detection", "verify you are human", "checking your browser",
    "enable javascript and cookies", "403 forbidden", "error 403", "error 429", "429 too many",
    "you have been blocked", "request blocked", "access blocked", "cloudflare ray id", "attention required",
)
# Markup that a challenge page carries. A normal page can include some of these too (a contact form with a
# CAPTCHA), so they only count on a page with almost no content.
_BLOCK_MARKERS = ("cf-chl", "challenge-platform", "cf-browser-verification", "g-recaptcha", "h-captcha", "px-captcha")
# A page with this much visible text is a real page, whatever it mentions in passing.
_REAL_PAGE_MIN_CHARS = 1500


def is_captcha_or_block(page_text: str) -> bool:
    """Heuristic: stop on CAPTCHA, auth walls and explicit blocks.

    Looks at what a visitor would read, not at every substring of the raw HTML: "cloudflare" in a script URL,
    "blocked drain" in a plumber's copy or "$429" in a price list must not count as a block. A title that names a
    block always counts; phrases and challenge markup count only on a page with almost no visible content."""
    raw = page_text or ""
    low = raw.lower()
    title = _TITLE_RE.search(low)
    title_text = title.group(1).strip() if title else ""
    if any(t in title_text for t in _BLOCK_TITLES):
        return True
    visible = re.sub(r"\s+", " ", _TAG_RE.sub(" ", _SCRIPT_STYLE_RE.sub(" ", low))).strip()
    if len(visible) >= _REAL_PAGE_MIN_CHARS:
        return False
    return any(p in visible for p in _BLOCK_PHRASES) or any(m in low for m in _BLOCK_MARKERS)
