// slice final39: brute-force every combination of {tile source area, tile rounding, position origin, free space, position rounding, rect snapping} against Blink for fractional boxes.
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import fs from 'node:fs'
const imgArg = process.argv[2] ?? 'checker'
const size = process.argv[3] ?? 'contain'
const pos = process.argv[4] ?? '20% 80%'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 500, height: 400 } })
let src
if (imgArg === 'checker') src = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 480; c.height = 360; const x = c.getContext('2d'); x.fillStyle = '#246'; x.fillRect(0, 0, 480, 360); x.fillStyle = '#fc4'; for (let i = 0; i < 480; i += 30) for (let j = 0; j < 360; j += 30) if (((i + j) / 30) % 2 === 0) x.fillRect(i, j, 30, 30); x.strokeStyle = '#fff'; x.lineWidth = 5; x.strokeRect(10, 10, 460, 340); return c.toDataURL() })
else if (imgArg === 'ramp') src = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 480; c.height = 360; const x = c.getContext('2d'); const d = x.createImageData(480, 360); for (let j = 0; j < 360; j++) for (let i = 0; i < 480; i++) { const k = (j * 480 + i) * 4; d.data[k] = Math.round(i * 255 / 479); d.data[k + 1] = Math.round(j * 255 / 359); d.data[k + 2] = 0; d.data[k + 3] = 255 } x.putImageData(d, 0, 0); return c.toDataURL() })
else src = 'data:image/png;base64,' + fs.readFileSync(imgArg).toString('base64')
await page.setContent(`<body style="margin:0;background:#808080"></body>`)
await page.evaluate((s) => new Promise((r) => { const i = new Image(); i.onload = () => { window.__img = i; r() }; i.src = s }), src)
const cases = process.env.CASES ? JSON.parse(process.env.CASES) : [[20, 20, 240.5, 180], [20, 20, 240, 180.5], [20, 20, 200, 100.4], [20, 20, 200.6, 100.6], [20.3, 20.3, 200.4, 100.4], [20.5, 20.5, 200.5, 100.5], [20, 20, 300, 100.5], [20, 20, 100.5, 300]]
const shots = []
for (const [L, T, W, H] of cases) {
  await page.evaluate(({ L, T, W, H, size, pos }) => { document.body.innerHTML = `<div style="position:absolute;left:${L}px;top:${T}px;width:${W}px;height:${H}px;background:url(${window.__img.src}) ${pos} / ${size} no-repeat"></div>` }, { L, T, W, H, size, pos })
  shots.push(Array.from(PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: 500, height: 400 } })).data))
}
const res = await page.evaluate(({ cases, shots, size, pos }) => {
  const img = window.__img, iw = img.naturalWidth, ih = img.naturalHeight
  const pm = pos === 'center' ? [0.5, 0.5] : pos.split(' ').map((v) => parseFloat(v) / 100)
  const cv = document.createElement('canvas'); cv.width = 500; cv.height = 400; const x = cv.getContext('2d', { willReadFrequently: true })
  const rd = { raw: (v) => v, round: Math.round, floor: Math.floor, ceil: Math.ceil }
  const table = {}
  for (const area of ['float', 'snap', 'min', 'floor']) for (const tr of ['raw', 'round', 'floor', 'ceil']) for (const org of ['float', 'snap']) for (const free of ['float', 'snap']) for (const pr of ['raw', 'round', 'floor']) for (const rect of ['none', 'snapRect', 'snapRectKeepScale']) for (const clip of ['snap']) {
    const key = [area, 'tile:' + tr, 'org:' + org, 'free:' + free, 'pos:' + pr, rect].join(' ')
    let tot = 0;  const per = []
    cases.forEach(([L, T, W, H], ci) => {
      const sl = Math.round(L), st = Math.round(T), sw = Math.round(L + W) - sl, sh = Math.round(T + H) - st
      const [aw, ah] = area === 'float' ? [W, H] : area === 'min' ? [Math.min(W, sw), Math.min(H, sh)] : area === 'floor' ? [Math.floor(W), Math.floor(H)] : [sw, sh]
      const k = (size === 'cover' ? Math.max : Math.min)(aw / iw, ah / ih)
      const tw = rd[tr](iw * k), th = rd[tr](ih * k)
      const fw = free === 'float' ? W : sw, fh = free === 'float' ? H : sh
      let X = (org === 'float' ? L : sl) + (fw - tw) * pm[0], Y = (org === 'float' ? T : st) + (fh - th) * pm[1]
      let w2 = tw, h2 = th
      if (rect === 'snapRectKeepScale') { const x0 = Math.round(X), y0 = Math.round(Y); X = x0; Y = y0 } else if (rect === 'snapRect') { const x0 = Math.round(X), y0 = Math.round(Y); w2 = Math.round(X + tw) - x0; h2 = Math.round(Y + th) - y0; X = x0; Y = y0 } else { X = rd[pr](X); Y = rd[pr](Y) }
      x.fillStyle = '#808080'; x.fillRect(0, 0, 500, 400); x.save(); x.beginPath(); x.rect(sl, st, sw, sh); x.clip(); x.imageSmoothingQuality = 'low'; x.drawImage(img, X, Y, w2, h2); x.restore()
      const d = x.getImageData(0, 0, 500, 400).data, s = shots[ci]; let px = 0; for (let j = st; j < st + sh; j++) for (let i = sl; i < sl + sw; i++) { const q = (j * 500 + i) * 4; px += Math.abs(d[q] - s[q]) + Math.abs(d[q + 1] - s[q + 1]) } px = +(px / (sw * sh)).toFixed(2)
      tot += px; per.push(px)
    })
    table[key] = [tot, per]
  }
  return Object.entries(table).sort((a, b) => a[1][0] - b[1][0]).slice(0, 12)
}, { cases, shots, size, pos })
for (const [k, [t, per]] of res) console.log(String(t).padStart(6), k, per.join(','))
await browser.close()
