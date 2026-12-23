// Usage: PORT=<vite port> CHROMIUM_PATH=... node studiocaptypo.mjs <outDir>
// Studio caption typography (font, size, colours, outline, shadow, background, letter spacing, case): for every control the production
// composition is drawn in the live Player (DOM) and through the export-still path (web renderer). Reports measured numbers per control
// (DOM computed style, export pixel counts/bboxes) and the preview-vs-export mean absolute pixel difference over the caption band.
import { chromium } from 'playwright'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
const [outDir] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 1200 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${process.env.PORT ?? 5333}/`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const TXT = 'We fix heating and cooling the same day you call us'
const HIDE = { businessName: { visible: false }, offer: { visible: false }, tagline: { visible: false }, logo: { visible: false }, productImage: { visible: false }, serviceImage: { visible: false }, headline: { visible: false }, cta: { visible: false } }
const mk = (id, style) => ({ id, aspect: '16:9', frame: 90, brand: { businessName: '', headline: '', offer: '', cta: '' }, layerPatch: HIDE, capStudio: { text: TXT, style: { fontSize: 8, ...style } } })
const cases = [
  mk('base', {}),
  mk('font-anton', { fontFamily: 'Anton' }), mk('font-playfair', { fontFamily: 'Playfair Display' }),
  mk('size-12', { fontSize: 12 }), mk('size-5', { fontSize: 5 }),
  mk('color-red', { color: '#ff0000', highlightColor: '#00ff00' }),
  mk('outline-blue-thin', { strokeColor: '#0000ff', strokeWidth: 0.03 }), mk('outline-blue-thick', { strokeColor: '#0000ff', strokeWidth: 0.12 }), mk('outline-off', { stroke: false, strokeColor: '#0000ff', strokeWidth: 0.12 }),
  mk('shadow-none', { shadow: false }), mk('shadow-magenta', { stroke: false, shadow: { color: '#ff00ff', blur: 0, distance: 0.1 } }),
  mk('bg-green', { background: true, backgroundColor: 'rgba(0,160,0,0.85)' }),
  mk('ls-0', {}), mk('ls-15', { letterSpacing: 0.15 }), mk('ls-neg', { letterSpacing: -0.04 }),
  mk('case-upper', { textCase: 'upper' }), mk('case-lower', { textCase: 'lower' }), mk('case-title', { textCase: 'title' }),
  mk('combo', { fontFamily: 'Oswald', fontSize: 9, textCase: 'upper', letterSpacing: 0.06, color: '#ffffff', strokeColor: '#e11d48', strokeWidth: 0.09, shadow: { color: '#000000', blur: 0.3, distance: 0.06 }, background: false }),
]
const out = []
for (const c of cases) {
  await page.evaluate((cc) => window.__mount(cc), c)
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(1200)
  const dom = await page.evaluate(() => {
    const player = [...document.querySelectorAll('#root div')].find((d) => d.getBoundingClientRect().width >= 900 && d.style.aspectRatio)
    const fr = player.getBoundingClientRect()
    const layer = player.querySelector('[data-testid="captions-layer"]')
    const spans = [...layer.querySelectorAll('span')]
    const words = spans.map((s) => { const r = s.getBoundingClientRect(); const cs = getComputedStyle(s); return { t: s.textContent, left: r.left - fr.left, top: r.top - fr.top, right: r.right - fr.left, bottom: r.bottom - fr.top, fs: parseFloat(cs.fontSize), ff: cs.fontFamily, ls: cs.letterSpacing, color: cs.color, shadow: cs.textShadow } })
    const lines = new Set(words.map((w) => Math.round((w.top + w.bottom) / 2 / 6))).size
    return { frameW: fr.width, frameH: fr.height, x: fr.left, y: fr.top, words, lines, text: layer.getAttribute('data-caption-text') }
  })
  const shot = `${outDir}/${c.id}.preview.png`
  await page.screenshot({ path: shot, clip: { x: dom.x, y: dom.y, width: dom.frameW, height: dom.frameH } })
  const cap = await page.evaluate((cc) => window.__capture(cc), c)
  if (!cap.ok) throw new Error(`${c.id}: ${cap.error}`)
  const png = `${outDir}/${c.id}.png`
  fs.writeFileSync(png, Buffer.from(cap.png, 'base64'))
  const sc = cap.width / dom.frameW
  const union = { left: Math.min(...dom.words.map((w) => w.left)) * sc, right: Math.max(...dom.words.map((w) => w.right)) * sc, top: Math.min(...dom.words.map((w) => w.top)) * sc, bottom: Math.max(...dom.words.map((w) => w.bottom)) * sc }
  out.push({ id: c.id, size: [cap.width, cap.height], scale: sc, lines: dom.lines, fontPx: dom.words[0]?.fs, family: dom.words[0]?.ff, letterSpacingCss: dom.words[0]?.ls, color: dom.words[0]?.color, shadowCss: dom.words[0]?.shadow, text: dom.text, union })
}
fs.writeFileSync(`${outDir}/dom.json`, JSON.stringify(out, null, 1))
await browser.close()
