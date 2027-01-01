// final50 item 5: justified gradient text at 9:16: DOM glyph rects of the preview vs every canvas fillText of the export. usage: PORT= CHROMIUM_PATH= node q50-jgrad.mjs [aspect]
import { chromium } from 'playwright'
const ASPECT = process.argv[2] ?? '9:16'
const HIDE = { businessName: { visible: false }, headline: { visible: false }, offer: { visible: false }, cta: { visible: false }, tagline: { visible: false }, logo: { visible: false }, productImage: { visible: false }, serviceImage: { visible: false } }
const LONG = 'Reliable comfort for every home and every season of the year, installed by certified local technicians\nBook a visit this week and save'
const c = { id: 'jg', aspect: ASPECT, frame: 90, brand: { businessName: '', headline: LONG, offer: '', cta: '' }, layerPatch: { ...HIDE, headline: { visible: true, color: '#ffffff', x: 0.5, y: 0.3, scale: 0.06, textAlign: 'justify', typography: process.env.PLAIN ? {} : { gradient: { from: '#ff0000', to: '#0000ff', angle: 90 } } } } }
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const p = await b.newPage({ viewport: { width: 1000, height: 1800 } })
await p.goto(`http://localhost:${process.env.PORT}/`, { waitUntil: 'networkidle' }); await p.waitForFunction(() => window.__ready === true)
await p.evaluate((cc) => window.__mount(cc), c); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(800)
const dom = await p.evaluate(() => { const player = [...document.querySelectorAll('#root div')].find((d) => d.getBoundingClientRect().width >= 900 && d.style.aspectRatio); const fr = player.getBoundingClientRect(); const k = 1080 / fr.width; const out = []
  const w = document.createTreeWalker(player, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) { if (!/year|Reliable/.test(n.data) && !/[,]/.test(n.data)) continue; const cs = getComputedStyle(n.parentElement); const r = document.createRange()
    out.push({ text: n.data.slice(0, 60), style: { ws: cs.wordSpacing, ta: cs.textAlign, tal: cs.textAlignLast, ls: cs.letterSpacing, bc: cs.backgroundClip, disp: cs.display }, parent: n.parentElement.tagName + (n.parentElement.getAttribute('data-testid') ?? ''), glyphs: [...n.data].map((ch, i) => { r.setStart(n, i); r.setEnd(n, i + 1); const q = r.getBoundingClientRect(); return [ch, +((q.left - fr.left) * k).toFixed(2), +((q.top - fr.top) * k).toFixed(1), +(q.width * k).toFixed(2)] }).slice(Math.max(0, n.data.indexOf('year,') - 2), n.data.indexOf('year,') + 7) }) }
  return out })
console.log(JSON.stringify(dom, null, 0).replace(/\},\{/g, '},\n{'))
await p.evaluate(() => { window.__fills = []; for (const K of [CanvasRenderingContext2D, self.OffscreenCanvasRenderingContext2D].filter(Boolean)) { const o = K.prototype.fillText; K.prototype.fillText = function (t, x, y, w) { const m = this.getTransform(); window.__fills.push([t, +x.toFixed(2), +y.toFixed(2), +m.e.toFixed(2), +m.f.toFixed(2), +m.a.toFixed(3), this.font, String(this.fillStyle).slice(0, 40), this.textAlign, this.letterSpacing, this.wordSpacing]); return o.call(this, t, x, y, w) } } })
await p.evaluate((cc) => window.__capture(cc), c)
for (const f of await p.evaluate(() => window.__fills)) console.log(JSON.stringify(f))
await b.close()
