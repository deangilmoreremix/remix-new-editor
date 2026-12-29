import { chromium } from 'playwright'
import { PNG } from 'pngjs'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 500, height: 400 }, deviceScaleFactor: 1 })
await page.setContent('<body style="margin:0;background:#fff"><div id=a></div><canvas id=c style="position:absolute;left:0;top:0;display:none"></canvas></body>')
const img = 'linear-gradient(45deg, #000 25%, transparent 25%, transparent 50%, #000 50%, #000 75%, transparent 75%)'
const dom = async (size, scale, w = 200, h = 150) => { await page.evaluate(([img, size, scale, w, h]) => { document.getElementById('c').style.display = 'none'; const a = document.getElementById('a'); a.innerHTML = ''; const d = document.createElement('div'); d.style.cssText = `position:absolute;left:10px;top:10px;width:${w}px;height:${h}px;background-image:${img};background-size:${size}px ${size}px;transform:scale(${scale});transform-origin:0 0`; a.appendChild(d) }, [img, size, scale, w, h]); return PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: 300, height: 240 } })) }
// candidate per-pixel evaluator. opts: {fr: float32 emulation, off: sample offset}
const cv = async (size, scale, w = 200, h = 150, opts = {}) => { await page.evaluate(([size, scale, w, h, opts]) => {
  const cv = document.getElementById('c'); document.getElementById('a').innerHTML = ''; cv.style.display = 'block'; cv.width = 300; cv.height = 240
  const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 300, 240)
  const f = opts.fr ? Math.fround : (x) => x
  const tw = size, th = size, ang = 45
  const a = f(ang), slope = f(Math.tan(f(f(90 - a) * f(Math.PI / 180)))), ps = f(-1 / slope), hh = f(th / 2), hw = f(tw / 2)
  const c = f(hh - f(ps * hw)), endx = f(c / f(slope - ps)), endy = f(f(ps * endx) + c)
  const x0 = f(hw - endx), y0 = f(hh + endy), x1 = f(hw + endx), y1 = f(hh - endy)
  const dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy
  const S = scale, pw = tw * S, ph = th * S, Dw = Math.ceil(pw), Dh = Math.ceil(ph)
  const t = document.createElement('canvas'); t.width = Dw; t.height = Dh; const tc = t.getContext('2d')
  tc.scale(Dw / tw, Dh / th)
  const g = tc.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, '#000'); g.addColorStop(0.25, '#000'); g.addColorStop(0.25, '#fff'); g.addColorStop(0.5, '#fff'); g.addColorStop(0.5, '#000'); g.addColorStop(0.75, '#000'); g.addColorStop(0.75, '#fff'); g.addColorStop(1, '#fff')
  tc.fillStyle = g; tc.fillRect(0, 0, tw, th)
  const pat = ctx.createPattern(t, 'repeat'); pat.setTransform(new DOMMatrix().translate(10, 10).scale(pw / Dw, ph / Dh))
  ctx.fillStyle = pat; ctx.fillRect(10, 10, Math.round(w * S), Math.round(h * S))
}, [size, scale, w, h, opts]); return PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: 300, height: 240 } })) }
const diff = (a, b) => { let n = 0; for (let y = 10; y < 160; y++) for (let x = 10; x < 210; x++) { const k = (y * 300 + x) * 4; if (Math.abs(a.data[k] - b.data[k]) > 40) n++ } return n }
for (const [size, scale] of [[24, 0.8], [24, 0.9], [20, 0.8], [20, 1], [25, 0.9], [30, 0.9]]) { const d = await dom(size, scale); console.log(size, scale, diff(d, await cv(size, scale, 200, 150, { fr: true }))) }
await browser.close()
