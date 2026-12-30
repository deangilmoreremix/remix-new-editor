// slice final23: pixel diff DOM vs web-renderer for an html snippet (summed RGB diff > 40), plus where it is.  usage: node q23-diff.mjs <html file> [w h out.png]
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import fs from 'node:fs'
const [file, w = '640', h = '360', outPng] = process.argv.slice(2)
const html = fs.readFileSync(file, 'utf8')
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const p = await b.newPage({ viewport: { width: +w, height: +h } })
if (process.env.MODE) await p.addInitScript((mode) => {
  // slice final23: snap the baseline of every fillText in LOCAL space (the space of the scaled ancestor) with a candidate rule
  const log = (window.__fl = [])
  for (const K of [CanvasRenderingContext2D, self.OffscreenCanvasRenderingContext2D].filter(Boolean)) { const o = K.prototype.fillText
    K.prototype.fillText = function (t, x, y, w) {
      const m = this.getTransform(); let ny = y
      const A = this.measureText(t).fontBoundingBoxAscent
      if (mode === 'round') ny = Math.round(y)
      else if (mode === 'top') ny = Math.round(y - A) + A
      else if (mode === 'topint') ny = Math.round(y - A) + Math.round(A)
      else if (mode === 'ceilA') ny = Math.round(y - A) + Math.ceil(A)
      else if (mode === 'floorA') ny = Math.round(y - A) + Math.floor(A)
      if (log.length < 3) log.push([t.slice(0, 12), +y.toFixed(3), +A.toFixed(3), +ny.toFixed(3), m.d])
      return o.call(this, t, x, ny, w) } }
}, process.env.MODE)
await p.goto(`http://localhost:${process.env.PORT ?? 5425}/htmlprobe.html`, { waitUntil: 'networkidle' }); await p.waitForFunction(() => window.__ready === true)
const r = await p.evaluate(([h, w, ht]) => window.__run(h, +w, +ht, false), [html, w, h])
if (!r.ok) { console.log('ERR', r.error); process.exit(1) }
const exp = PNG.sync.read(Buffer.from(r.png, 'base64'))
await p.setContent(`<body style="margin:0;background:#335"><div style="position:absolute;inset:0">${html}</div></body>`)
await p.evaluate(() => document.fonts.ready)
const ref = PNG.sync.read(await p.screenshot())
let n = 0, tot = 0
for (let i = 0; i < ref.data.length; i += 4) { const d = Math.abs(ref.data[i] - exp.data[i]) + Math.abs(ref.data[i + 1] - exp.data[i + 1]) + Math.abs(ref.data[i + 2] - exp.data[i + 2]); if (d > 40) n++; tot += d }
if (process.env.MODE) console.log(JSON.stringify(await p.evaluate(() => window.__fl)))
console.log(file.split('/').pop(), process.env.MODE ?? '', 'diffpx', n, 'meanabs', (tot / (ref.data.length / 4)).toFixed(3))
if (outPng) { fs.writeFileSync(outPng, PNG.sync.write(exp)); fs.writeFileSync(outPng.replace('.png', '-ref.png'), PNG.sync.write(ref)) }
await b.close()
