'use strict'
/**
 * Maps business enrichment worker (opt-in: ENABLE_MAPS_BUSINESS_SOURCE=true).
 * Internal only: requires the same x-internal-service-token as personalization-browser-discovery.
 * Uses the same serverless Chromium stack. No anti-detection: a consent wall/CAPTCHA returns { blocked: true }.
 */
const { scrapeMapsListings } = require('./_mapsBusinessScraper.cjs')

// Same resolution as the API route (shims/internalSecret.ts): explicit secret, else one derived from the service key.
function resolveSecret() {
  const explicit = process.env.INTERNAL_FUNCTION_SECRET || process.env.PERSONALIZATION_DISCOVERY_SECRET
  if (explicit) return explicit
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!key) return ''
  return require('node:crypto').createHmac('sha256', key).update('remix-internal-function-secret').digest('hex')
}
const INTERNAL_FUNCTION_SECRET = resolveSecret()

function json(statusCode, payload) {
  return { statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }
}

function secretOk(event) {
  if (!INTERNAL_FUNCTION_SECRET) return false
  const provided = (event.headers || {})['x-internal-service-token']
  if (!provided) return false
  const a = Buffer.from(String(provided), 'utf8')
  const b = Buffer.from(INTERNAL_FUNCTION_SECRET, 'utf8')
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i]
  return diff === 0
}

async function launchBrowser() {
  const { chromium } = require('playwright-core')
  let executablePath
  let args = ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
  try {
    const { default: Chromium } = await import('@sparticuz/chromium')
    if (typeof Chromium.setupLambdaEnvironment === 'function') {
      const { tmpdir } = require('node:os')
      const { join } = require('node:path')
      Chromium.setupLambdaEnvironment(join(tmpdir(), 'al2023', 'lib'))
    }
    if (process.platform !== 'darwin') executablePath = await Chromium.executablePath()
    if (Array.isArray(Chromium.args)) args = Chromium.args
  } catch { /* fall back to a playwright-managed browser */ }
  return chromium.launch({ headless: true, executablePath, args })
}

function createHandler(overrides = {}) {
  const deps = { launchBrowser, scrapeMapsListings, ...overrides }
  return async function handler(event) {
    if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' })
    if (process.env.ENABLE_MAPS_BUSINESS_SOURCE !== 'true') return json(404, { ok: false, enabled: false, rows: [] })
    if (!INTERNAL_FUNCTION_SECRET) return json(503, { error: 'Worker is not configured' })
    if (!secretOk(event)) return json(401, { error: 'Internal dispatch secret required' })
    let body
    try { body = JSON.parse(event.body || '{}') } catch { return json(400, { error: 'Body must be JSON' }) }
    const keyword = String(body.keyword || '').trim().slice(0, 120)
    const location = String(body.location || '').trim().slice(0, 200)
    if (!keyword || !location) return json(400, { error: 'keyword and location are required' })
    // Netlify's gateway answers 504 after ~30s without a response, and Chromium's cold start is slow, so stop waiting
    // at a hard wall-clock limit and return whatever listings were read by then.
    const HARD_LIMIT_MS = 25000
    const startedAt = Date.now()
    const sink = { rows: [] }
    let browser
    let timer
    try {
      const work = (async () => {
        browser = await deps.launchBrowser()
        const launchedMs = Date.now() - startedAt
        const result = await deps.scrapeMapsListings(browser, { keyword, location, limit: body.limit || 6, deadlineMs: Math.max(5000, HARD_LIMIT_MS - launchedMs - 2500), debug: body.debug === true, detail: body.detail === true, sink })
        return body.debug === true ? { ...result, launchedMs } : result
      })()
      const stop = new Promise((resolve) => { timer = setTimeout(() => resolve({ ok: true, blocked: false, rows: sink.rows, partial: true }), HARD_LIMIT_MS) })
      return json(200, await Promise.race([work, stop]))
    } catch (e) {
      return json(200, { ok: false, blocked: false, rows: sink.rows, error: e && e.message ? String(e.message).slice(0, 200) : 'launch failed' })
    } finally {
      clearTimeout(timer)
      // Do not wait on the browser: a slow close must not delay the response.
      if (browser) browser.close().catch(() => {})
    }
  }
}

module.exports = { createHandler, handler: createHandler() }
