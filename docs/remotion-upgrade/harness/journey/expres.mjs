import { chromium } from 'playwright'
import fs from 'node:fs'
fs.mkdirSync('o-expres', { recursive: true })
const LONG = 'The International Association of Certified Heating, Ventilation and Air Conditioning Contractors of Greater Metropolitan Springfield'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1000, height: 1800 } })
await page.route('**/*', (r) => { const u = r.request().url(); return /^https?:\/\/(127\.0\.0\.1|localhost)/.test(u) || u.startsWith('data:') || u.startsWith('blob:') ? r.continue() : r.abort() })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto('http://127.0.0.1:5313/docs/remotion-upgrade/harness/index.html', { waitUntil: 'load', timeout: 120000 })
await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 })
const out = []
for (const aspect of ['4:3', '21:9', '16:9'])
  for (const res of ['720p', '1080p']) {
    const c = { id: 'x', aspect, images: true, brand: { businessName: LONG, headline: 'Reliable comfort for every home', offer: '20% off this week', cta: 'Book online today' }, reflow: true }
    const r = await page.evaluate(([cc, rr]) => window.__exportVideoAt(cc, rr), [c, res])
    if (!r.ok) { console.log(aspect, res, 'FAILED', r.reason, r.error); out.push({ aspect, res, ok: false, error: r.error }); continue }
    const f = `o-expres/${aspect.replace(':', 'x')}-${res}.${r.ext}`; fs.writeFileSync(f, Buffer.from(r.b64, 'base64'))
    console.log(aspect, res, JSON.stringify({ ...r, b64: undefined }), f); out.push({ aspect, res, file: f, ...r, b64: undefined })
  }
fs.writeFileSync('o-expres/report.json', JSON.stringify(out, null, 1))
await browser.close()
