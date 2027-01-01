// Slice final25: every canvas call of the web renderer for one design frame (order, transform, canvas size, fill, composite op, filter).
// usage: PORT=.. CHROMIUM_PATH=.. node q25-calls.mjs <id> <aspect> <frame> [methods,comma]
import { chromium } from 'playwright'
const [id, aspect, frameArg, only = 'fillText,drawImage,fill,fillRect,clip,save,restore,setTransform'] = process.argv.slice(2), frame = +frameArg
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const p = await b.newPage({ viewport: { width: 2000, height: 1200 } })
await p.addInitScript((only) => {
  window.__log = []; const set = new Set(only.split(','))
  const ids = new WeakMap(); let nid = 0; const cid = (c) => { if (!ids.has(c)) ids.set(c, ++nid); return ids.get(c) }
  for (const K of [CanvasRenderingContext2D, self.OffscreenCanvasRenderingContext2D].filter(Boolean)) for (const m of set) { const o = K.prototype[m]; if (!o) continue
    K.prototype[m] = function (...a) { if (window.__rec) { const t = this.getTransform()
      window.__log.push(`c${cid(this.canvas)}[${this.canvas.width}x${this.canvas.height}] ${m}(${a.map((v) => typeof v === 'number' ? +v.toFixed(2) : v && v.constructor ? v.constructor.name + (v.width ? `[${v.width}x${v.height}]` : '') : v).join(',')}) T=[${[t.a, t.b, t.c, t.d, t.e, t.f].map((v) => +v.toFixed(2))}] op=${this.globalCompositeOperation} a=${+this.globalAlpha.toFixed(2)} filter=${this.filter} fill=${typeof this.fillStyle === 'string' ? this.fillStyle : 'grad'}`) } return o.apply(this, a) } }
}, only)
await p.goto(`http://localhost:${process.env.PORT ?? 5427}/`, { waitUntil: 'networkidle' }); await p.waitForFunction(() => window.__ready === true)
const info = await p.evaluate((c) => window.__cmpInfo(c), { id, aspect })
await p.setViewportSize({ width: Math.max(2000, info.width + 40), height: Math.max(1200, info.height + 40) })
await p.evaluate(() => { window.__rec = true; window.__log = [] })
await p.evaluate((c) => window.__cmpCapture(c), { id, aspect, frame })
console.log((await p.evaluate(() => window.__log)).join('\n')); await b.close()
