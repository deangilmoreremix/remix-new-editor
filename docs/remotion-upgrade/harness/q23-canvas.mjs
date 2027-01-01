// slice final23: is a canvas 2D clip() / fill() / drawImage edge anti-aliased in this Chromium?  (raw canvas, no renderer)
import { chromium } from 'playwright'
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH }); const p = await b.newPage()
const r = await p.evaluate(() => {
  const out = {}
  const run = (name, fn) => { const c = document.createElement('canvas'); c.width = 60; c.height = 40; const x = c.getContext('2d', { willReadFrequently: false }); x.fillStyle = '#000'; x.fillRect(0, 0, 60, 40); fn(x, c); out[name] = [...Array(5)].map((_, i) => x.getImageData(30, 8 + i, 1, 1).data[0]) } // column x=30, rows 8..12 ; edge at y = 10.3
  run('fillRect', (x) => { x.fillStyle = '#fff'; x.fillRect(5, 10.3, 50, 20) })
  run('clip(rect)+fillRect', (x) => { x.beginPath(); x.rect(5, 10.3, 50, 20); x.clip(); x.fillStyle = '#fff'; x.fillRect(0, 0, 60, 40) })
  run('clip(roundRect)+fillRect', (x) => { x.beginPath(); x.roundRect(5, 10.3, 50, 20, 6); x.clip(); x.fillStyle = '#fff'; x.fillRect(0, 0, 60, 40) })
  run('fill(roundRect)', (x) => { x.beginPath(); x.roundRect(5, 10.3, 50, 20, 6); x.fillStyle = '#fff'; x.fill() })
  const rr = (x, w, h, r) => { x.beginPath(); x.moveTo(r, 0); x.lineTo(w - r, 0); x.ellipse(w - r, r, r, r, 0, -Math.PI / 2, 0); x.lineTo(w, h - r); x.ellipse(w - r, h - r, r, r, 0, 0, Math.PI / 2); x.lineTo(r, h); x.ellipse(r, h - r, r, r, 0, Math.PI / 2, Math.PI); x.lineTo(0, r); x.ellipse(r, r, r, r, 0, Math.PI, Math.PI * 1.5); x.closePath() }
  // edge in device space at y = 8 + 2.3 = 10.3 (box 50x20 scaled .87 about its top-left at 5, 10.3)
  run('T clip(rect)+scale', (x) => { x.setTransform(0.87, 0, 0, 0.87, 5, 10.3); x.beginPath(); x.rect(0, 0, 50, 20); x.clip(); x.fillStyle = '#fff'; x.fillRect(0, 0, 50, 20) })
  run('T clip(ellipse path)+scale', (x) => { x.setTransform(0.87, 0, 0, 0.87, 5, 10.3); rr(x, 50, 20, 6); x.clip(); x.fillStyle = '#fff'; x.fillRect(0, 0, 50, 20) })
  run('T fill(ellipse path)+scale', (x) => { x.setTransform(0.87, 0, 0, 0.87, 5, 10.3); rr(x, 50, 20, 6); x.fillStyle = '#fff'; x.fill() })
  run('T clip(ellipse path)+scale+save', (x) => { x.save(); x.setTransform(0.87, 0, 0, 0.87, 5, 10.3); rr(x, 50, 20, 6); x.clip(); x.fillStyle = '#fff'; x.fillRect(0, 0, 50, 20); x.restore() })
  run('drawImage frac', (x) => { const s = document.createElement('canvas'); s.width = 10; s.height = 10; const sx = s.getContext('2d'); sx.fillStyle = '#fff'; sx.fillRect(0, 0, 10, 10); x.drawImage(s, 25, 10.3, 20, 20.4) })
  return out
})
for (const [k, v] of Object.entries(r)) console.log(k.padEnd(28), v.join(' '))
await b.close()
