// Slice final41: render html through renderStillOnWeb (seq:<passes>) and print what the renderer serialised for each inline <svg> (data URLs stripped).
import { chromium } from 'playwright'
import fs from 'node:fs'
const html = fs.readFileSync(process.argv[2], 'utf8'); const seq = process.argv[3] ?? 'seq:rc'
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const p = await b.newPage({ viewport: { width: 960, height: 540 } })
await p.addInitScript(() => { const o = XMLSerializer.prototype.serializeToString; window.__ser = []; XMLSerializer.prototype.serializeToString = function (n) { const s = o.call(this, n); if (n.tagName?.toLowerCase() === 'svg') window.__ser.push(s); return s } })
await p.goto(`http://localhost:${process.env.PORT}/htmlprobe.html`, { waitUntil: 'networkidle' }); await p.waitForFunction(() => window.__ready === true)
const r = await p.evaluate(async ([h, c]) => { const r = await window.__run(h, 960, 540, c); return { ok: r.ok, ser: window.__ser.map((s) => s.replace(/ (data-hf-svgst)="[^"]*"/g, '').replace(/base64,[^"')]*/g, 'B64')) } }, [html, seq])
console.log(r.ok, r.ser.length); console.log(r.ser.at(-1)?.slice(0, +(process.env.N ?? 2500))); await b.close()
