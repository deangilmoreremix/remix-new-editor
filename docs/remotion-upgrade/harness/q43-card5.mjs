// slice final43: card with border + overflow hidden child under scale(): Chromium vs canvas candidates. usage: node q43-card.mjs
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 500, height: 500 }, deviceScaleFactor: 1 })
await page.setContent('<body style="margin:0;background:#050a05"><div id=a></div><canvas id=c style="position:absolute;left:0;top:0;display:none"></canvas></body>')
const geoms = []
for (const [W, H] of [[233, 377], [221, 301], [300, 200]]) for (const s of [0.8, 0.9]) for (const r of [0, 10]) for (const bwid of [4]) geoms.push({ W, H, s, r, bw: bwid, sh: +(process.env.SH ?? 1) })
const dom = async (g) => { await page.evaluate((g) => { document.getElementById('c').style.display = 'none'; const a = document.getElementById('a'); a.innerHTML = `<div style="position:absolute;left:100px;top:60px;width:${g.W}px;height:${g.H}px;box-sizing:border-box;border:${g.bw}px solid #fbbf24;border-radius:${g.r}px;overflow:hidden;background:linear-gradient(135deg,#f59e0b,#7c3aed);${g.sh ? 'box-shadow:4px 10px 24px 2px rgba(0,0,0,.7);' : ''}transform:scale(${g.s});transform-origin:50% 50%"><div style="position:absolute;inset:0;background:#d63c7c"></div></div>` }, g); return PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: 500, height: 500 } })) }
const cv = async (g, mode) => { await page.evaluate(([g, mode]) => { const cv = document.getElementById('c'); document.getElementById('a').innerHTML = ''; cv.style.display = 'block'; cv.width = 500; cv.height = 500; const ctx = cv.getContext('2d'); ctx.fillStyle = '#050a05'; ctx.fillRect(0, 0, 500, 500)
  const L = 100, T = 60, cx = L + g.W / 2, cy = T + g.H / 2
  const lay = document.createElement('canvas'); lay.width = 500; lay.height = 500; const l = lay.getContext('2d'); l.translate(cx, cy); l.scale(g.s, g.s); l.translate(-cx, -cy)
  const rr = (c, x, y, w, h, r) => { c.beginPath(); if (r > 0) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h) }
  if (g.sh && (mode.startsWith('sh-aa') || mode === 'sh-hard')) { const sh = document.createElement('canvas'); sh.width = 500; sh.height = 500; const sc = sh.getContext('2d'); sc.setTransform(l.getTransform()); const FAR = 40000
    if (mode === 'sh-hard') { sc.beginPath(); sc.rect(-1e5, -1e5, 2e5, 2e5); if (g.r > 0) sc.roundRect(L, T, g.W, g.H, g.r); else sc.rect(L, T, g.W, g.H); sc.clip('evenodd') }
    sc.shadowColor = 'rgba(0,0,0,.7)'; sc.shadowBlur = 24 * g.s; sc.shadowOffsetX = (4 + FAR) * g.s; sc.shadowOffsetY = 10 * g.s; sc.fillStyle = '#000'; rr(sc, L - 2 - FAR, T - 2, g.W + 4, g.H + 4, g.r > 0 ? g.r + 2 : 0); sc.fill()
    if (mode.startsWith('sh-aa')) { sc.globalCompositeOperation = 'destination-out'; rr(sc, L, T, g.W, g.H, g.r); sc.fillStyle = '#000'; sc.fill() }
    ctx.drawImage(sh, 0, 0) }
  const dd = (+mode.split(':')[1] || 0) / g.s; rr(l, L + dd, T + dd, g.W - 2 * dd, g.H - 2 * dd, Math.max(0, g.r - dd)); { const gr = l.createLinearGradient(L, T, L + g.W, T + g.H); gr.addColorStop(0, '#f59e0b'); gr.addColorStop(1, '#7c3aed'); l.fillStyle = gr } l.fill()
  // ring
  l.beginPath(); if (g.r > 0) l.roundRect(L, T, g.W, g.H, g.r); else l.rect(L, T, g.W, g.H); const ir = Math.max(0, g.r - g.bw); if (ir > 0) l.roundRect(L + g.bw, T + g.bw, g.W - 2 * g.bw, g.H - 2 * g.bw, ir); else l.rect(L + g.bw, T + g.bw, g.W - 2 * g.bw, g.H - 2 * g.bw); l.fillStyle = '#fbbf24'; l.fill('evenodd')
  const child = document.createElement('canvas'); child.width = 500; child.height = 500; const c2 = child.getContext('2d'); c2.setTransform(l.getTransform()); c2.fillStyle = '#d63c7c'; c2.fillRect(L + g.bw, T + g.bw, g.W - 2 * g.bw, g.H - 2 * g.bw)
  if (mode !== 'plain') { c2.globalCompositeOperation = 'destination-in'; rr(c2, L + g.bw, T + g.bw, g.W - 2 * g.bw, g.H - 2 * g.bw, ir); c2.fillStyle = '#000'; c2.fill() }
  l.save(); l.setTransform(1, 0, 0, 1, 0, 0); l.drawImage(child, 0, 0); l.restore()
  // outer mask
  l.globalCompositeOperation = 'destination-in'; rr(l, L, T, g.W, g.H, g.r); l.fillStyle = '#000'; l.fill()
  ctx.drawImage(lay, 0, 0) }, [g, mode]); return PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: 500, height: 500 } })) }

const Y = [251, 191, 36], I = [214, 60, 124]
const fit = (p) => { // least squares p ~ x*I + y*Y over 3 channels
  let a = 0, b = 0, c = 0, d = 0, e = 0
  for (let k = 0; k < 3; k++) { a += I[k] * I[k]; b += I[k] * Y[k]; c += Y[k] * Y[k]; d += I[k] * p[k]; e += Y[k] * p[k] }
  const det = a * c - b * b; return [(d * c - e * b) / det, (a * e - b * d) / det] }
for (const s of [0.8, 0.9, 0.7, 0.6]) for (const bg of ['grad', 'none']) {
  const g = { W: 300, H: 200, s, r: 0, bw: 4, sh: 0 }
  const L = 100, T = 60, cx = L + g.W / 2, cy = T + g.H / 2
  await page.evaluate(([g, bg]) => { document.getElementById('c').style.display = 'none'; document.getElementById('a').innerHTML = `<div style="position:absolute;left:100px;top:60px;width:${g.W}px;height:${g.H}px;box-sizing:border-box;border:${g.bw}px solid #fbbf24;overflow:hidden;${bg === 'grad' ? 'background:linear-gradient(135deg,#f59e0b,#7c3aed);' : ''}transform:scale(${g.s});transform-origin:50% 50%"><div style="position:absolute;inset:0;background:#d63c7c"></div></div>` }, [g, bg])
  const im = PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: 500, height: 500 } }))
  const outer = cx - g.W / 2 * s, inner = outer + 4 * s
  const px = Math.floor(inner)
  const k = (cy | 0) * 500 + px, v = [im.data[k * 4], im.data[k * 4 + 1], im.data[k * 4 + 2]]
  const [x, y] = fit(v)
  console.log('s', s, bg, 'outer', outer, 'inner edge', inner.toFixed(2), 'frac border cov', (inner - px).toFixed(2), 'pix', v.join(','), 'fit image', x.toFixed(2), 'yellow', y.toFixed(2))
}
await browser.close()
