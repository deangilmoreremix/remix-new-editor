// Usage: node fill43.mjs "<text>" <word|char|plain>  -> every fillText of the export (text, x, y, local transform) for one headline case
import { chromium } from 'playwright'
const text = process.argv[2].replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
const mode = process.argv[3] ?? 'char'
const HIDE = { businessName: { visible: false }, headline: { visible: false }, offer: { visible: false }, cta: { visible: false }, tagline: { visible: false }, logo: { visible: false }, productImage: { visible: false }, serviceImage: { visible: false } }
const c = { id: 'x', aspect: '16:9', frame: 90, brand: { businessName: '', headline: text, offer: '', cta: '' }, layerPatch: { ...HIDE, headline: { visible: true, color: '#ffffff', x: 0.5, y: 0.45, scale: 0.09, animation: 'none', typography: { outline: { color: '#ff0000', width: 0.05 } }, ...(mode === 'plain' ? {} : (mode === 'wordanim' ? { animation: 'slide-up' } : { motion: { stagger: mode } })) } } }
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' })
const p = await b.newPage({ viewport: { width: 1000, height: 1200 } })
await p.goto(`http://localhost:${process.env.PORT ?? 5484}/`, { waitUntil: 'networkidle' }); await p.waitForFunction(() => window.__ready === true)
await p.evaluate((cc) => window.__mount(cc), c); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(900)
await p.evaluate(() => { window.__fills = []; for (const K of [CanvasRenderingContext2D, self.OffscreenCanvasRenderingContext2D].filter(Boolean)) { const od = K.prototype.drawImage; K.prototype.drawImage = function (...a) { const m = this.getTransform(); window.__fills.push(['drawImage', a[0] && a[0].constructor.name, a[0] && a[0].width, a[0] && a[0].height, ...a.slice(1).map((v) => (typeof v === 'number' ? +v.toFixed(3) : v)), +m.e.toFixed(2), +m.f.toFixed(2), +m.a.toFixed(3)]); return od.apply(this, a) };
const o = K.prototype.fillText; for (const nm of ["fillText","strokeText"]) { const o2 = K.prototype[nm]; K.prototype[nm] = function (t, x, y, w) { const m = this.getTransform(); window.__fills.push([nm, t, +x.toFixed(2), +y.toFixed(2), +m.e.toFixed(2), +m.f.toFixed(2), +m.a.toFixed(3), String(this.strokeStyle), this.lineWidth, String(this.fillStyle), this.shadowColor, this.shadowOffsetX, this.shadowOffsetY, this.shadowBlur, this.textAlign, this.direction]); return o2.call(this, t, x, y, w) } } ; K.prototype.fillTextX = function (t, x, y, w) { const m = this.getTransform(); window.__fills.push([t, +x.toFixed(2), +y.toFixed(2), +m.e.toFixed(2), +m.f.toFixed(2), +m.a.toFixed(3), this.font, this.fillStyle]); return o.call(this, t, x, y, w) } } })
const cp = await p.evaluate((cc) => window.__capture(cc), c)
const f = await p.evaluate(() => window.__fills)
for (const x of f) console.log(JSON.stringify(x))
await b.close()
