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
async function cv(c, snap, ep) { await page.evaluate(({ c, snap, ep }) => { window.__blinkEP = ep; const cv = document.getElementById('c'); document.getElementById('a').innerHTML = ''; cv.style.display = 'block'; cv.width = 300; cv.height = 240; const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 300, 240); ctx.translate(10, 10); if (c.scale) ctx.scale(c.scale, c.scale)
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
    for (let y = 0; y < c.h; y += th) for (let x = 0; x < c.w; x += tw) { ctx.save(); ctx.translate(x, y); ctx.beginPath(); ctx.rect(0, 0, tw, th); ctx.clip(); ctx.fillStyle = parse(layers[i], tw, th); ctx.fillRect(0, 0, tw, th); ctx.restore() } } }, { c, snap, ep }); return PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: 300, height: 240 } })) }
const diff = (a, b) => { let n = 0; for (let k = 0; k < a.data.length; k += 4) if (Math.abs(a.data[k] - b.data[k]) + Math.abs(a.data[k + 1] - b.data[k + 1]) + Math.abs(a.data[k + 2] - b.data[k + 2]) > 40) n++; return n }
import fs from 'node:fs'

const c={img:bg[1][1],size:'20px 20px',w:200,h:150}
const a=await dom(c), b=await cv(c,false,'img')


const ex=(im,tx,ty)=>{let r='';for(let y=0;y<20;y++){for(let x=0;x<20;x++){const k=((ty*20+y+10)*300+tx*20+x+10)*4;r+=im.data[k]>127?'.':'#'}r+='\n'}return r}
const gi=await page.evaluate(()=>{const d=document.getElementById('c').getContext('2d').getImageData(0,0,300,240).data;return Array.from(d.slice(0,300*240*4))})
let sm=0;for(let k=0;k<gi.length;k++)if(gi[k]!==b.data[k])sm++;console.log('screenshot vs getImageData byte mismatches',sm)
const ref=ex(a,0,0)
let nd=0;for(let ty=0;ty<7;ty++)for(let tx=0;tx<10;tx++){const t=ex(a,tx,ty);let n=0;for(let i=0;i<t.length;i++)if(t[i]!==ref[i])n++;if(n)nd++;if(ty==0)console.log('tile',tx,ty,'dom differs from tile0 by',n,'cv',(()=>{const u=ex(b,tx,ty);let m=0;for(let i=0;i<u.length;i++)if(u[i]!==ref[i])m++;return m})())}
console.log('tiles in dom differing from tile0:',nd)
console.log(ex(b,2,0)); console.log(ex(b,4,0))
await browser.close()