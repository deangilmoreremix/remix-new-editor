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
  const ev = (lx, ly) => { const t = f(((lx - x0) * dx + (ly - y0) * dy) / L2); return ((t < 0.25) || (t >= 0.5 && t < 0.75)) ? 0 : 255 }
  const pw = tw * scale, ph = th * scale
  const rnd = { ceil: Math.ceil, round: Math.round, floor: Math.floor }[opts.rm || 'ceil']
  const Dw = opts.rm === 'exact' ? pw : rnd(pw), Dh = opts.rm === 'exact' ? ph : rnd(ph)
  const bmp = []; for (let j = 0; j < Dh; j++) { bmp.push([]); for (let i = 0; i < Dw; i++) bmp[j].push(ev((i + 0.5) / Dw * tw, (j + 0.5) / Dh * th)) }
  for (let Y = Y0; Y < Y1; Y++) for (let X = X0; X < X1; X++) {
    let ux = (X + 0.5 - X0), uy = (Y + 0.5 - Y0)
    ux = ux - Math.floor(ux / pw) * pw; uy = uy - Math.floor(uy / ph) * ph
    let v
    if (opts.bil) { const bx = ux / pw * Dw - 0.5, by = uy / ph * Dh - 0.5; const ix = Math.floor(bx), iy = Math.floor(by), fx = bx - ix, fy = by - iy; const g = (i, j) => bmp[((j % Dh) + Dh) % Dh][((i % Dw) + Dw) % Dw]; v = (g(ix, iy) * (1 - fx) + g(ix + 1, iy) * fx) * (1 - fy) + (g(ix, iy + 1) * (1 - fx) + g(ix + 1, iy + 1) * fx) * fy }
    else v = bmp[Math.min(Dh - 1, Math.floor(uy / ph * Dh))][Math.min(Dw - 1, Math.floor(ux / pw * Dw))]
    const k = (Y * 300 + X) * 4; id.data[k] = v; id.data[k + 1] = v; id.data[k + 2] = v
  }
  ctx.putImageData(id, 0, 0) }, [size, scale, w, h, opts]); return PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: 300, height: 240 } })) }
const diff = (a, b) => { let n = 0; for (let y = 10; y < 160; y++) for (let x = 10; x < 210; x++) { const k = (y * 300 + x) * 4; if (Math.abs(a.data[k] - b.data[k]) > 40) n++ } return n }
for (const [size, scale] of [[24, 0.8], [24, 0.9], [30, 0.9], [25, 0.9]]) { const d = await dom(size, scale); const r = []; for (const o of [{ fr: true, rm: 'ceil' }, { fr: true, rm: 'round' }, { fr: true, rm: 'floor' }, { fr: true, rm: 'ceil', bil: 1 }, { fr: true, rm: 'round', bil: 1 }]) r.push(o.rm + (o.bil ? 'B' : '') + ' ' + diff(d, await cv(size, scale, 200, 150, o))); console.log(size, scale, r.join(' | ')) }
await browser.close()
