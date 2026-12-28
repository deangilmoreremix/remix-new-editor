// Slice final41: draw an svg file as a blob image on canvas (like the web renderer), optional regex replacements; prints lit pixel count, saves PNG to OUT.
import { chromium } from 'playwright'
import fs from 'node:fs'
let s = fs.readFileSync(process.argv[2], 'utf8')
for (const r of process.argv.slice(3)) { const [a, b = ''] = r.split('=>'); s = s.replace(new RegExp(a, 'g'), b) }
const font = fs.readFileSync(new URL('../../../public/hyperframes/blocks/assets/fonts/Caveat-700-latin.woff2', import.meta.url)).toString('base64'); s = s.replace('B64', font)
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH }); const p = await b.newPage({ viewport: { width: 960, height: 540 } }); await p.setContent('<body></body>')
const r = await p.evaluate(async (svg) => { const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })) })
  const c = document.createElement('canvas'); c.width = 960; c.height = 540; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 960, 540); x.drawImage(im, 0, 0, 960, 540); const d = x.getImageData(0, 0, 960, 540).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 200) n++; return { n, png: c.toDataURL() } }, s)
console.log(r.n); if (process.env.OUT) fs.writeFileSync(process.env.OUT, Buffer.from(r.png.split(',')[1], 'base64')); await b.close()
