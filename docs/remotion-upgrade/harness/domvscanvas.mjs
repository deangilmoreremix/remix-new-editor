// DOM (browser) vs canvas fillText for the same rotated/translated/faded tile text, no web-renderer involved
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' })
const p = await b.newPage({ viewport: { width: 700, height: 400 } })
const F = "900 150px -apple-system,'Segoe UI',Roboto,sans-serif"
const CLIP = process.env.CLIP !== '0'
const cases = [['plain0', '', 0, 0, 0, 1], ['rot20', 'transform:rotate(20deg)', 0, 0, 20, 1], ['trans+rot', 'transform:translate(37.3px,-22.9px) rotate(-31deg)', 37.3, -22.9, -31, 1], ['trans+rot+op', 'opacity:.7;transform:translate(37.3px,-22.9px) rotate(-31deg)', 37.3, -22.9, -31, .7]]
for (const [label, css, tx, ty, rot, op] of cases) {
  await p.setContent(`<body style="margin:0;background:#233"><div style="position:absolute;left:100px;top:60px;width:400px;height:240px;${CLIP ? 'overflow:hidden;' : ''}background:#6b3;${css}"><div style="position:absolute;left:0;top:0;width:400px;height:240px;display:flex;align-items:center;justify-content:center"><div id=t style="font:${F};color:#f7f7f7;letter-spacing:5px;line-height:1;${process.env.SH ? 'text-shadow:0 6px 30px rgba(0,0,0,0.3)' : ''}">Reveal</div></div></div>`)
  const dom = PNG.sync.read(await p.screenshot())
  // geometry from an untransformed copy
  const g = await p.evaluate(() => { const t = document.getElementById('t'); t.parentElement.parentElement.style.transform = 'none'; const r = document.createRange(); r.selectNodeContents(t); const q = r.getBoundingClientRect(); return { x: q.left, y: q.top, h: q.height } })
  const png = await p.evaluate(({ g, tx, ty, rot, op, F, CLIP, SH }) => {
    document.body.innerHTML = '<canvas id=c width=700 height=400 style="position:absolute;left:0;top:0"></canvas>'
    const c = document.getElementById('c'), x = c.getContext('2d'); x.fillStyle = '#233'; x.fillRect(0, 0, 700, 400)
    const draw = (cx) => { cx.translate(tx, ty); cx.translate(300, 180); cx.rotate(rot * Math.PI / 180); cx.translate(-300, -180); if (CLIP) { cx.beginPath(); cx.rect(100, 60, 400, 240); cx.clip() }; cx.fillStyle = '#6b3'; cx.fillRect(100, 60, 400, 240); cx.font = F; cx.letterSpacing = '5px'; cx.fillStyle = '#f7f7f7'; if (SH) { const m = cx.getTransform(); cx.shadowColor = 'rgba(0,0,0,0.3)'; cx.shadowBlur = 30; cx.shadowOffsetX = 0 * m.a + 6 * m.c; cx.shadowOffsetY = 0 * m.b + 6 * m.d }; const me = cx.measureText('Reveal'); const asc = me.fontBoundingBoxAscent, desc = me.fontBoundingBoxDescent; cx.fillText('Reveal', g.x, g.y + asc + (g.h - asc - desc) / 2) }
    if (op < 1) { const l = document.createElement('canvas'); l.width = 700; l.height = 400; const lx = l.getContext('2d'); lx.save(); draw(lx); lx.restore(); x.globalAlpha = op; x.drawImage(l, 0, 0); x.globalAlpha = 1 } else { x.save(); draw(x); x.restore() }
    return c.toDataURL()
  }, { g, tx, ty, rot, op, F, CLIP, SH: !!process.env.SH })
  const cv = PNG.sync.read(Buffer.from(png.split(',')[1], 'base64'))
  let n = 0, br = 0, dk = 0; for (let i = 0; i < dom.data.length; i += 4) { const d = dom.data[i] - cv.data[i]; if (Math.abs(d) + Math.abs(dom.data[i+1]-cv.data[i+1]) + Math.abs(dom.data[i+2]-cv.data[i+2]) > 40) { n++; if (d < 0) br++; else dk++ } }
  console.log(label.padEnd(14), 'diffpx', n, 'canvas brighter', br, 'darker', dk)
}
await b.close()
