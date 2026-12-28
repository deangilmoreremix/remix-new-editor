// slice final38: tiled linear-gradient background: Chromium's own vs per-tile gradient fills, at several scales. usage: node q38-tile.mjs
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 500, height: 400 }, deviceScaleFactor: 1 })
await page.setContent('<body style="margin:0;background:#fff"><div id=a></div><canvas id=c style="position:absolute;left:0;top:0"></canvas></body>')
const bg = [
  ['grid', 'linear-gradient(rgba(0,0,0,.8) 1px, transparent 1px), linear-gradient(90deg, rgba(0,0,0,.8) 1px, transparent 1px)', (s) => `${s}px ${s}px`],
  ['stripe', 'linear-gradient(45deg, #000 25%, transparent 25%, transparent 50%, #000 50%, #000 75%, transparent 75%)', (s) => `${s}px ${s}px`],
  ['half', 'linear-gradient(90deg, #f59e0b, #ef4444)', (s) => `50% 100%`],
]
async function dom(c) { await page.evaluate((c) => { document.getElementById('c').style.display = 'none'; const a = document.getElementById('a'); a.innerHTML = ''; const d = document.createElement('div'); d.style.cssText = `position:absolute;left:10px;top:10px;width:${c.w}px;height:${c.h}px;background-image:${c.img};background-size:${c.size};background-repeat:repeat;` + (c.scale ? `transform:scale(${c.scale});transform-origin:0 0;` : ''); a.appendChild(d) }, c); return PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: 300, height: 240 } })) }
async function cv(c, snap, ep) { await page.evaluate(({ c, snap, ep }) => { window.__blinkEP = ep; window.__tileImg = ep === 'img' || ep === 'put' || ep === 'dev'; window.__tileImgMode = ep; const cv = document.getElementById('c'); document.getElementById('a').innerHTML = ''; cv.style.display = 'block'; cv.width = 300; cv.height = 240; let ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 300, 240); ctx.translate(10, 10); if (c.scale) ctx.scale(c.scale, c.scale)
  const layers = c.img.split(/,\s*(?=linear-gradient)/); const sizes = c.size.split(/,\s*/)
  const parse = (l, w, h) => { const m = /linear-gradient\((?:(\d+)deg,)?\s*(.*)\)$/.exec(l); const ang = m[1] ? +m[1] : 180; const rad = ang * Math.PI / 180, dx = Math.sin(rad), dy = -Math.cos(rad), len = Math.abs(w * dx) + Math.abs(h * dy), cx = w / 2, cy = h / 2; let P = [cx - dx * len / 2, cy - dy * len / 2, cx + dx * len / 2, cy + dy * len / 2]
    if (window.__blinkEP) { const f = Math.fround; const a = f(ang % 360); let p
      if (a === 0) p = [0, h, 0, 0]; else if (a === 90) p = [0, 0, w, 0]; else if (a === 180) p = [0, 0, 0, h]; else if (a === 270) p = [w, 0, 0, 0]
      else { const slope = f(Math.tan(f(f(90 - a) * f(Math.PI / 180)))); const ps = f(-1 / slope); const hh = f(h / 2), hw = f(w / 2); let ex, ey
        if (a < 90) { ex = hw; ey = hh } else if (a < 180) { ex = hw; ey = -hh } else if (a < 270) { ex = -hw; ey = -hh } else { ex = -hw; ey = hh }
        const c = f(ey - f(ps * ex)); const endx = f(c / f(slope - ps)); const endy = f(f(ps * endx) + c)
        p = [f(hw - endx), f(hh + endy), f(hw + endx), f(hh - endy)] }
      P = p }
    const g = ctx.createLinearGradient(P[0], P[1], P[2], P[3])
    const stops = m[2].split(/,\s*(?![^(]*\))/).map((p) => { const mm = /^(.*?)(?:\s+(-?[\d.]+)(%|px))?$/.exec(p.trim()); return { color: mm[1], pos: mm[2] === undefined ? null : mm[3] === '%' ? +mm[2] / 100 : +mm[2] / len } }); if (stops[0].pos === null) stops[0].pos = 0; if (stops[stops.length - 1].pos === null) stops[stops.length - 1].pos = 1; stops.forEach((s) => g.addColorStop(Math.min(1, Math.max(0, s.pos)), s.color)); return g }
  for (let i = layers.length - 1; i >= 0; i--) { const sz = (sizes[i % sizes.length]).split(' '); let tw = sz[0].endsWith('%') ? c.w * parseFloat(sz[0]) / 100 : parseFloat(sz[0]); let th = sz[1].endsWith('%') ? c.h * parseFloat(sz[1]) / 100 : parseFloat(sz[1]); if (snap) { tw = Math.round(tw); th = Math.round(th) }
    if (window.__tileImg) { const t = document.createElement('canvas'); t.width = Math.ceil(tw); t.height = Math.ceil(th); const tc = t.getContext('2d'); const save = ctx; ctx = tc; tc.fillStyle = parse(layers[i], tw, th); tc.fillRect(0, 0, tw, th); ctx = save
      if (window.__tileImgMode === 'dev') { const S = c.scale || 1; const dw = Math.round(tw * S), dh = Math.round(th * S); const t2 = document.createElement('canvas'); t2.width = dw; t2.height = dh; const c2 = t2.getContext('2d'); const sv = ctx; ctx = c2; c2.scale(dw / tw, dh / th); c2.fillStyle = parse(layers[i], tw, th); c2.fillRect(0, 0, tw, th); ctx = sv
        sv.save(); sv.setTransform(1, 0, 0, 1, 0, 0); for (let y = 0; y < c.h; y += th) for (let x = 0; x < c.w; x += tw) sv.drawImage(t2, Math.round(10 + x * S), Math.round(10 + y * S)); sv.restore(); continue }
      const id = tc.getImageData(0, 0, t.width, t.height); const bm = window.__tileImgMode === 'put' ? null : null
      if (window.__tileImgMode === 'put') { for (let y = 0; y < c.h; y += th) for (let x = 0; x < c.w; x += tw) ctx.putImageData(id, x + 10 * (c.scale ? 0 : 1) * 0 + (c.scale ? 0 : 10), y + (c.scale ? 0 : 10)) } else
      for (let y = 0; y < c.h; y += th) for (let x = 0; x < c.w; x += tw) ctx.drawImage(t, x, y) }
    else for (let y = 0; y < c.h; y += th) for (let x = 0; x < c.w; x += tw) { ctx.save(); ctx.translate(x, y); ctx.beginPath(); ctx.rect(0, 0, tw, th); ctx.clip(); ctx.fillStyle = parse(layers[i], tw, th); ctx.fillRect(0, 0, tw, th); ctx.restore() } } }, { c, snap, ep }); return PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: 300, height: 240 } })) }
