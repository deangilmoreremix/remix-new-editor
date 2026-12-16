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


# ── Challenge / auth-wall detection ──────────────────────────────────────────
# The old check searched the whole page for words such as "cloudflare", "403" or "blocked", so a normal page that merely MENTIONED them
# (a CDN logo, "since 1403", a blog about blocked drains) stopped the crawl. A real challenge page is identified by:
#   1. markers that only a challenge interstitial carries (vendor script paths, challenge form ids, vendor page titles), or
#   2. a short visible body combined with a block status code or a block/auth phrase, or
#   3. a CAPTCHA widget on a page that has almost no other content.
# A full page with a reCAPTCHA contact form, a login link or the word "Cloudflare" in its copy is NOT a challenge.

CHALLENGE_STATUSES = frozenset({401, 403, 429, 503})

# Present only on a vendor interstitial; safe to trust at any page size.
_STRONG_MARKERS = (
    "/cdn-cgi/challenge-platform/",
    "cf-browser-verification",
    "cf_chl_opt",
    "cf-chl-bypass",
    "id=\"challenge-form\"",
    "id=\"challenge-running\"",
    "id=\"cf-challenge-running\"",
    "id=\"cf-please-wait\"",
    "captcha-delivery.com",  # DataDome
    "px-captcha",  # PerimeterX / HUMAN
    "_incapsula_resource",
    "/_sec/cp_challenge/",
    "awswaf.com/",  # AWS WAF captcha
)
_CHALLENGE_TITLES = (
    "just a moment",
    "attention required",
    "access denied",
    "are you a robot",
    "pardon our interruption",
    "checking your browser",
    "ddos protection by",
    "security check",
    "verify you are human",
    "human verification",
)
_BLOCK_PHRASES = (
    "unauthorized",
    "authentication required",
    "login to view",
    "enable javascript and cookies",
    "403 forbidden",
    "error 403",
    "error 429",
    "429 too many",
    "request blocked",
    "access blocked",
    "cloudflare ray id",
    "attention required",
    "checking your browser",
    "access denied",
    "verify you are human",
    "verify that you are human",
    "are you a robot",
    "enable javascript and cookies to continue",
    "checking your browser before accessing",
    "unusual traffic from your computer",
    "request unsuccessful",
    "you have been blocked",
    "has been blocked",
    "automated access",
    "bot detection",
    "too many requests",
    "rate limit",
    "captcha",
    "forbidden",
)
_AUTH_PHRASES = ("sign in to continue", "log in to continue", "login to continue", "login to view", "log in to view", "authentication required", "unauthorized")
# Titles that only ever name a block page: they count at any page size (a real page is never titled "Access Denied").
_ALWAYS_BLOCK_TITLES = ("just a moment", "attention required", "access denied", "403 forbidden", "429 too many requests", "are you a robot", "pardon our interruption", "checking your browser")
# Markup a challenge page carries; a normal page can include some (a contact form with a CAPTCHA), so they count only on a page with almost no content.
_BLOCK_MARKERS = ("cf-chl", "challenge-platform", "cf-browser-verification", "g-recaptcha", "h-captcha", "px-captcha")
_CAPTCHA_WIDGETS = ("g-recaptcha", "h-captcha", "cf-turnstile", "recaptcha/api", "hcaptcha.com", "challenges.cloudflare.com/turnstile")

_SCRIPT_STYLE = re.compile(r"<(script|style|noscript)\b[^>]*>.*?</\1\s*>", re.I | re.S)
_TAGS = re.compile(r"<[^>]+>")
_TITLE = re.compile(r"<title[^>]*>(.*?)</title>", re.I | re.S)

# Visible-text sizes (characters). A challenge/error stub is a few sentences at most; a real page is far longer.
TINY_BODY_CHARS = 400
SHORT_BODY_CHARS = 1200


def visible_text(html: str) -> str:
    text = _TAGS.sub(" ", _SCRIPT_STYLE.sub(" ", html or ""))
    return re.sub(r"\s+", " ", text).strip()


def detect_challenge(page_html: str, status: Optional[int] = None) -> Optional[str]:
    """Return why the page is a CAPTCHA / bot challenge / auth wall / block page, or None for a normal page.
    `status` is the HTTP status when known. Pure and cheap; never raises."""
    raw = page_html or ""
    low = raw.lower()
    text = visible_text(raw)
    tl = text.lower()
    size = len(text)
    title_match = _TITLE.search(raw)
    title = re.sub(r"\s+", " ", title_match.group(1)).strip().lower() if title_match else ""

    for marker in _STRONG_MARKERS:
        if marker in low and size < 3000:
            return f"challenge-marker:{marker.strip('/\"= ')}"
    if title and any(title.startswith(t) for t in _ALWAYS_BLOCK_TITLES):
        return f"challenge-title:{title[:40]}"
    if title and size < SHORT_BODY_CHARS:
        for t in _CHALLENGE_TITLES:
            if title.startswith(t) or (t in title and "cloudflare" in title):
                return f"challenge-title:{t}"
    if status == 401:
        return "http-401"
    block_status = status in CHALLENGE_STATUSES
    if block_status and size < TINY_BODY_CHARS:
        return f"http-{status}-empty-body"
    if block_status and size < SHORT_BODY_CHARS and any(p in tl for p in _BLOCK_PHRASES + _AUTH_PHRASES):
        return f"http-{status}-block-page"
    if size < TINY_BODY_CHARS:
        if any(w in low for w in _CAPTCHA_WIDGETS) or any(w in low for w in _BLOCK_MARKERS):
            return "captcha-widget-on-empty-page"
        if any(p in tl for p in _BLOCK_PHRASES):
            return "block-phrase-on-empty-page"
        if any(p in tl for p in _AUTH_PHRASES) and ('type="password"' in low or "type='password'" in low or "sign in" in tl or "log in" in tl):
            return "auth-wall"
    return None


def is_captcha_or_block(page_text: str, status: Optional[int] = None) -> bool:
    """True when the page is a real challenge / auth wall / block page (see detect_challenge)."""
    return detect_challenge(page_text, status) is not None
