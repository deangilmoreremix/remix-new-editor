'use strict'
/**
 * Google Maps business listing scraper, ported in approach from athm793/local-business-scraper (MIT):
 * search -> scroll the results feed -> open each listing -> read name/category/address/phone/website/rating/
 * reviews/hours/coordinates.
 *
 * Deliberately NOT ported: the original's anti-detection layer (fingerprint spoofing, simulated mouse, UA rotation).
 * If Google shows a consent wall, CAPTCHA or "unusual traffic" page, this stops and reports `blocked: true`.
 */

const MAX_LISTINGS_HARD_CAP = 15

function buildSearchUrl(keyword, location) {
  const q = `${String(keyword || '').trim()} in ${String(location || '').trim()}`.trim()
  return `https://www.google.com/maps/search/${encodeURIComponent(q)}?hl=en&gl=us`
}

/** True when the page is a consent wall, CAPTCHA, or traffic block rather than Maps results. */
function detectBlock(url, bodyText) {
  const u = String(url || '').toLowerCase()
  if (u.includes('consent.google.') || u.includes('/sorry/') || u.includes('recaptcha')) return true
  const t = String(bodyText || '').toLowerCase()
  return (
    t.includes('unusual traffic') ||
    t.includes('before you continue to google') ||
    t.includes("i'm not a robot") ||
    t.includes('not a robot')
  )
}

/** Reads `@lat,lng` or `!3dLAT!4dLNG` from a Maps URL. */
function parseCoordsFromUrl(url) {
  const s = String(url || '')
  let m = s.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/)
  if (!m) m = s.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/)
  if (!m) return null
  const latitude = Number(m[1])
  const longitude = Number(m[2])
  return Number.isFinite(latitude) && Number.isFinite(longitude) ? { latitude, longitude } : null
}

/**
 * Runs inside the page (serialised by Playwright), so it must be self-contained. Also unit-testable against jsdom
 * by calling it with a document.
 */
function extractListingFromDocument(doc) {
  const text = (el) => (el && el.textContent ? el.textContent.replace(/\s+/g, ' ').trim() : '')
  const label = (el) => (el ? (el.getAttribute('aria-label') || '').replace(/^[^:]*:\s*/, '').trim() : '')
  const h1 = doc.querySelector('h1')
  const addrBtn = doc.querySelector('button[data-item-id="address"]')
  const phoneBtn = doc.querySelector('button[data-item-id^="phone:tel"]')
  const siteLink = doc.querySelector('a[data-item-id="authority"]')
  const catBtn = doc.querySelector('button[jsaction*="category"]')
  const ratingEl = doc.querySelector('div.F7nice span[aria-hidden="true"]')
  const reviewsEl = doc.querySelector('div.F7nice span[aria-label*="review"]')
  const hoursRows = Array.from(doc.querySelectorAll('table tr'))
    .map((tr) => Array.from(tr.children).map((c) => text(c)).filter(Boolean).join(' '))
    .filter(Boolean)
  // Review count: aria-label "1,234 reviews", else the "(1,234)" next to the rating, else any reviews button label.
  const ratingBlock = doc.querySelector('div.F7nice')
  const paren = ratingBlock ? (text(ratingBlock).match(/\(([\d,.]+[KkMm]?)\)/) || [])[1] : ''
  const btn = doc.querySelector('button[aria-label*="reviews"], span[aria-label*="reviews"]')
  const reviewsRaw = (reviewsEl ? reviewsEl.getAttribute('aria-label') || text(reviewsEl) : '') || (btn ? btn.getAttribute('aria-label') : '') || paren || ''
  const reviewsText = String(reviewsRaw).replace(/[^\d]/g, '')
  return {
    name: text(h1),
    category: text(catBtn),
    address: label(addrBtn) || text(addrBtn),
    phone: label(phoneBtn) || text(phoneBtn),
    website: siteLink ? siteLink.getAttribute('href') || '' : '',
    rating: ratingEl ? Number(text(ratingEl).replace(',', '.')) : null,
    reviewCount: reviewsText ? Number(reviewsText) : null,
    hours: hoursRows.slice(0, 7).join('; '),
  }
}

/**
 * Scrapes up to `limit` listings with an already launched Playwright browser.
 * Returns { ok, blocked, rows, error }. Never throws.
 */