const diff = (a, b) => { let n = 0; for (let y = 10; y < 160; y++) for (let x = 10; x < 210; x++) { const k = (y * 300 + x) * 4; if (Math.abs(a.data[k] - b.data[k]) + Math.abs(a.data[k + 1] - b.data[k + 1]) + Math.abs(a.data[k + 2] - b.data[k + 2]) > 40) n++ } return n }
import fs from 'node:fs'
if (process.env.DUMP) { const c = { img: bg[1][1], size: '20px 20px', w: 200, h: 150 }; const a = await dom(c), b = await cv(c, false); const Z = 4, W = 80, H = 60; const o = new PNG({ width: W * Z * 2, height: H * Z }); for (let y = 0; y < H * Z; y++) for (let x = 0; x < W * Z; x++) for (const [oi, src] of [[0, a], [1, b]]) { const sx = 10 + (x / Z | 0), sy = 10 + (y / Z | 0); const d = (y * o.width + x + oi * W * Z) * 4, k = (sy * 300 + sx) * 4; o.data[d] = src.data[k]; o.data[d + 1] = src.data[k + 1]; o.data[d + 2] = src.data[k + 2]; o.data[d + 3] = 255 } fs.writeFileSync(process.env.DUMP, PNG.sync.write(o)); await browser.close(); process.exit(0) }
for (const [name, img, sizeFn] of bg) for (const scale of [undefined, 0.9, 0.8]) for (const size of name === 'half' ? [0] : [20, 24]) { const c = { img, size: sizeFn(size), w: 200, h: 150, scale }; const d = await dom(c); console.log(name, 'size', size, 'scale', scale ?? 1, 'plain', diff(d, await cv(c, false)), 'tileImg', diff(d, await cv(c, false, 'img')), 'dev', diff(d, await cv(c, false, 'dev'))) }
await browser.close()
