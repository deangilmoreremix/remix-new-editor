// slice final53: measure Blink's background tile geometry exactly with a 2-edge picture (R: horizontal edges at src y=90 / 270, G: vertical edges at x=120 / 360).
// Per box: fitted scale and origin per axis from the sub-pixel edge centres. usage: node q53-edge.mjs size pos "L,T,W,H" ...
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
const IW = 480, IH = 360
export async function open() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
  const page = await browser.newPage({ viewport: { width: 900, height: 700 } })
  await page.setContent(`<body style="margin:0;background:#000"></body>`)
  await page.evaluate(([IW, IH]) => new Promise((r) => { const c = document.createElement('canvas'); c.width = IW; c.height = IH; const x = c.getContext('2d'); const d = x.createImageData(IW, IH); for (let j = 0; j < IH; j++) for (let i = 0; i < IW; i++) { const k = (j * IW + i) * 4; d.data[k] = j >= 90 && j < 270 ? 255 : 0; d.data[k + 1] = i >= 120 && i < 360 ? 255 : 0; d.data[k + 2] = 0; d.data[k + 3] = 255 } x.putImageData(d, 0, 0); const im = new Image(); im.onload = () => { window.__img = im; r() }; im.src = c.toDataURL() }), [IW, IH])
  return { browser, page }
}
// centre of the two edges along a line of values v(p) over [p0, p1) (value 0..255), rising edge then falling edge
function edges(v, p0, p1) { // returns [e1, e2] in pixel coordinates
  const half = (p0 + p1) / 2
  let a = 0; for (let p = p0; p < half; p++) a += 1 - v(p) / 255 // black area before the rising edge region
  const e1 = p0 + a
  let b = 0; for (let p = Math.ceil(half); p < p1; p++) b += v(p) / 255 // white area after the falling edge starts
  // falling edge: white area from half to e2
  const e2 = Math.ceil(half) + b
  return [e1, e2]
}
export async function measure(page, size, pos, L, T, W, H, extra = '') {
  await page.evaluate(({ L, T, W, H, size, pos, extra }) => { document.body.innerHTML = `<div style="position:absolute;left:${L}px;top:${T}px;width:${W}px;height:${H}px;background:url(${window.__img.src}) ${pos} / ${size} no-repeat;${extra}"></div>` }, { L, T, W, H, size, pos, extra })
  const s = PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: 900, height: 700 } }))
  const at = (x, y, ch) => s.data[(y * 900 + x) * 4 + ch]
  const sl = Math.round(L), st = Math.round(T), sw = Math.round(L + W) - sl, sh = Math.round(T + H) - st
  // use the middle column / row of the snapped box
  const mx = sl + Math.floor(sw / 2), my = st + Math.floor(sh / 2)
  const [y1, y2] = edges((p) => at(mx, p, 0), st, st + sh)
  const [x1, x2] = edges((p) => at(p, my, 1), sl, sl + sw)
  const sy = (y2 - y1) / 180, sx = (x2 - x1) / 240
  return { snap: [sl, st, sw, sh], sx, sy, ox: x1 - 120 * sx, oy: y1 - 90 * sy, e: [x1, x2, y1, y2] }
}
if (process.argv[1].endsWith('q53-edge.mjs')) {
  const [size, pos, ...cs] = process.argv.slice(2)
  const { browser, page } = await open()
  for (const c of cs) { const [L, T, W, H] = c.split(',').map(Number); const m = await measure(page, size, pos, L, T, W, H)
    console.log(c.padEnd(26), 'snap', m.snap.join(','), '| x: scale', m.sx.toFixed(4), 'tile', (m.sx * IW).toFixed(2), 'origin', m.ox.toFixed(3), '| y: scale', m.sy.toFixed(4), 'tile', (m.sy * IH).toFixed(2), 'origin', m.oy.toFixed(3)) }
  await browser.close()
}
