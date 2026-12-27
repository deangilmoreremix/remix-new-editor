// Usage: PORT=<vite port> CHROMIUM_PATH=... node final18check.mjs <outDir> [filter]
// final18: explicit bidi controls and math symbols in headlines (with a true stroke), captions and studio captions, preview (live Player) vs export still (renderStillOnWeb path). Writes <id>-preview.png / -export.png / report.json; final15-verify.py measures them.
import { chromium } from 'playwright'
import fs from 'node:fs'
const [outDir, filter] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const HIDE = { businessName: { visible: false }, headline: { visible: false }, offer: { visible: false }, cta: { visible: false }, tagline: { visible: false }, logo: { visible: false }, productImage: { visible: false }, serviceImage: { visible: false } }
const LRE = '\u202A', RLE = '\u202B', PDF = '\u202C', LRO = '\u202D', RLO = '\u202E', LRI = '\u2066', RLI = '\u2067', FSI = '\u2068', PDI = '\u2069', RLM = '\u200F', LRM = '\u200E'
const A = 'خدمات'
const head = (id, text, patch = {}) => ({ id, aspect: '16:9', frame: 90, brand: { businessName: '', headline: text, offer: '', cta: '' }, layerPatch: { ...HIDE, headline: { visible: true, color: '#ffffff', x: 0.5, y: 0.45, scale: 0.09, animation: 'none', typography: { outline: { color: '#ff0000', width: 0.05 } }, ...patch } } })
const cap = (id, text, language, extra = {}) => ({ id, aspect: '16:9', brand: { businessName: '', headline: '', offer: '', cta: '' }, layerPatch: HIDE, frame: 90, capPreset: 'clean', capCues: [{ id: 'c', start: 0, end: 6, text }], language, ...extra })
const studio = (id, text, frame = 20, style = {}) => ({ id, aspect: '16:9', brand: { businessName: '', headline: '', offer: '', cta: '' }, layerPatch: HIDE, frame, capStudio: { text, pages: 1, style } })
const cases = [
  head('h-rle', `Call ${RLE}(${A})${PDF} now`),
  head('h-lre', `${A} ${LRE}(HVAC)${PDF} ${A}`),
  head('h-rlo', `Save ${RLO}(20%) today${PDF} now`),
  head('h-lro', `${A} ${LRO}(${A}) [x]${PDF}`),
  head('h-lro-latin', `Save ${LRO}(20%) today${PDF} now`),
  head('h-rlo-ar', `${A} ${RLO}(${A}) [x]${PDF}`),
  head('h-lro-nested', `Go ${LRO}x ${RLE}(b)${PDF} y${PDF} now`),
  head('h-rlo-digits', `Order ${RLO}No. 123-45 (2) ${PDF}today`),
  head('h-rli', `Call ${RLI}(${A})${PDI} now`),
  head('h-fsi', `${A} ${FSI}(HVAC)${PDI} ${A}`),
  head('h-lrm', `${A} (HVAC)${LRM} ${A}`),
  head('h-unterminated', `Save ${RLO}(20%) today`),
  head('h-lone', `Heat ${PDF}${PDI} (cool)`),
  head('h-math-ar', `${A} x ≤ y ${A}`),
  head('h-math-en', 'Save 20% when 3 ≥ 2 and x ∈ A'),
  head('h-math-ar2', `${A} (a ≥ b) ${A}`),
  head('h-plain-noout', `Call ${RLE}(${A})${PDF} now`, { typography: {} }),
  cap('cap-rle', `Call ${RLE}(${A})${PDF} now`, undefined),
  cap('cap-math-ar', `${A} x ≤ y ${A}`, 'ar'),
  head('h-caps-bracket', 'Heating (HVAC) and [Smart Home] for you', { typography: {} }),
  cap('cap-caps-bracket', 'Heating (HVAC) and [Smart Home] for you', undefined),
  studio('studio-caps-bracket', 'Heating (HVAC) and [Smart Home] for you'),
  cap('cap-rlo', `Save ${RLO}(20%) today${PDF} now`, undefined),
  cap('cap-lro-ar', `${A} ${LRO}(${A}) [x]${PDF}`, 'ar'),
  studio('studio-rlo', `Save ${RLO}(20%) today${PDF} now`),
  studio('studio-rle', `${A} ${RLE}(${A})${PDF} ${A}`),
  studio('studio-math', `${A} x ≤ y ${A}`),
  // final24: an override opened on one wrapped line closes on a later one (the headline wraps into 3+ lines at this size)
  head('h-wrap-lro', `${A} ${LRO}(${A}) [x] ${A} (b) ${A} ${A} ${A} (c) ${A}${PDF} (d) ${A}`),
  head('h-wrap-rlo', `Save big ${RLO}(20%) today only (really) for every one of our loyal customers ${PDF}now (c)`),
  head('h-wrap-rlo-ar', `${A} ${RLO}(${A}) [x] ${A} (b) ${A} ${A} ${A} (c) ${A}${PDF} (d)`),
  head('h-wrap-lro-noout', `${A} ${LRO}(${A}) [x] ${A} (b) ${A} ${A} ${A} (c) ${A}${PDF} (d) ${A}`, { typography: {} }),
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
