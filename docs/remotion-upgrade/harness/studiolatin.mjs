// Usage: PORT=<vite port> CHROMIUM_PATH=... node studiolatin.mjs <outDir>
// final18: studio captions with Latin text in brackets, preview vs export still: per-word DOM rects (preview) next to the hot-pixel map.
import { chromium } from 'playwright'
import fs from 'node:fs'
const [outDir] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const HIDE = { businessName: { visible: false }, headline: { visible: false }, offer: { visible: false }, cta: { visible: false }, tagline: { visible: false }, logo: { visible: false }, productImage: { visible: false }, serviceImage: { visible: false } }
const AR_LATIN = 'خدمات (HVAC) والتبريد [Smart Home] لكل منزل'
const EN = 'Heating (HVAC) and cooling [Smart Home] for every home'
const AR = 'خدمات (التدفئة) والتبريد «الموثوقة» لكل منزل'
const studio = (id, text, style = {}, frame = 20) => ({ id, aspect: '16:9', brand: { businessName: '', headline: '', offer: '', cta: '' }, layerPatch: HIDE, frame, capStudio: { text, pages: 1, style } })
const cases = [studio('ar-latin', AR_LATIN), studio('ar', AR), studio('en-brackets', EN), studio('ar-latin-f60', AR_LATIN, {}, 60), studio('ar-latin-big', AR_LATIN, { fontSize: 7 })]
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 1200 }, deviceScaleFactor: Number(process.env.DSF ?? 1) })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${process.env.PORT ?? 5403}/`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const report = []
for (const c of cases) {
  await page.evaluate((cc) => window.__mount(cc), c)
  await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(900)
  const m = await page.evaluate(() => {
    const player = [...document.querySelectorAll('#root div')].find((d) => d.getBoundingClientRect().width >= 900 && d.style.aspectRatio); const fr = player.getBoundingClientRect()
    const words = [...player.querySelectorAll('[data-testid="captions-layer"] span')].map((s) => { const r = s.parentElement.getBoundingClientRect(); const cs = getComputedStyle(s); return { t: s.textContent, left: r.left - fr.left, right: r.right - fr.left, top: r.top - fr.top, bottom: r.bottom - fr.top, fs: cs.fontSize } })
    return { x: fr.left, y: fr.top, w: fr.width, h: fr.height, words }
  })
  await page.screenshot({ path: `${outDir}/${c.id}-preview.png`, clip: { x: m.x, y: m.y, width: m.w, height: m.h } })
  const cp = await page.evaluate((cc) => window.__capture(cc), c)
  fs.writeFileSync(`${outDir}/${c.id}-export.png`, Buffer.from(cp.png, 'base64'))
  report.push({ id: c.id, frame: c.frame, w: m.w, h: m.h, words: m.words })
  console.log(c.id, 'ok', m.words.length, 'words')
}
fs.writeFileSync(`${outDir}/report.json`, JSON.stringify(report, null, 1))
await browser.close()
