// Usage: PORT=5374 CHROMIUM_PATH=... node ecexport.mjs <outDir> [from] [to]
// Preview (Player) and export-still of the end card's fade window, with and without the logo delay: <id>-preview.png / -export.png
import { chromium } from 'playwright'
import fs from 'node:fs'
const [out, from = '100', to = '124'] = process.argv.slice(2)
fs.mkdirSync(out, { recursive: true })
const brand = { businessName: 'Acme Plumbing', headline: 'Fast, friendly repairs', offer: '20% off this week', cta: 'Call 555-0100', phone: '555-0100', website: 'acme-plumbing.example' }
const cases = []
for (const d of [0, 2]) for (let f = +from; f <= +to; f++) cases.push({ id: `d${d}-f${f}`, aspect: '16:9', brand, images: true, endCard: true, frame: f, patch: d ? { endCardLogoDelay: d } : {} })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 1200 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${process.env.PORT ?? 5374}/`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const meta = []
for (const c of cases) {
  await page.evaluate((cc) => window.__mount(cc), c)
  await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(700)
  const m = await page.evaluate(() => {
    const player = [...document.querySelectorAll('#root div')].find((d) => d.getBoundingClientRect().width >= 900 && d.style.aspectRatio)
    const fr = player.getBoundingClientRect(); const s = window.__lastProps.settings
    return { x: fr.left, y: fr.top, w: fr.width, h: fr.height, delay: s.endCardLogoDelay ?? 0, dur: s.durationInFrames, fps: s.fps, card: !!player.querySelector('[data-pz-end-card]') }
  })
  await page.screenshot({ path: `${out}/${c.id}-preview.png`, clip: { x: m.x, y: m.y, width: m.w, height: m.h } })
  const cap = await page.evaluate((cc) => window.__capture(cc), c)
  if (!cap.ok) { console.log(c.id, 'export FAILED', cap.error); continue }
  fs.writeFileSync(`${out}/${c.id}-export.png`, Buffer.from(cap.png, 'base64'))
  meta.push({ id: c.id, ...m, exportSize: [cap.width, cap.height] }); console.log(c.id, m.delay, m.card)
}
fs.writeFileSync(`${out}/meta.json`, JSON.stringify(meta, null, 1))
await browser.close()
