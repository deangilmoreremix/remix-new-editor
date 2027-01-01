// Usage: BASE=... CHROMIUM_PATH=... node stage2cap.mjs <out.json>   Captions (plain and Studio) dragged to the lowest allowed height (positionY 0.96): do they stay inside the frame / 2% margin?
import { chromium } from 'playwright'
import fs from 'node:fs'
const out = process.argv[2]
const BASE = process.env.BASE ?? 'http://127.0.0.1:5182'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } })
page.on('pageerror', (e) => console.log('pageerror', e.message.slice(0, 200)))
await page.route('**/*', (r) => (/^https?:\/\/(127\.0\.0\.1|localhost)/.test(r.request().url()) ? r.continue() : r.abort()))
await page.goto(`${BASE}/stage2.html`, { waitUntil: 'load' }); await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 })
const TEXT = process.env.CAPTEXT ?? 'We fix heating and cooling the same day you call us'
const res = []
for (const aspect of (process.env.ASPECTS ?? '16:9,9:16,1:1,4:5,4:3,21:9').split(',')) for (const kind of ['plain', 'studio']) for (const positionY of [0.96, 0.04]) {
  const c = { aspect, kind, text: TEXT, positionY, box: kind === 'plain' }
  const r = await page.evaluate((c) => window.__runCaption(c), c).catch((e) => ({ case: c, error: String(e).slice(0, 300) }))
  res.push(r)
  const f = r.export?.footprint, ink = r.export?.ink, H = r.frame?.[1], W = r.frame?.[0], my = r.safeMarginPx?.[1]
  console.log(aspect.padEnd(5), kind.padEnd(7), 'posY', positionY, '| dom', r.dom ? `${Math.round(r.dom.t)}-${Math.round(r.dom.b)}` : '-', '| ink', ink ? `${ink.t}-${ink.b}` : '-', '| footprint', f ? `${f.t}-${f.b}` : '-', 'of', H, 'margin', my?.toFixed(1), (f && (f.b > H - my || f.t < my)) ? 'PAST SAFE MARGIN' : '', (f && (f.b > H || f.t < 0)) ? 'CUT OFF' : '', r.error ?? '')
}
fs.writeFileSync(out, JSON.stringify(res, null, 1)); await browser.close()
