// Usage: PORT=5392 CHROMIUM_PATH=... node mp4endcard.mjs <outDir> <tone.wav>
// Real full MP4 export (production exportPersonalizedVideo) of a 150-frame, 30 fps project with an end card (from frame 105), with and without
// the optional `endCardLogoDelay`; also screenshots the live Player at frames 104..121 so the decoded MP4 frames can be compared with the preview.
import { chromium } from 'playwright'
import fs from 'node:fs'
const [out, wav] = process.argv.slice(2)
fs.mkdirSync(out, { recursive: true })
const brand = { businessName: 'Acme Plumbing', headline: 'Fast, friendly repairs', offer: '20% off this week', cta: 'Call 555-0100', phone: '555-0100', website: 'acme-plumbing.example' }
const audioUrl = 'data:audio/wav;base64,' + fs.readFileSync(wav).toString('base64')
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 1000, height: 1200 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${process.env.PORT ?? 5392}/`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
for (const d of [0, 2]) {
  const c = { id: `d${d}`, aspect: '16:9', brand, images: true, endCard: true, audioUrl, patch: d ? { endCardLogoDelay: d } : {} }
  const r = await page.evaluate((cc) => window.__exportVideo(cc), c)
  if (!r.ok) { console.log(c.id, 'FAILED', r.reason, r.error); continue }
  fs.writeFileSync(`${out}/d${d}.${r.ext}`, Buffer.from(r.b64, 'base64'))
  console.log(c.id, JSON.stringify({ ...r, b64: undefined }))
  for (let f = 104; f <= 121; f++) {
    await page.evaluate((cc) => window.__mount(cc), { ...c, frame: f })
    await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(500)
    const m = await page.evaluate(() => { const pl = [...document.querySelectorAll('#root div')].find((d) => d.getBoundingClientRect().width >= 900 && d.style.aspectRatio); const b = pl.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height } })
    await page.screenshot({ path: `${out}/prev-d${d}-f${f}.png`, clip: { x: m.x, y: m.y, width: m.w, height: m.h } })
  }
}
await browser.close()
