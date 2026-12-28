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
  const id = ctx.getImageData(0, 0, 300, 240)
  const X0 = 10, Y0 = 10, X1 = Math.ceil(10 + w * scale), Y1 = Math.ceil(10 + h * scale)
  const px = opts.px ?? 0.5
  for (let Y = Y0; Y < Y1; Y++) for (let X = X0; X < X1; X++) {
    let lx = (X + px - X0) / scale, ly = (Y + px - Y0) / scale
    if (lx > w || ly > h) continue
    lx = lx - Math.floor(lx / tw) * tw; ly = ly - Math.floor(ly / th) * th
    const t = f(((lx - x0) * dx + (ly - y0) * dy) / L2)
    const black = (t < 0.25) ? 0 : (t < 0.5) ? 1 : (t < 0.75) ? 0 : 1 // 0..25 black, 25..50 transparent? (see css): #000 25% | transparent 25% 50% | #000 50% 75% | transparent 75%
    const dark = (t < 0.25) || (t >= 0.5 && t < 0.75)
    const k = (Y * 300 + X) * 4; const v = dark ? 0 : 255; id.data[k] = v; id.data[k + 1] = v; id.data[k + 2] = v
  }
  ctx.putImageData(id, 0, 0) }, [size, scale, w, h, opts]); return PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: 300, height: 240 } })) }
const diff = (a, b) => { let n = 0; for (let y = 10; y < 160; y++) for (let x = 10; x < 210; x++) { const k = (y * 300 + x) * 4; if (Math.abs(a.data[k] - b.data[k]) > 40) n++ } return n }
for (const [size, scale] of [[20, 1], [24, 1], [20, 0.8], [24, 0.8], [20, 0.9], [24, 0.9]]) { const d = await dom(size, scale); const r = []; for (const o of [{ fr: false }, { fr: true }, { fr: true, px: 0.5 + 1 / 64 }, { fr: true, px: 0.5 - 1 / 64 }]) r.push(diff(d, await cv(size, scale, 200, 150, o))); console.log(size, scale, 'f64', r[0], 'f32', r[1], 'f32+', r[2], 'f32-', r[3]) }
await browser.close()
