// slice final23: which fractional local offsets does the browser paint identically? DOM only. usage: node q23-scan.mjs <scale> <axis x|y> <from> <to> <step>
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
const [scale, axis, from, to, step] = process.argv.slice(2)
const br = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH }); const p = await br.newPage({ viewport: { width: 1400, height: 400 } })
const shot = async (l, t) => { await p.setContent(`<body style="margin:0;background:#335"><div style="position:absolute;left:0;top:0;width:700px;height:200px;transform-origin:0 0;transform:scale(${scale})"><div style="position:absolute;left:${l}px;top:${t}px;font:700 ${process.env.FS ?? 40}px -apple-system,'Segoe UI',Roboto,sans-serif;line-height:${process.env.LH ?? 'normal'};color:#fff;white-space:nowrap">Book online today www.smithandsons.com</div></div></body>`); return PNG.sync.read(await p.screenshot()) }
const eq = (A, B) => { let n = 0; for (let i = 0; i < A.data.length; i += 4) if (Math.abs(A.data[i] - B.data[i]) + Math.abs(A.data[i + 1] - B.data[i + 1]) + Math.abs(A.data[i + 2] - B.data[i + 2]) > 40) n++; return n }
const base = axis === 'x' ? await shot(20, 20) : await shot(20, 20)
let out = []
for (let v = +from; v <= +to + 1e-9; v += +step) { const s = axis === 'x' ? await shot(v, 20) : await shot(20, v); out.push(`${v.toFixed(2)}:${eq(base, s)}`) }
console.log(`scale ${scale} axis ${axis} (diff vs offset 20):`, out.join(' ')); await br.close()
