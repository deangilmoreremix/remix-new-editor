// Usage: PORT=<vite port> CHROMIUM_PATH=... node final27check.mjs <outDir> [filter]
// final36 (plain mixed rows + embeddings/isolates; base final27 forced-direction carry in word / unit entrance, captions, studio captions, Hebrew): preview vs export, and word-mode preview vs plain-mode preview (ref).
// base final18: explicit bidi controls and math symbols in headlines (with a true stroke), captions and studio captions, preview (live Player) vs export still (renderStillOnWeb path). Writes <id>-preview.png / -export.png / report.json; final15-verify.py measures them.
import { chromium } from 'playwright'
import fs from 'node:fs'
const [outDir, , filter] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const HIDE = { businessName: { visible: false }, headline: { visible: false }, offer: { visible: false }, cta: { visible: false }, tagline: { visible: false }, logo: { visible: false }, productImage: { visible: false }, serviceImage: { visible: false } }
const LRE = '\u202A', RLE = '\u202B', PDF = '\u202C', LRO = '\u202D', RLO = '\u202E', LRI = '\u2066', RLI = '\u2067', FSI = '\u2068', PDI = '\u2069', RLM = '\u200F', LRM = '\u200E'
const A = 'خدمات'
const head = (id, text, patch = {}) => ({ id, aspect: '16:9', frame: 90, brand: { businessName: '', headline: text, offer: '', cta: '' }, layerPatch: { ...HIDE, headline: { visible: true, color: '#ffffff', x: 0.5, y: 0.45, scale: 0.09, animation: 'none', typography: process.env.NOOUT ? {} : { outline: { color: '#ff0000', width: 0.05 } }, ...patch } } })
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
// final36: plain mixed-direction rows (no override) and explicit embedding / isolate controls, each as plain headline (ref), word / unit entrance, caption cue, studio caption.
const HM = `שלום עולם abc def שלום 123 (d) [x] עולם`
const HMW = `שלום עולם abc def ghi jkl שלום 1,234.5 (d) [x] עולם שלום עולם abc def ghi jkl mno pqr שלום (c)`
const AM = `${A} abc def ${A} 123 (d) [x] ${A}`
const LM = `Save big today only now thanks (c) ${A} ${A} ok`
const E1 = `Save ${RLE}(20%) today only${PDF} now thanks (c)`
const E2 = `${A} ${LRE}(${A}) [x] ${A} (b)${PDF} (d) ${A}`
const E3 = `Save ${RLI}(20%) today only${PDI} now thanks (c)`
const E4 = `${A} ${LRI}(${A}) [x] ${A} (b)${PDI} (d) ${A}`
const E5 = `שלום ${FSI}(abc) עולם${PDI} [x] ${LRI}שלום ${RLI}abc ${LRE}x${PDF}${PDI}${PDI} (d)`
const E6 = `Save big ${RLE}(20%) today only (really) for every one of our loyal customers ${PDF}now (c) ${LRI}more text here ${PDI} end`
const E7 = `${LRE}(abc) ${RLE}(שלום) abc${PDF}${PDF} done (z)`
// final43: cases come from a JSON file ([[id, text, lang?], ...]) so single strings can be probed: node final43check.mjs <outDir> <cases.json> [filter]
const CASES = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'))
const cases = []
for (const [id, text, lang, kind, frame, aspect] of CASES) {
  const t = text.replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
  if (kind === 'tw') { cases.push({ ...head(id, t, { animation: 'typewriter' }), frame }); continue }
  if (kind === 'cap') { cases.push(cap(id, t, lang)); continue }
  if (kind === 'studio') { cases.push({ ...studio(id, t), ...(aspect ? { aspect } : {}) }); continue }
  cases.push(head(`${id}-plain`, t))
  cases.push({ ...head(`${id}-word`, t, WORD), ref: `${id}-plain` })
  cases.push({ ...head(`${id}-uword`, t, mot('word')), ref: `${id}-plain` })
  cases.push({ ...head(`${id}-uchar`, t, mot('char')), ref: `${id}-plain` })
}
const todo = filter ? cases.filter((c) => c.id.includes(filter)) : cases
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 1800 }, deviceScaleFactor: 1 })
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
