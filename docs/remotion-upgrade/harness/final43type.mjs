// Usage: PORT=<vite> node final43type.mjs <outDir>  (final43: grapheme-aware typewriter on emoji / ZWJ / combining-mark / Indic strings, preview units by frame + one exported frame)
import { chromium } from 'playwright'
import fs from 'node:fs'
const [outDir] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const HIDE = { businessName: { visible: false }, headline: { visible: false }, offer: { visible: false }, cta: { visible: false }, tagline: { visible: false }, logo: { visible: false }, productImage: { visible: false }, serviceImage: { visible: false } }
const STR = {
  emoji: 'Hi 👋🏽 family 👨‍👩‍👧‍👦 flag 🇮🇳 heart ❤️ ok',
  comb: 'cafe\u0301 nin\u0303o a\u0308\u0323 z\u0361y',
  hindi: 'क्षत्रिय हिन्दी नमस्ते कृपया',
  thai: 'สวัสดีครับ ทำความสะอาดบ้าน',
  ko: '한국어 청소 서비스 감사합니다',
}
const head = (id, text, extra = {}) => ({ id, aspect: '16:9', frame: 90, brand: { businessName: '', headline: text, offer: '', cta: '' }, layerPatch: { ...HIDE, headline: { visible: true, color: '#ffffff', x: 0.5, y: 0.45, scale: 0.08, animation: 'typewriter', ...extra } } })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 1200 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${process.env.PORT ?? 5484}/`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const report = {}
for (const [k, text] of Object.entries(STR)) {
  const rows = []
  for (const frame of [4, 8, 12, 16, 20, 24, 28, 32, 40, 60, 90]) {
    const c = { ...head(`t-${k}-${frame}`, text), frame }
    await page.evaluate((cc) => window.__mount(cc), c)
    await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(250)
    const r = await page.evaluate((txt) => {
      const units = [...document.querySelectorAll('[data-testid="motion-unit"]')].map((u) => ({ t: u.textContent, o: parseFloat(getComputedStyle(u).opacity) }))
      const seg = [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(txt.normalize('NFC'))].map((s) => s.segment)
      const lone = units.some((u) => /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(u.t))
      const nonSpace = units.map((u) => u.t).filter((t) => t.trim())
      const expected = seg.filter((g) => g.trim())
      const same = nonSpace.length === expected.length && nonSpace.every((t, i) => t === expected[i])
      const visible = units.filter((u) => u.o > 0.5).map((u) => u.t).join('')
      return { n: units.length, lone, same, split: nonSpace.filter((t) => !expected.includes(t)), visible }
    }, text)
    rows.push({ frame, ...r })
  }
  report[k] = rows
  console.log(k, 'units whole graphemes in order:', rows.every((r) => r.same), 'lone surrogate:', rows.some((r) => r.lone), 'split pieces:', JSON.stringify([...new Set(rows.flatMap((r) => r.split))]))
}
fs.writeFileSync(`${outDir}/typewriter.json`, JSON.stringify(report, null, 1))
await browser.close()
