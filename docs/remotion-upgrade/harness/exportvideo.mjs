// Usage: node exportvideo.mjs <outDir> [caseId,...]  (vite dev server on :5199). Renders the real MP4/WebM via exportPersonalizedVideo.
import { chromium } from 'playwright'
import fs from 'node:fs'
const [outDir, ids] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const LONG = 'The International Association of Certified Heating, Ventilation and Air Conditioning Contractors of Greater Metropolitan Springfield'
const all = [
  { id: 'vid-medium-169', aspect: '16:9', brand: { businessName: 'Smith & Sons Plumbing and Heating', headline: 'Same-day repairs you can trust', offer: '20% off this week', cta: 'Book online today' } },
  { id: 'vid-long-916', aspect: '9:16', reflow: true, brand: { businessName: LONG, headline: 'Reliable comfort for every home and every season of the year', offer: 'Save $250 on any new system installed before the end of the month', cta: 'Request your free in-home estimate today' } },
]
const want = ids ? ids.split(',') : all.map((c) => c.id)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 1800 } })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${process.env.PORT ?? 5199}/`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
for (const c of all.filter((x) => want.includes(x.id))) {
  const r = await page.evaluate((cc) => window.__exportVideo(cc), c)
  if (!r.ok) { console.log(c.id, 'FAILED', r.reason, r.error, r.ms + 'ms'); continue }
  const f = `${outDir}/${c.id}.${r.ext}`
  fs.writeFileSync(f, Buffer.from(r.b64, 'base64'))
  console.log(c.id, JSON.stringify({ ...r, b64: undefined }), f)
}
await browser.close()
