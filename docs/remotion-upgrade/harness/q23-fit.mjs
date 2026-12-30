// slice final23: for text at scale 1 (or any parent scale), which constant vertical shift of the renderer's fillText best matches the browser?
// usage: node q23-fit.mjs <fontPx> <lineHeight> <scale> <blockTop,...>  -> per blockTop: best shift (local px) and its diff, vs shift 0
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
const [fs_, lh, scale, tops] = process.argv.slice(2)
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const p = await b.newPage({ viewport: { width: 1400, height: 700 } })
await p.addInitScript(() => { for (const K of [CanvasRenderingContext2D, self.OffscreenCanvasRenderingContext2D].filter(Boolean)) { const o = K.prototype.fillText; K.prototype.fillText = function (t, x, y, w) { return o.call(this, t, x, y + (window.__shift || 0), w) } } })
await p.goto(`http://localhost:${process.env.PORT ?? 5425}/htmlprobe.html`, { waitUntil: 'networkidle' }); await p.waitForFunction(() => window.__ready === true)
for (const top of tops.split(',').map(Number)) {
  const NEST = process.env.NEST ? Number(process.env.NEST) : null
  const inner = `<div style="position:absolute;left:20px;top:${top}px;font:700 ${fs_}px -apple-system,'Segoe UI',Roboto,sans-serif;line-height:${lh};color:#fff;white-space:nowrap">Hxg Book online</div>`
  const html = `<div style="position:absolute;left:0;top:0;width:1300px;height:650px;transform-origin:0 0;transform:scale(${scale})">${NEST === null ? inner : `<div style="position:absolute;left:0;top:${NEST}px;width:1000px;height:200px;transform:${process.env.NT ?? 'translate(0px,0px)'}">${inner}</div>`}</div>`
  await p.setContent(`<body style="margin:0;background:#335"><div style="position:absolute;inset:0">${html}</div></body>`)
  // reload harness page afterwards: setContent wipes it, so take the reference first
  const ref = PNG.sync.read(await p.screenshot())
  await p.goto(`http://localhost:${process.env.PORT ?? 5425}/htmlprobe.html`, { waitUntil: 'networkidle' }); await p.waitForFunction(() => window.__ready === true)
  const res = []
  for (let s = -1.5; s <= 1.5001; s += 0.25) {
    await p.evaluate((v) => { window.__shift = v }, s)
    const r = await p.evaluate(([h, w, ht]) => window.__run(h, +w, +ht, false), [html, 1400, 700]); const e = PNG.sync.read(Buffer.from(r.png, 'base64'))
    let n = 0; for (let i = 0; i < ref.data.length; i += 4) if (Math.abs(ref.data[i] - e.data[i]) + Math.abs(ref.data[i + 1] - e.data[i + 1]) + Math.abs(ref.data[i + 2] - e.data[i + 2]) > 40) n++
    res.push([s, n])
  }
  const best = res.reduce((m, r) => r[1] < m[1] ? r : m); const zero = res.find((r) => r[0] === 0)
  console.log(`font ${fs_} lh ${lh} scale ${scale} top ${top}: diff at shift 0 = ${zero[1]}, best shift ${best[0]} -> ${best[1]}`)
}
await b.close()
