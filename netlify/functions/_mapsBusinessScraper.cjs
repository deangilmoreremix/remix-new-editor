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
  const clean = (t) => String(t || '').replace(/[-]/g, '').replace(/\s+/g, ' ').trim()
  const text = (el) => (el && el.textContent ? clean(el.textContent) : '')
  const label = (el) => (el ? clean((el.getAttribute('aria-label') || '').replace(/^[^:]*:\s*/, '')) : '')
  const toCount = (raw) => {
    const m = String(raw || '').match(/(\d[\d.,]*)\s*([KkMm])?/)
    if (!m) return null
    let n = Number(m[1].replace(/,/g, ''))
    if (!Number.isFinite(n)) return null
    if (m[2]) n *= /k/i.test(m[2]) ? 1000 : 1000000
    return Math.round(n)
  }
  const h1 = doc.querySelector('h1')
  const addrBtn = doc.querySelector('button[data-item-id="address"]')
  const phoneBtn = doc.querySelector('button[data-item-id^="phone:tel"]')
  const siteLink = doc.querySelector('a[data-item-id="authority"]')
  const catBtn = doc.querySelector('button[jsaction*="category"]')
  const ratingBlock = doc.querySelector('div.F7nice')
  const ratingEl = ratingBlock ? ratingBlock.querySelector('span[aria-hidden="true"]') : null
  const ratingText = text(ratingEl)
  const main = doc.querySelector('[role="main"]') || doc.body
  // Review count, most specific source first: an aria-label like "1,234 reviews", then "1,234 reviews" in the main
  // panel's text, then "(1,234)" printed next to the rating.
  let reviewsRaw = ''
  const labelled = Array.from(doc.querySelectorAll('[aria-label]'))
    .map((e) => e.getAttribute('aria-label') || '')
    .find((l) => /\d[\d.,]*\s*[KkMm]?\s+reviews?\b/i.test(l) && !/write|add/i.test(l))
  if (labelled) reviewsRaw = (labelled.match(/\d[\d.,]*\s*[KkMm]?(?=\s+reviews?\b)/i) || [''])[0]
  if (!reviewsRaw && main) {
    const m = String(main.textContent || '').replace(/\s+/g, ' ').match(/(\d[\d.,]*\s*[KkMm]?)\s+reviews?\b/i)
    if (m) reviewsRaw = m[1]
  }
  if (!reviewsRaw && ratingBlock) {
    const scope = ratingBlock.parentElement || ratingBlock
    const m = text(scope).match(/\(\s*(\d[\d.,]*\s*[KkMm]?)\s*\)/)
    if (m) reviewsRaw = m[1]
  }
  // Opening hours: every day of the week (the table is filled once the hours are expanded); otherwise whatever rows show.
  const hoursRows = Array.from(doc.querySelectorAll('table tr'))
    .map((tr) => Array.from(tr.children).map((c) => text(c)).filter(Boolean).join(' '))
    .filter(Boolean)
  return {
    name: text(h1),
    category: text(catBtn),
    address: label(addrBtn) || text(addrBtn),
    phone: label(phoneBtn) || text(phoneBtn),
    website: siteLink ? siteLink.getAttribute('href') || '' : '',
    rating: ratingText ? Number(ratingText.replace(',', '.')) : null,
    reviewCount: toCount(reviewsRaw),
    hours: hoursRows.slice(0, 7).join('; '),
  }
}

/** Opens one listing page and reads it. Never throws; returns null when the page is not a readable listing. */
async function readListing(page, href, timeLeft) {
  await page.goto(href, { waitUntil: 'domcontentloaded', timeout: Math.min(8000, Math.max(1500, timeLeft())) })
  await page.waitForSelector('h1', { timeout: Math.min(4000, Math.max(500, timeLeft())) })
  // Expand the weekly hours (collapsed by default, so only today shows) and give the review count a moment to render.
  try {
    const expander = await page.$('[aria-expanded="false"][jsaction*="openhours"]')
    if (expander) {
      await expander.click({ timeout: 800 })
      await page.waitForFunction(() => document.querySelectorAll('table tr').length >= 2, null, { timeout: 1200 })
    }
  } catch { /* hours stay as shown */ }
  try {
    await page.waitForFunction(
      () => /\d[\d.,]*\s*[KkMm]?\s+reviews?\b/i.test((document.querySelector('[role="main"]') || document.body).textContent || ''),
      null,
      { timeout: 1500 },
    )
  } catch { /* the count may simply not be shown */ }
  const data = await page.evaluate(`(${extractListingFromDocument.toString()})(document)`)
  return { data, coords: parseCoordsFromUrl(page.url()), url: page.url() }
}

