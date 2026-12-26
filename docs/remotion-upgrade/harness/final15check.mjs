// Usage: PORT=<vite port> CHROMIUM_PATH=... node final15check.mjs <outDir> [filter]
// final15: right-to-left bracket mirroring in CAPTIONS and the CTA label, preview (live Player) vs export still (renderStillOnWeb path). Writes <id>-preview.png / -export.png / report.json; final15-verify.py measures them.
import { chromium } from 'playwright'
import fs from 'node:fs'
const [outDir, filter] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const HIDE = { businessName: { visible: false }, headline: { visible: false }, offer: { visible: false }, cta: { visible: false }, tagline: { visible: false }, logo: { visible: false }, productImage: { visible: false }, serviceImage: { visible: false } }
const AR = 'خدمات (التدفئة) والتبريد «الموثوقة» لكل منزل'
const AR_LATIN = 'خدمات (HVAC) والتبريد [Smart Home] لكل منزل'
const HE = 'שירותי (חימום) וקירור "אמינים" [בכל עונה]'
const AR_ONE = 'نصلح التدفئة والتبريد (في نفس اليوم) الذي تتصل بنا'
const EN_AR = 'Call us about خدمات (التدفئة) today (free)'
const cap = (id, text, preset, language, extra = {}) => ({ id, aspect: '16:9', brand: { businessName: '', headline: '', offer: '', cta: '' }, layerPatch: HIDE, frame: extra.frame ?? 90, capPreset: preset, capCues: [{ id: 'c', start: 0, end: 6, text }], language, ...extra })
const studio = (id, text, frame = 20, style = {}) => ({ id, aspect: '16:9', brand: { businessName: '', headline: '', offer: '', cta: '' }, layerPatch: HIDE, frame, capStudio: { text, pages: 1, style } })
const cta = (id, text, patch = {}) => ({ id, aspect: '16:9', frame: 90, layout: 'special-offer', brand: { businessName: '', headline: '', cta: text }, layerPatch: { ...HIDE, cta: { visible: true, color: '#ffffff', ...patch } } })
const cases = [
  cap('cap-ar', AR, 'clean', 'ar'),
  cap('cap-ar-latin', AR_LATIN, 'clean', 'ar'),
  cap('cap-he', HE, 'clean', 'he'),
  cap('cap-en-ar', EN_AR, 'clean', undefined),
  cap('cap-ar-karaoke', AR, 'karaoke', 'ar', { frame: 60 }),
  cap('cap-ar-karaoke2', AR_ONE, 'karaoke', 'ar', { frame: 100 }),
  cap('cap-he-karaoke', HE, 'karaoke', 'he', { frame: 80 }),
  cap('cap-ar-box', AR, 'clean', 'ar', { capStyle: { box: true } }),
  cap('cap-ar-outline', AR, 'clean', 'ar', { capStyle: { outline: { size: 0.06, color: '#ff0000' } } }),
  studio('studio-ar', AR),
  studio('studio-he', HE),
  studio('studio-ar-latin', AR_LATIN),
  cta('cta-ar', 'احجز (عرض) مجاني «الآن»'),
  cta('cta-he', 'הזמינו (הצעה) חינם "עכשיו"'),
  cta('cta-ar-outline', 'احجز (عرض) مجاني «الآن»', { typography: { outline: { color: '#ff0000', width: 0.05 } } }),
]
const todo = filter ? cases.filter((c) => c.id.includes(filter)) : cases
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 1200 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${process.env.PORT ?? 5403}/`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const report = []
for (const c of todo) {
  await page.evaluate((cc) => window.__mount(cc), c)
  await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(900)
  const m = await page.evaluate(() => { const player = [...document.querySelectorAll('#root div')].find((d) => d.getBoundingClientRect().width >= 900 && d.style.aspectRatio); const fr = player.getBoundingClientRect(); return { x: fr.left, y: fr.top, w: fr.width, h: fr.height } })
  await page.screenshot({ path: `${outDir}/${c.id}-preview.png`, clip: { x: m.x, y: m.y, width: m.w, height: m.h } })
  const cp = await page.evaluate((cc) => window.__capture(cc), c)
  if (!cp.ok) { console.log(c.id, 'export FAILED', cp.error); continue }
  fs.writeFileSync(`${outDir}/${c.id}-export.png`, Buffer.from(cp.png, 'base64'))
  report.push({ id: c.id, frame: c.frame, w: m.w, h: m.h })
  console.log(c.id, 'ok')
}
fs.writeFileSync(`${outDir}/report.json`, JSON.stringify(report, null, 1))
await browser.close()
