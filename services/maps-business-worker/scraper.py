"""Google Maps listing scraper (Playwright). Mirrors netlify/functions/_mapsBusinessScraper.cjs.

Approach ported from athm793/local-business-scraper (MIT): search -> scroll the results feed -> open each listing ->
read name / category / address / phone / website / rating / reviews / hours / coordinates.

Deliberately NOT included: the original's anti-detection layer (fingerprint spoofing, simulated mouse, UA rotation).
A consent wall, CAPTCHA or traffic block ends the scrape with blocked=True.
"""
from __future__ import annotations

import asyncio
import re
import time
from typing import Any
from urllib.parse import quote

MAX_LISTINGS = 15

EXTRACT_JS = """() => {
  const clean = (t) => String(t || '').replace(/[\\ue000-\\uf8ff]/g, '').replace(/\\s+/g, ' ').trim();
  const text = (el) => (el && el.textContent ? clean(el.textContent) : '');
  const label = (el) => (el ? clean((el.getAttribute('aria-label') || '').replace(/^[^:]*:\\s*/, '')) : '');
  const toCount = (raw) => { const m = String(raw || '').match(/(\\d[\\d.,]*)\\s*([KkMm])?/); if (!m) return null;
    let n = Number(m[1].replace(/,/g, '')); if (!Number.isFinite(n)) return null; if (m[2]) n *= /k/i.test(m[2]) ? 1000 : 1000000; return Math.round(n); };
  const q = (s) => document.querySelector(s);
  const addr = q('button[data-item-id="address"]'), phone = q('button[data-item-id^="phone:tel"]');
  const site = q('a[data-item-id="authority"]'), cat = q('button[jsaction*="category"]');
  const block = q('div.F7nice'), ratingEl = block ? block.querySelector('span[aria-hidden="true"]') : null;
  const main = q('[role="main"]') || document.body;
  let raw = '';
  const labelled = Array.from(document.querySelectorAll('[aria-label]')).map((e) => e.getAttribute('aria-label') || '')
    .find((l) => /\\d[\\d.,]*\\s*[KkMm]?\\s+reviews?\\b/i.test(l) && !/write|add/i.test(l));
  if (labelled) raw = (labelled.match(/\\d[\\d.,]*\\s*[KkMm]?(?=\\s+reviews?\\b)/i) || [''])[0];
  if (!raw) { const m = String(main.textContent || '').replace(/\\s+/g, ' ').match(/(\\d[\\d.,]*\\s*[KkMm]?)\\s+reviews?\\b/i); if (m) raw = m[1]; }
  if (!raw && block) { const m = text(block.parentElement || block).match(/\\(\\s*(\\d[\\d.,]*\\s*[KkMm]?)\\s*\\)/); if (m) raw = m[1]; }
  const hours = Array.from(document.querySelectorAll('table tr')).map((tr) => Array.from(tr.children).map((c) => text(c)).filter(Boolean).join(' ')).filter(Boolean).slice(0, 7).join('; ');
  const rt = text(ratingEl);
  return { name: text(q('h1')), category: text(cat), address: label(addr) || text(addr), phone: label(phone) || text(phone),
           website: site ? site.getAttribute('href') || '' : '', rating: rt ? Number(rt.replace(',', '.')) : null, reviewCount: toCount(raw), hours };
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


async def read_listing(page, href: str, left) -> dict[str, Any] | None:
    await page.goto(href, wait_until="domcontentloaded", timeout=int(min(8, max(1.5, left())) * 1000))
    await page.wait_for_selector("h1", timeout=int(min(4, max(0.5, left())) * 1000))
    try:  # expand the weekly hours (collapsed by default) and give the review count a moment to render
        expander = await page.query_selector('[aria-expanded="false"][jsaction*="openhours"]')
        if expander:
            await expander.click(timeout=800)
            await page.wait_for_function("() => document.querySelectorAll('table tr').length >= 2", timeout=1200)
    except Exception:
        pass
    try:
        await page.wait_for_function(
            "() => /\\d[\\d.,]*\\s*[KkMm]?\\s+reviews?\\b/i.test((document.querySelector('[role=\"main\"]') || document.body).textContent || '')",
            timeout=1500,
        )
    except Exception:
        pass
    data = await page.evaluate(EXTRACT_JS)
    if data and data.get("name"):
        return {**data, **(parse_coords(page.url) or {}), "placeUrl": page.url}
    return None


async def scrape(keyword: str, location: str, limit: int = 10, deadline_s: float = 40.0, concurrency: int = 3) -> dict[str, Any]:
    from playwright.async_api import async_playwright

    started = time.monotonic()
    left = lambda: deadline_s - (time.monotonic() - started)  # noqa: E731
    cap = max(1, min(MAX_LISTINGS, int(limit or 10)))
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
                try:  # the feed container renders before its result links do
                    await page.wait_for_selector('div[role="feed"] a[href*="/maps/place/"]', timeout=int(min(8, max(1, left() - 5)) * 1000))
                except Exception:
                    pass
                hrefs: list[str] = []
                for _ in range(5):
                    if left() < 8 or len(hrefs) >= cap:
                        break
                    hrefs = await page.eval_on_selector_all('div[role="feed"] a[href*="/maps/place/"]', "as => Array.from(new Set(as.map(a => a.href)))")
                    if len(hrefs) >= cap:
                        break
                    await page.evaluate("() => { const f = document.querySelector('div[role=\"feed\"]'); if (f) f.scrollBy(0, 1500); }")
                    await page.wait_for_timeout(500)
                hrefs = hrefs[:cap]
                results: list[dict[str, Any] | None] = [None] * len(hrefs)
                state = {"next": 0, "blocked": False}

                async def worker(p) -> None:
                    while not state["blocked"]:
                        i = state["next"]
                        state["next"] += 1
                        if i >= len(hrefs) or left() < 4.5:
                            return
                        try:
                            results[i] = await read_listing(p, hrefs[i], left)
                        except Exception:
                            body = await p.evaluate("() => document.body ? document.body.innerText.slice(0, 1500) : ''")
                            if detect_block(p.url, body):
                                state["blocked"] = True

                pages = [page] + [await ctx.new_page() for _ in range(max(0, min(concurrency, len(hrefs)) - 1))]
                await asyncio.gather(*(worker(p) for p in pages))
                return {"ok": True, "blocked": state["blocked"], "rows": [r for r in results if r]}
            finally:
                await browser.close()
    except Exception as exc:  # never raise to the caller
        return {"ok": False, "blocked": False, "rows": [], "error": str(exc)[:200]}