/**
 * Scrapes up to `limit` listings with an already launched Playwright browser; listings are opened a few at a time.
 * Returns { ok, blocked, rows, error }. Never throws.
 */
async function scrapeMapsListings(browser, { keyword, location, limit = 10, deadlineMs = 22000, debug = false, concurrency = 3, sink = null }) {
  const startedAt = Date.now()
  const timeLeft = () => deadlineMs - (Date.now() - startedAt)
  const max = Math.max(1, Math.min(MAX_LISTINGS_HARD_CAP, Number(limit) || 10))
  const debugOut = []
  const timings = {}
  const mark = (k) => { timings[k] = Date.now() - startedAt }
  let context
  try {
    context = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 900 } })
    const page = await context.newPage()
    await page.goto(buildSearchUrl(keyword, location), { waitUntil: 'domcontentloaded', timeout: Math.min(12000, timeLeft()) })
    mark('searchLoaded')
    const bodyText = await page.evaluate(() => (document.body ? document.body.innerText.slice(0, 2000) : ''))
    if (detectBlock(page.url(), bodyText)) return { ok: true, blocked: true, rows: [] }

    try {
      await page.waitForSelector('div[role="feed"]', { timeout: Math.min(8000, Math.max(1000, timeLeft())) })
    } catch {
      const t = await page.evaluate(() => (document.body ? document.body.innerText.slice(0, 2000) : ''))
      return { ok: true, blocked: detectBlock(page.url(), t), rows: [] }
    }

    // The feed container renders before its result links do, so wait for the links themselves.
    try {
      await page.waitForSelector('div[role="feed"] a[href*="/maps/place/"]', { timeout: Math.min(8000, Math.max(1000, timeLeft() - 5000)) })
    } catch { /* fall through: the loop below reports zero listings */ }
    let hrefs = []
    for (let i = 0; i < 4 && timeLeft() > 6000 && hrefs.length < max; i += 1) {
      hrefs = await page.$$eval('div[role="feed"] a[href*="/maps/place/"]', (as) => Array.from(new Set(as.map((a) => a.href))))
      if (hrefs.length >= max) break
      await page.evaluate(() => { const f = document.querySelector('div[role="feed"]'); if (f) f.scrollBy(0, 1500) })
      await page.waitForTimeout(500)
    }
    hrefs = hrefs.slice(0, max)
    mark('hrefs')
    timings.hrefCount = hrefs.length

    const results = new Array(hrefs.length).fill(null)
    let blocked = false
    let next = 0
    const worker = async (workerPage) => {
      while (!blocked) {
        const index = next
        next += 1
        if (index >= hrefs.length || timeLeft() < 4500) return
        try {
          const read = await readListing(workerPage, hrefs[index], timeLeft)
          if (debug && index < 2) {
            debugOut.push(await workerPage.evaluate(() => {
              const main = document.querySelector('[role="main"]') || document.body
              const lines = (main.innerText || '').split('\n').map((l) => l.trim()).filter((l) => /review|\(\d/i.test(l)).slice(0, 8)
              return { reviewLines: lines, labels: Array.from(document.querySelectorAll('[aria-label]')).map((e) => e.getAttribute('aria-label')).filter((l) => /review/i.test(l)).slice(0, 8), hoursRows: document.querySelectorAll('table tr').length }
            }))
          }
          if (read.data && read.data.name) {
            results[index] = { ...read.data, ...(read.coords || {}), placeUrl: read.url }
            // Lets the caller return what was gathered so far if it has to stop waiting.
            if (sink) sink.rows.push(results[index])
          }
        } catch (e) {
          const t = await workerPage.evaluate(() => (document.body ? document.body.innerText.slice(0, 1500) : '')).catch(() => '')
          if (detectBlock(workerPage.url(), t)) blocked = true
        }
      }
    }
    const pages = [page]
    for (let i = 1; i < Math.min(concurrency, hrefs.length); i += 1) pages.push(await context.newPage())
    await Promise.all(pages.map((p) => worker(p)))
    const rows = results.filter(Boolean)
    mark('done')
    return { ok: true, blocked, rows, ...(debug ? { debug: debugOut, timings } : {}) }
  } catch (e) {
    return { ok: false, blocked: false, rows: [], error: e && e.message ? String(e.message).slice(0, 200) : 'scrape failed' }
  } finally {
    try { if (context) await context.close() } catch { /* ignore */ }
  }
}

module.exports = { MAX_LISTINGS_HARD_CAP, buildSearchUrl, detectBlock, parseCoordsFromUrl, extractListingFromDocument, scrapeMapsListings }
