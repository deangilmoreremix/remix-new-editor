// usage: PORT=5401 CHROMIUM_PATH=... node glyphrot.mjs  -- single rotated glyph, browser vs web-renderer export, several angles/variants
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
const W = 640, H = 360
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const p = await b.newPage({ viewport: { width: W, height: H } })
await p.goto(`http://localhost:${process.env.PORT ?? 5401}/htmlprobe.html`, { waitUntil: 'networkidle' }); await p.waitForFunction(() => window.__ready === true)
const GS = "font:900 170px -apple-system,'Segoe UI',Roboto,sans-serif;color:#fff;letter-spacing:6px;line-height:1;"
const copy = (extra) => `<div style="position:absolute;${GS}color:rgba(0,0,0,0.3);filter:blur(15px);transform:translateY(6px);${extra}">Re</div>`
const glyph = (extra, rot, tsh = '', marker = '', pre = '') => `<div style="position:absolute;left:120px;top:60px;width:400px;height:240px;background:#1d4ed8;display:flex;align-items:center;justify-content:center;transform:rotate(${rot}deg);${extra}">${marker}${pre}<div style="font:900 170px -apple-system,'Segoe UI',Roboto,sans-serif;color:#fff;letter-spacing:6px;line-height:1;${tsh}">Re</div></div>`
const M = '<div style="position:absolute;left:0;top:0;width:1px;height:1px;mix-blend-mode:multiply"></div>'
const SH = 'text-shadow:0 6px 30px rgba(0,0,0,0.3);'
const variants = { sepcopy: ['opacity:.7;', '', M, copy('')], sepcopyNoOp: ['', '', '', copy('')], shadowNoOp: ['', SH, '', ''], opac: ['opacity:.7;', '', M], opacshadow: ['opacity:.7;', SH, M] }
const stat = (a, c) => { let n = 0, sa = 0, sb = 0; for (let i = 0; i < a.data.length; i += 4) { const s = a.data[i] + a.data[i+1] + a.data[i+2], t = c.data[i] + c.data[i+1] + c.data[i+2]; sa += s; sb += t; if (Math.abs(a.data[i]-c.data[i]) + Math.abs(a.data[i+1]-c.data[i+1]) + Math.abs(a.data[i+2]-c.data[i+2]) > 40) n++ } return { px: n, pct: +(100*n/(W*H)).toFixed(3), sumRatio: +(sb/sa).toFixed(5) } }
for (const [vn, [v, tsh, mk, pre]] of Object.entries(variants)) for (const rot of [0, 20, 137]) {
  const html = glyph(v, rot, tsh, mk, pre)
  const r = await p.evaluate(([h]) => window.__run(h, 640, 360, false), [html])
  await p.setContent(`<body style="margin:0;background:#335"><div style="position:absolute;inset:0">${html}</div></body>`)
  const ref = PNG.sync.read(await p.screenshot())
  const exp = PNG.sync.read(Buffer.from(r.png, 'base64'))
  console.log(vn.padEnd(10), String(rot).padStart(3), JSON.stringify(stat(ref, exp)))
  await p.goto(`http://localhost:${process.env.PORT ?? 5401}/htmlprobe.html`, { waitUntil: 'networkidle' }); await p.waitForFunction(() => window.__ready === true)
}
await b.close()
