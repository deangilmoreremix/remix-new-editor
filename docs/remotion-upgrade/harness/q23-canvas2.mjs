import { chromium } from 'playwright'
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH }); const p = await b.newPage()
const r = await p.evaluate(() => {
  const out = {}
  const rr = (x, X, Y, w, h, r) => { x.beginPath(); x.moveTo(X + r, Y); x.lineTo(X + w - r, Y); x.ellipse(X + w - r, Y + r, r, r, 0, -Math.PI / 2, 0); x.lineTo(X + w, Y + h - r); x.ellipse(X + w - r, Y + h - r, r, r, 0, 0, Math.PI / 2); x.lineTo(X + r, Y + h); x.ellipse(X + r, Y + h - r, r, r, 0, Math.PI / 2, Math.PI); x.lineTo(X, Y + r); x.ellipse(X + r, Y + r, r, r, 0, Math.PI, Math.PI * 1.5); x.closePath() }
  const T = [0.87, 0, 0, 0.87, 41.6, 32.305]
  for (const [name, mk] of [['canvas', () => { const c = document.createElement('canvas'); c.width = 640; c.height = 360; return c }], ['offscreen', () => new OffscreenCanvas(640, 360)]]) for (const rad of [0, 14]) for (const how of ['clip', 'fill']) {
    const c = mk(); const x = c.getContext('2d'); x.fillStyle = '#335'; x.fillRect(0, 0, 640, 360)
    x.save(); x.setTransform(...T); x.fillStyle = '#ff0'
    if (how === 'clip') { rr(x, 50, 181, 540, 135, rad); x.clip(); x.fillRect(50, 181, 540, 135) } else { rr(x, 50, 181, 540, 135, rad); x.fill() }
    x.restore()
    out[`${name} r${rad} ${how}`] = [188, 189, 190, 191].map((y) => x.getImageData(300, y, 1, 1).data.slice(0, 3).join(','))
  }
  return out
})
for (const [k, v] of Object.entries(r)) console.log(k.padEnd(24), v.join('  '))
await b.close()
