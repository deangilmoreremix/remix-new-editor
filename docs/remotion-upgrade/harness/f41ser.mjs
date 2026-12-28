// Slice final41: applyRenderCompat, then serialise the svg like @remotion/web-renderer (XMLSerializer -> blob image) and draw it; saves the png.
import { chromium } from 'playwright'
import fs from 'node:fs'
const html = fs.readFileSync(process.argv[2], 'utf8')
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const p = await b.newPage({ viewport: { width: 960, height: 540 } })
await p.goto(`http://localhost:${process.env.PORT}/htmlprobe.html`, { waitUntil: 'networkidle' }); await p.waitForFunction(() => window.__ready === true)
const r = await p.evaluate(async ([h, strip]) => {
  document.body.innerHTML = '<div id=w style="position:absolute;left:0;top:0;width:960px;height:540px">' + h + '</div>'; const w = document.getElementById('w'); window.__compat(w)
  const svg = w.querySelector('svg'); if (strip) for (const e of svg.querySelectorAll('[data-hf-svgst]')) { for (const k of strip.split(',')) e.style.removeProperty(k) }
  const { fill, color, width, height } = getComputedStyle(svg); svg.style.position = 'static'; svg.style.fill = fill; svg.style.color = color
  const s = new XMLSerializer().serializeToString(svg)
  const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(new Blob([s], { type: 'image/svg+xml;charset=utf-8' })) })
  const c = document.createElement('canvas'); c.width = 960; c.height = 540; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 960, 540); x.drawImage(im, 0, 0, 960, 540)
  const d = x.getImageData(0, 0, 960, 540).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 200) n++
  return { n, png: c.toDataURL(), s: s.replace(/base64,[^"')]*/g, 'B64').slice(0, 1500) }
}, [html, process.argv[3] ?? ''])
console.log(r.n); if (process.env.SHOW) console.log(r.s); if (process.env.OUT) fs.writeFileSync(process.env.OUT, Buffer.from(r.png.split(',')[1], 'base64')); await b.close()