async function scrapeMapsListings(browser, { keyword, location, limit = 10, deadlineMs = 22000, debug = false }) {
  const debugOut = []
  const startedAt = Date.now()
  const timeLeft = () => deadlineMs - (Date.now() - startedAt)
  const max = Math.max(1, Math.min(MAX_LISTINGS_HARD_CAP, Number(limit) || 10))
  let context
  try {
    context = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 900 } })
    const page = await context.newPage()
    await page.goto(buildSearchUrl(keyword, location), { waitUntil: 'domcontentloaded', timeout: Math.min(12000, timeLeft()) })
    const bodyText = await page.evaluate(() => (document.body ? document.body.innerText.slice(0, 2000) : ''))
    if (detectBlock(page.url(), bodyText)) return { ok: true, blocked: true, rows: [] }

    try {
      await page.waitForSelector('div[role="feed"]', { timeout: Math.min(8000, Math.max(1000, timeLeft())) })
    } catch {
      const t = await page.evaluate(() => (document.body ? document.body.innerText.slice(0, 2000) : ''))
      return { ok: true, blocked: detectBlock(page.url(), t), rows: [] }
    }

    let hrefs = []
    for (let i = 0; i < 4 && timeLeft() > 9000 && hrefs.length < max; i += 1) {
      hrefs = await page.$$eval('div[role="feed"] a[href*="/maps/place/"]', (as) => Array.from(new Set(as.map((a) => a.href))))
      if (hrefs.length >= max) break
      await page.evaluate(() => { const f = document.querySelector('div[role="feed"]'); if (f) f.scrollBy(0, 1500) })
      await page.waitForTimeout(700)
    }
    hrefs = hrefs.slice(0, max)

    const rows = []
    for (const href of hrefs) {
      if (timeLeft() < 3500) break
      try {
        await page.goto(href, { waitUntil: 'domcontentloaded', timeout: Math.min(8000, timeLeft()) })
        await page.waitForSelector('h1', { timeout: Math.min(4000, Math.max(500, timeLeft())) })
        const data = await page.evaluate(`(${extractListingFromDocument.toString()})(document)`)
        const coords = parseCoordsFromUrl(page.url())
        if (debug && debugOut.length < 2) {
          // Internal diagnostics only (worker is behind the internal secret): the markup around rating, reviews and hours.
          debugOut.push(await page.evaluate(() => {
            const clean = (el) => (el ? el.outerHTML.replace(/<(script|style|svg)[\s\S]*?<\/\1>/gi, '').replace(/\s+/g, ' ').slice(0, 1800) : null)
            const q = (s) => document.querySelector(s)
            const oh = q('[data-item-id="oh"]') || q('[aria-label*="hours" i]')
            const rate = q('div.F7nice') || q('[role="img"][aria-label*="star" i]')
            return {
              rating: clean(rate && rate.parentElement ? rate.parentElement : rate),
              hours: clean(oh && oh.parentElement ? oh.parentElement : oh),
              reviewLabels: Array.from(document.querySelectorAll('[aria-label]')).map((e) => e.getAttribute('aria-label')).filter((l) => /review|star/i.test(l)).slice(0, 8),
              hoursLabels: Array.from(document.querySelectorAll('[aria-label]')).map((e) => e.getAttribute('aria-label')).filter((l) => /(monday|sunday)/i.test(l)).slice(0, 4),
            }
          }))
        }
        if (data && data.name) rows.push({ ...data, ...(coords || {}), placeUrl: page.url() })
      } catch (e) {
        const t = await page.evaluate(() => (document.body ? document.body.innerText.slice(0, 1500) : '')).catch(() => '')
        if (detectBlock(page.url(), t)) return { ok: true, blocked: true, rows }
      }
    }
    return { ok: true, blocked: false, rows, ...(debug ? { debug: debugOut } : {}) }
  } catch (e) {
    return { ok: false, blocked: false, rows: [], error: e && e.message ? String(e.message).slice(0, 200) : 'scrape failed' }
  } finally {
    try { if (context) await context.close() } catch { /* ignore */ }
  }
}

module.exports = { MAX_LISTINGS_HARD_CAP, buildSearchUrl, detectBlock, parseCoordsFromUrl, extractListingFromDocument, scrapeMapsListings }
