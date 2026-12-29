// DOM overflow:hidden clip edge of a rotated box vs canvas clip with different snapping of the clip rect (browser only)
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' })
const p = await b.newPage({ viewport: { width: 700, height: 400 } })
const boxes = [[100.4, 60.3, 400.5, 240.7], [100.92, 60.92, 300.33, 150.66], [99.6, 59.5, 128.7, 99.5]]
const modes = { raw: (x, y, w, h) => [x, y, w, h], round: (x, y, w, h) => { const l = Math.round(x), t = Math.round(y); return [l, t, Math.round(x + w) - l, Math.round(y + h) - t] }, floorceil: (x, y, w, h) => { const l = Math.floor(x), t = Math.floor(y); return [l, t, Math.ceil(x + w) - l, Math.ceil(y + h) - t] } }
for (const rot of [-31, 7, 20, 90]) for (const [x, y, w, h] of boxes) {
  const tx = 11.3, ty = -7.7
  await p.setContent(`<body style="margin:0;background:#233"><div style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;overflow:hidden;background:#6b3;transform:translate(${tx}px,${ty}px) rotate(${rot}deg)"></div></body>`)
  const dom = PNG.sync.read(await p.screenshot())
  const out = []
  for (const [mn, f] of Object.entries(modes)) {
    const png = await p.evaluate(({ x, y, w, h, tx, ty, rot }) => {
      document.body.innerHTML = '<canvas id=c width=700 height=400 style="position:absolute;left:0;top:0"></canvas>'
      const c = document.getElementById('c'), cx = c.getContext('2d'); cx.fillStyle = '#233'; cx.fillRect(0, 0, 700, 400)
      cx.translate(tx, ty); const ox = x + w / 2, oy = y + h / 2; cx.translate(ox, oy); cx.rotate(rot * Math.PI / 180); cx.translate(-ox, -oy)
      cx.beginPath(); cx.rect(x, y, w, h); cx.clip(); cx.fillStyle = '#6b3'; cx.fillRect(x - 5, y - 5, w + 10, h + 10); return c.toDataURL()
    }, { x: f(x, y, w, h)[0], y: f(x, y, w, h)[1], w: f(x, y, w, h)[2], h: f(x, y, w, h)[3], tx, ty, rot })
    const cv = PNG.sync.read(Buffer.from(png.split(',')[1], 'base64'))
    let n = 0; for (let i = 0; i < dom.data.length; i += 4) if (Math.abs(dom.data[i] - cv.data[i]) + Math.abs(dom.data[i+1]-cv.data[i+1]) + Math.abs(dom.data[i+2]-cv.data[i+2]) > 40) n++
    out.push(mn + ':' + n)
  }
  console.log('rot', rot, [x, y, w, h].join(','), out.join('  '))
}
await b.close()
