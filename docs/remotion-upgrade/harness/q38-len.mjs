import { chromium } from 'playwright'
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH }); const p = await b.newPage()
await p.setContent('<svg id=s xmlns="http://www.w3.org/2000/svg"></svg>')
const rows = await p.evaluate(() => { const out = []; const s = document.getElementById('s'); for (const [w, h, r] of [[232, 127, 31], [296, 196, 12], [329, 173, 12], [100, 60, 18], [200, 100, 33], [300,200,50],[300,200,12.5],[96,56,18]]) { const e = document.createElementNS('http://www.w3.org/2000/svg', 'rect'); e.setAttribute('width', w); e.setAttribute('height', h); e.setAttribute('rx', r); e.setAttribute('ry', r); s.appendChild(e); out.push([w, h, r, e.getTotalLength(), 2 * (w - 2 * r) + 2 * (h - 2 * r) + 2 * Math.PI * r]) } return out })
console.log(rows.map((r) => r.map((v) => +v.toFixed(3)).join(' ')).join('\n')); await b.close()
