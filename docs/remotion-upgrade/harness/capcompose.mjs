// Usage: PORT=.. CHROMIUM_PATH=.. node capcompose.mjs <outDir>
// Caption placement/offset composition and right-to-left captions, preview (DOM) vs production export still (pixel diff against a no-caption frame).
import { chromium } from 'playwright'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
const [outDir] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 1800 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${process.env.PORT ?? 5199}/`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const EN = 'We fix heating and cooling the same day you call us'
const AR = 'نصلح التدفئة والتبريد في نفس اليوم الذي تتصل بنا'
const HE = 'אנחנו מתקנים חימום וקירור ביום שבו אתם מתקשרים אלינו'
const base = { aspect: '16:9', brand: { businessName: '', headline: '', offer: '', cta: '' }, frame: 90 }
const mk = (id, extra) => ({ ...base, id, capPreset: 'clean', capCues: [{ id: 'c', start: 0, end: 6, text: EN }], ...extra })
const cases = [
  mk('pos-bottom', {}),
  mk('pos-bottom-offset10', { capOffset: 0.1 }),
  mk('pos-bottom-offset-10', { capOffset: -0.1 }),
  mk('pos-y30', { capPositionY: 0.3 }),
  mk('pos-y30-offset5', { capPositionY: 0.3, capOffset: 0.05 }),
  mk('pos-top', { capStyle: { position: 'top' } }),
  mk('pos-middle', { capStyle: { position: 'middle' } }),
  mk('rtl-ar', { capCues: [{ id: 'c', start: 0, end: 6, text: AR }], language: 'ar' }),
  mk('rtl-he', { capCues: [{ id: 'c', start: 0, end: 6, text: HE }], language: 'he' }),
  mk('rtl-ar-karaoke', { capPreset: 'karaoke', capCues: [{ id: 'c', start: 0, end: 6, text: AR }], language: 'ar' }),
  mk('maxlines-1', { capStyle: { maxLines: 1 } }),
  mk('maxlines-2', { capStyle: { maxLines: 2 } }),
  mk('maxlines-none', {}),
  mk('ml916-none', { aspect: '9:16' }),
  mk('ml916-3', { aspect: '9:16', capStyle: { maxLines: 3 } }),
  mk('ml916-2', { aspect: '9:16', capStyle: { maxLines: 2 } }),
]
const out = []
for (const aspect of ['16:9', '9:16']) {
  const none = await page.evaluate((c) => window.__capture(c), { ...base, aspect, id: 'none' })
  fs.writeFileSync(`${outDir}/capcompose-none-${aspect.replace(':', 'x')}.png`, Buffer.from(none.png, 'base64'))
}
for (const c of cases) {
  await page.evaluate((cc) => window.__mount(cc), c)
  const m = await page.evaluate(() => {
    const player = [...document.querySelectorAll('#root div')].find((d) => d.getBoundingClientRect().width >= 900 && d.style.aspectRatio)
    const fr = player.getBoundingClientRect()
    const line = player.querySelector('[data-testid="caption-line"]')
    const r = line.getBoundingClientRect()
    const words = [...line.querySelectorAll('[data-testid="caption-word"]')].map((w) => { const b = w.getBoundingClientRect(); return { t: w.textContent, x: +(b.left - fr.left).toFixed(1), y: +(b.top - fr.top).toFixed(1) } })
    const lines = new Set(words.map((w) => Math.round(w.y / 4))).size
    return { frameW: fr.width, frameH: fr.height, rect: { left: r.left - fr.left, top: r.top - fr.top, right: r.right - fr.left, bottom: r.bottom - fr.top }, dir: getComputedStyle(line).direction, fontSize: getComputedStyle(line).fontSize, lines, firstWordX: words[0]?.x, lastWordX: words.at(-1)?.x, firstWord: words[0]?.t }
  })
  const cap = await page.evaluate((cc) => window.__capture(cc), c)
  fs.writeFileSync(`${outDir}/capcompose-${c.id}.png`, Buffer.from(cap.png, 'base64'))
  out.push({ id: c.id, aspect: c.aspect, scale: cap.width / m.frameW, ...m })
}
fs.writeFileSync(`${outDir}/capcompose.json`, JSON.stringify(out, null, 1))
await browser.close()
