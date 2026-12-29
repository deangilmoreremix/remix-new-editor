// slice final23: DOM vs DOM, which local position does the browser really paint? usage: node q23-domdom.mjs <htmlA> <htmlB>  (prints diff pixel count of two browser screenshots)
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import fs from 'node:fs'
const [a, bb, w = '1400', h = '300'] = process.argv.slice(2)
const br = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH }); const p = await br.newPage({ viewport: { width: +w, height: +h } })
const shot = async (f) => { await p.setContent(`<body style="margin:0;background:#335"><div style="position:absolute;inset:0">${fs.readFileSync(f, 'utf8')}</div></body>`); return PNG.sync.read(await p.screenshot()) }
const A = await shot(a), B = await shot(bb); let n = 0
for (let i = 0; i < A.data.length; i += 4) if (Math.abs(A.data[i] - B.data[i]) + Math.abs(A.data[i + 1] - B.data[i + 1]) + Math.abs(A.data[i + 2] - B.data[i + 2]) > 40) n++
console.log('DOM vs DOM diffpx', n); await br.close()
