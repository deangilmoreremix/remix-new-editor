// Slice final41: print the svg markup (inline styles and data URLs stripped) after applyRenderCompat.
import { chromium } from 'playwright'
import fs from 'node:fs'
const html = fs.readFileSync(process.argv[2], 'utf8')
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const p = await b.newPage({ viewport: { width: 960, height: 540 } })
await p.goto(`http://localhost:${process.env.PORT}/htmlprobe.html`, { waitUntil: 'networkidle' }); await p.waitForFunction(() => window.__ready === true)
const r = await p.evaluate((h) => { document.body.innerHTML = '<div id=w>' + h + '</div>'; const w = document.getElementById('w'); window.__compat(w); return w.querySelector('svg').outerHTML.replace(/ (style|data-hf-svgst)="[^"]*"/g, '').replace(/base64,[^"')]*/g, 'B64') }, html)
console.log(r); await b.close()
