"""Google Maps listing scraper (Playwright). Mirrors netlify/functions/_mapsBusinessScraper.cjs.

Approach ported from athm793/local-business-scraper (MIT): search -> scroll the results feed -> open each listing ->
read name / category / address / phone / website / rating / reviews / hours / coordinates.

Deliberately NOT included: the original's anti-detection layer (fingerprint spoofing, simulated mouse, UA rotation).
A consent wall, CAPTCHA or traffic block ends the scrape with blocked=True.
"""
from __future__ import annotations

import re
import time
from typing import Any
from urllib.parse import quote

MAX_LISTINGS = 15

EXTRACT_JS = """() => {
  const text = (el) => (el && el.textContent ? el.textContent.replace(/\\s+/g, ' ').trim() : '');
  const label = (el) => (el ? (el.getAttribute('aria-label') || '').replace(/^[^:]*:\\s*/, '').trim() : '');
  const q = (s) => document.querySelector(s);
  const addr = q('button[data-item-id="address"]'), phone = q('button[data-item-id^="phone:tel"]');
  const site = q('a[data-item-id="authority"]'), cat = q('button[jsaction*="category"]');
  const rating = q('div.F7nice span[aria-hidden="true"]'), reviews = q('div.F7nice span[aria-label*="review"]');
  const hours = Array.from(document.querySelectorAll('table tr')).map((tr) => text(tr)).filter(Boolean).slice(0, 7).join('; ');
  const rv = (reviews ? reviews.getAttribute('aria-label') || text(reviews) : '').replace(/[^\\d]/g, '');
  return { name: text(q('h1')), category: text(cat), address: label(addr) || text(addr), phone: label(phone) || text(phone),
           website: site ? site.getAttribute('href') || '' : '', rating: rating ? Number(text(rating).replace(',', '.')) : null,
           reviewCount: rv ? Number(rv) : null, hours };
}"""


def build_search_url(keyword: str, location: str) -> str:
    q = f"{keyword.strip()} in {location.strip()}".strip()
    return f"https://www.google.com/maps/search/{quote(q, safe='')}?hl=en&gl=us"


def detect_block(url: str, body_text: str) -> bool:
    u = (url or "").lower()
    if "consent.google." in u or "/sorry/" in u or "recaptcha" in u:
        return True
    t = (body_text or "").lower()
    return any(s in t for s in ("unusual traffic", "before you continue to google", "i'm not a robot", "not a robot"))


def parse_coords(url: str) -> dict[str, float] | None:
    m = re.search(r"!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)", url or "") or re.search(r"@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)", url or "")
    return {"latitude": float(m.group(1)), "longitude": float(m.group(2))} if m else None


async def scrape(keyword: str, location: str, limit: int = 10, deadline_s: float = 40.0) -> dict[str, Any]:
    from playwright.async_api import async_playwright

    started = time.monotonic()
    left = lambda: deadline_s - (time.monotonic() - started)  # noqa: E731
    cap = max(1, min(MAX_LISTINGS, int(limit or 10)))
    rows: list[dict[str, Any]] = []
    try:
        async with async_playwright() as pw:
            browser = await pw.chromium.launch(headless=True, args=["--no-sandbox", "--disable-dev-shm-usage"])
            try:
                ctx = await browser.new_context(locale="en-US", viewport={"width": 1280, "height": 900})
                page = await ctx.new_page()
                await page.goto(build_search_url(keyword, location), wait_until="domcontentloaded", timeout=15000)
                body = await page.evaluate("() => document.body ? document.body.innerText.slice(0, 2000) : ''")
                if detect_block(page.url, body):
                    return {"ok": True, "blocked": True, "rows": []}
                try:
                    await page.wait_for_selector('div[role="feed"]', timeout=10000)
                except Exception:
                    body = await page.evaluate("() => document.body ? document.body.innerText.slice(0, 2000) : ''")
                    return {"ok": True, "blocked": detect_block(page.url, body), "rows": []}
                hrefs: list[str] = []
                for _ in range(5):
                    if left() < 12 or len(hrefs) >= cap:
                        break
                    hrefs = await page.eval_on_selector_all('div[role="feed"] a[href*="/maps/place/"]', "as => Array.from(new Set(as.map(a => a.href)))")
                    if len(hrefs) >= cap:
                        break
                    await page.evaluate("() => { const f = document.querySelector('div[role=\"feed\"]'); if (f) f.scrollBy(0, 1500); }")
                    await page.wait_for_timeout(700)
                for href in hrefs[:cap]:
                    if left() < 4:
                        break
                    try:
                        await page.goto(href, wait_until="domcontentloaded", timeout=9000)
                        await page.wait_for_selector("h1", timeout=5000)
                        data = await page.evaluate(EXTRACT_JS)
                        if data and data.get("name"):
                            rows.append({**data, **(parse_coords(page.url) or {}), "placeUrl": page.url})
                    except Exception:
                        body = await page.evaluate("() => document.body ? document.body.innerText.slice(0, 1500) : ''")
                        if detect_block(page.url, body):
                            return {"ok": True, "blocked": True, "rows": rows}
            finally:
                await browser.close()
        return {"ok": True, "blocked": False, "rows": rows}
    except Exception as exc:  # never raise to the caller
        return {"ok": False, "blocked": False, "rows": rows, "error": str(exc)[:200]}
