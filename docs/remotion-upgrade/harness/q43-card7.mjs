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
  const bgm = mode.split(':')[1]
  const BL = (ang, w, h) => { const f = Math.fround; const a = f(ang); const slope = f(Math.tan(f(f(90 - a) * f(Math.PI / 180)))); const ps = f(-1 / slope); const hh = f(h / 2), hw = f(w / 2); const ex = a < 180 ? hw : -hw, ey = a < 90 || a >= 270 ? hh : -hh; const c = f(ey - f(ps * ex)); const endx = f(c / f(slope - ps)); const endy = f(f(ps * endx) + c); return [f(hw - endx), f(hh + endy), f(hw + endx), f(hh - endy)] }
  
  { const pw = g.W - 2 * g.bw, ph = g.H - 2 * g.bw
    if (bgm === 'none') { /* no background under the border */ }
    else if (bgm === 'pat') { const Dw = Math.ceil(pw * g.s - 1e-6), Dh = Math.ceil(ph * g.s - 1e-6); const t = document.createElement('canvas'); t.width = Dw; t.height = Dh; const tc = t.getContext('2d'); tc.scale(Dw / pw, Dh / ph); const ln = BL(135, pw, ph); const gr = tc.createLinearGradient(...ln); gr.addColorStop(0, '#f59e0b'); gr.addColorStop(1, '#7c3aed'); tc.fillStyle = gr; tc.fillRect(0, 0, pw, ph)
      const pat = l.createPattern(t, 'repeat'); pat.setTransform(new DOMMatrix().translate(L + g.bw, T + g.bw).scale(pw / Dw, ph / Dh)); l.fillStyle = pat; rr(l, L, T, g.W, g.H, g.r); l.fill() }
    else { const ln = BL(135, g.W - 2 * g.bw, g.H - 2 * g.bw); const gr = l.createLinearGradient(L + g.bw + ln[0], T + g.bw + ln[1], L + g.bw + ln[2], T + g.bw + ln[3]); gr.addColorStop(0, '#f59e0b'); gr.addColorStop(1, '#7c3aed'); l.fillStyle = gr; const dd = (parseFloat(bgm.slice(5)) || 0) / g.s; rr(l, L + dd, T + dd, g.W - 2 * dd, g.H - 2 * dd, Math.max(0, g.r - dd)); l.fill() } }
  // ring
  l.beginPath(); if (g.r > 0) l.roundRect(L, T, g.W, g.H, g.r); else l.rect(L, T, g.W, g.H); const ir = Math.max(0, g.r - g.bw); if (ir > 0) l.roundRect(L + g.bw, T + g.bw, g.W - 2 * g.bw, g.H - 2 * g.bw, ir); else l.rect(L + g.bw, T + g.bw, g.W - 2 * g.bw, g.H - 2 * g.bw); l.fillStyle = '#fbbf24'; l.fill('evenodd')
  const child = document.createElement('canvas'); child.width = 500; child.height = 500; const c2 = child.getContext('2d'); c2.setTransform(l.getTransform()); c2.fillStyle = '#d63c7c'; c2.fillRect(L + g.bw, T + g.bw, g.W - 2 * g.bw, g.H - 2 * g.bw)
  if (mode !== 'plain') { c2.globalCompositeOperation = 'destination-in'; rr(c2, L + g.bw, T + g.bw, g.W - 2 * g.bw, g.H - 2 * g.bw, ir); c2.fillStyle = '#000'; c2.fill() }
  l.save(); l.setTransform(1, 0, 0, 1, 0, 0); l.drawImage(child, 0, 0); l.restore()
  // outer mask
  l.globalCompositeOperation = 'destination-in'; rr(l, L, T, g.W, g.H, g.r); l.fillStyle = '#000'; l.fill()
  ctx.drawImage(lay, 0, 0) }, [g, mode]); return PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: 500, height: 500 } })) }
const diff = (a, b) => { let n = 0; for (let k = 0; k < a.data.length; k += 4) if (Math.abs(a.data[k] - b.data[k]) + Math.abs(a.data[k + 1] - b.data[k + 1]) + Math.abs(a.data[k + 2] - b.data[k + 2]) > 40) n++; return n }
const MODES = (process.env.MODES ?? 'sh-aa:0,sh-aa:0.5,sh-aa:1,sh-aa:1.5').split(','); const sums = Object.fromEntries(MODES.map((m) => [m, 0]))
for (const g of geoms) { const d = await dom(g); const r = {}; for (const m of MODES) { r[m] = diff(d, await cv(g, m)); sums[m] += r[m] } if (process.env.V) console.log(JSON.stringify(g), r) }
console.log('total mismatched px over', geoms.length, 'cases', sums)
await browser.close()
