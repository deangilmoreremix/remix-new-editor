// Slice final25: renderer fillText calls (text, y, transform, font metrics) of a design frame next to the DOM Range rect of the same text in the preview.
// usage: PORT=.. CHROMIUM_PATH=.. node q25-trace.mjs <id> <aspect> <frame> [textFilter]
import { chromium } from 'playwright'
const [id, aspect, frameArg, filter = ''] = process.argv.slice(2), frame = +frameArg
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const p = await b.newPage({ viewport: { width: 2000, height: 1200 } })
await p.addInitScript(() => {
  window.__ft = []
  for (const K of [CanvasRenderingContext2D, self.OffscreenCanvasRenderingContext2D].filter(Boolean)) { const o = K.prototype.fillText
    K.prototype.fillText = function (t, x, y, w) { const m = this.getTransform(); const mt = this.measureText(t); window.__ft.push({ t: t.slice(0, 24), x, y, a: m.a, d: m.d, e: m.e, f: m.f, font: this.font, asc: mt.fontBoundingBoxAscent, desc: mt.fontBoundingBoxDescent, devY: m.d * y + m.f }); return o.call(this, t, x, y, w) } }
})
await p.goto(`http://localhost:${process.env.PORT ?? 5427}/`, { waitUntil: 'networkidle' }); await p.waitForFunction(() => window.__ready === true)
const info = await p.evaluate((c) => window.__cmpInfo(c), { id, aspect })
await p.setViewportSize({ width: Math.max(2000, info.width + 40), height: Math.max(1200, info.height + 40) })
await p.evaluate((c) => window.__cmpMount(c), { id, aspect, frame })
const dom = await p.evaluate((flt) => { const out = []; const w = document.createTreeWalker(document.querySelector('[data-remotion-design]') ?? document.body, NodeFilter.SHOW_TEXT)
  for (let n = w.nextNode(); n; n = w.nextNode()) { const t = n.textContent.trim(); if (!t || (flt && !t.includes(flt))) continue; const r = document.createRange(); r.selectNodeContents(n); const q = r.getBoundingClientRect(); if (q.width === 0) continue; out.push({ t: t.slice(0, 24), top: q.top, h: q.height, left: q.left }) } return out }, filter)
await p.evaluate(() => { window.__ft = [] })
await p.evaluate((c) => window.__cmpCapture(c), { id, aspect, frame })
const ft = await p.evaluate(() => window.__ft)
for (const d of dom) { const f = ft.filter((x) => d.t.startsWith(x.t.slice(0, 8)) || x.t.startsWith(d.t.slice(0, 8)))
  console.log(JSON.stringify(d), '\n   ', f.map((x) => JSON.stringify({ y: +x.y.toFixed(3), devY: +x.devY.toFixed(3), a: +x.a.toFixed(4), asc: +x.asc.toFixed(3), desc: +x.desc.toFixed(3), font: x.font.slice(0, 40) })).join('\n    ')) }
await b.close()
