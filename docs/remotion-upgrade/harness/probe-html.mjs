// usage: PORT=5372 node probe-html.mjs out.png 'html' [w h compat]  (or html from file via @file)
import { chromium } from 'playwright'
import fs from 'node:fs'
let [out, html, w = '640', h = '360', compat = '0'] = process.argv.slice(2)
if (html.startsWith('@')) html = fs.readFileSync(html.slice(1), 'utf8')
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const p = await b.newPage({ viewport: { width: +w, height: +h } })
p.on('pageerror', (e) => console.log('pageerror', String(e).slice(0, 200)))
await p.goto(`http://localhost:${process.env.PORT ?? 5372}/htmlprobe.html`, { waitUntil: 'networkidle' }); await p.waitForFunction(() => window.__ready === true)
const r = await p.evaluate(([h, w, ht, c]) => window.__run(h, +w, +ht, c === 'full' || c.startsWith('seq:') ? c : c === '1'), [html, w, h, compat])
if (!r.ok) console.log('ERR', r.error); else fs.writeFileSync(out, Buffer.from(r.png, 'base64'))
// reference: browser
await p.setContent(`<body style="margin:0;background:#335"><div style="position:absolute;inset:0">${html}</div></body>`); await p.screenshot({ path: out.replace('.png', '-ref.png') })
await b.close()
