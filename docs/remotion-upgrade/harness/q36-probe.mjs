// Usage: PORT=<vite port> CHROMIUM_PATH=... node final27check.mjs <outDir> [filter]
// q36 probe
// base final18: explicit bidi controls and math symbols in headlines (with a true stroke), captions and studio captions, preview (live Player) vs export still (renderStillOnWeb path). Writes <id>-preview.png / -export.png / report.json; final15-verify.py measures them.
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
const H = 'שלום עולם'
const mot = (stagger) => ({ motion: { stagger } })
const WORD = { animation: 'slide-up' }
const L = `Save big ${RLO}(20%) today only now${PDF} thanks (c)`
const LW = `Save big ${RLO}(20%) today only (really) for every one of our loyal customers ${PDF}now (c)`
const AR = `${A} ${RLO}(${A}) [x] ${A} (b)${PDF} (d) ${A}`
const ARL = `${A} ${LRO}(${A}) [x] ${A} (b)${PDF} (d) ${A}`
const HE = `שלום ${LRO}(abc) עולם [x] שלום${PDF} (d) שלום`
const HE2 = `שלום ${RLO}(עולם) 123-45 [x] a<b${PDF} (d) שלום`
const HEL = 'שלום עולם ' + LRO + 'x (שלום) 1,234.5 ' + RLE + '(עולם)' + PDF + ' [y] abc def ghi' + PDF + ' שלום עולם שלום עולם שלום (d)'
// q36 probe
const T = { a: 'שלום 1,234.5 עולם', b: 'שלום עולם 1,234.5', c: 'שלום עולם abc 1,234.5 (d)', d: 'שלום עולם abc def ghi jkl שלום 1,234.5 (d) [x] עולם שלום עולם abc def ghi jkl mno pqr שלום (c)', e: 'שלום עולם 12,345 [x] שלום', f: 'שלום עולם 1.5 [x] שלום' }
const cases = []
for (const [id, text] of Object.entries(T)) cases.push(head(id + '-plain', text))
const todo = filter ? cases.filter((c) => c.id.includes(filter)) : cases
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 1200 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${process.env.PORT ?? 5453}/`, { waitUntil: 'networkidle' })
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
  report.push({ id: c.id, ref: c.ref, frame: c.frame, w: m.w, h: m.h })
  console.log(c.id, 'ok')
}
fs.writeFileSync(`${outDir}/report.json`, JSON.stringify(report, null, 1))
await browser.close()
