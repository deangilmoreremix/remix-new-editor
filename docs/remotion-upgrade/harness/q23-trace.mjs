// slice final23: log every canvas 2D call the web renderer makes for an html snippet.  usage: PORT=5425 node q23-trace.mjs <html file> [w h] [methods,comma]
import { chromium } from 'playwright'
import fs from 'node:fs'
const [file, w = '640', h = '360', only = 'fillRect,clip,fill,drawImage,stroke,fillText,setTransform,save,restore'] = process.argv.slice(2)
const html = fs.readFileSync(file, 'utf8')
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const p = await b.newPage({ viewport: { width: +w, height: +h } })
await p.addInitScript((only) => {
  window.__log = []; const set = new Set(only.split(','))
  for (const K of [CanvasRenderingContext2D, self.OffscreenCanvasRenderingContext2D].filter(Boolean)) for (const m of set) { const o = K.prototype[m]; if (!o) continue
    K.prototype[m] = function (...a) { const t = this.getTransform(); window.__log.push(`${m}(${a.map((v) => typeof v === 'number' ? +v.toFixed(3) : v && v.constructor ? v.constructor.name : v).join(',')}) T=[${[t.a, t.b, t.c, t.d, t.e, t.f].map((v) => +v.toFixed(3))}] ${this.canvas ? this.canvas.width + 'x' + this.canvas.height : ''} fill=${typeof this.fillStyle === 'string' ? this.fillStyle : 'grad'}`); return o.apply(this, a) } }
}, only)
await p.goto(`http://localhost:${process.env.PORT ?? 5425}/htmlprobe.html`, { waitUntil: 'networkidle' }); await p.waitForFunction(() => window.__ready === true)
await p.evaluate(() => { window.__log = [] })
const r = await p.evaluate(([h, w, ht]) => window.__run(h, +w, +ht, false), [html, w, h])
console.log(r.ok ? 'ok' : r.error); console.log((await p.evaluate(() => window.__log)).join('\n'))
await b.close()
