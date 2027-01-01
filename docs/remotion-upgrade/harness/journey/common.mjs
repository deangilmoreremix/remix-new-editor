// Shared Playwright launcher for the journey scripts: real Chromium, every non-local request aborted and logged, AI/MuAPI URLs counted (must stay 0),
// the app's own /api/personalization/* calls answered by the per-script stub. Usage: see docs/remotion-upgrade/WORKFLOW_VERIFICATION.md.
import { chromium } from 'playwright'
import fs from 'node:fs'
export const FX = new URL('./fixtures', import.meta.url).pathname
export const BASE = process.env.BASE ?? 'http://127.0.0.1:5313' // the repo's own vite dev server (npx vite --port 5313)
const HOSTS = /^(127\.0\.0\.1|localhost)$/
export async function launch(outDir, opts = {}) {
  fs.mkdirSync(outDir, { recursive: true })
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] })
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true })
  const page = await ctx.newPage()
  const log = { requests: [], external: [], api: [], ai: [], pageErrors: [], consoleErrors: [], workarounds: [] }
  page.on('pageerror', (e) => log.pageErrors.push(e.message.slice(0, 300)))
  page.on('console', (m) => { if (process.env.DBG && /DBG/.test(m.text())) console.log(m.text().slice(0, 400)); if (m.type() === 'error') log.consoleErrors.push(m.text().slice(0, 200)) })
  const AI_RE = /muapi|openai|anthropic|api\.together|replicate|elevenlabs|fal\.run|fal\.ai|beam\.cloud|supabase\.co\/functions\/v1\/muapi|\/api\/(ai|muapi|generate|openai)|\/functions\/v1\/muapi-proxy|generate-image|text-to-speech/i
  const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const u = new URL(req.url())
    const local = HOSTS.test(u.hostname); const isApi = u.pathname.startsWith('/api/') || u.pathname.startsWith('/functions/')
    if ((!local || isApi) && AI_RE.test(req.url())) { log.ai.push(req.method() + ' ' + req.url()); return route.abort() }
    if (!HOSTS.test(u.hostname)) { if (u.protocol.startsWith('http')) log.external.push(req.method() + ' ' + req.url().slice(0, 150)); return route.abort() }
    if (u.pathname.startsWith('/__fx/')) { const f = FX + '/' + u.pathname.slice(6); return route.fulfill({ status: 200, path: f, headers: { 'access-control-allow-origin': '*' } }) }
    if (u.pathname.startsWith('/api/') || u.pathname.startsWith('/functions/')) {
      log.api.push(req.method() + ' ' + u.pathname + u.search)
      const h = opts.api?.(u.pathname, req, json, route, log)
      if (h) return h
      if (u.pathname === '/api/personalization/business-profiles') return json(route, { profiles: [], owner: null })
      return json(route, { error: 'not stubbed in journey harness' }, 404)
    }
    return route.continue()
  })
  return { browser, ctx, page, log }
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
