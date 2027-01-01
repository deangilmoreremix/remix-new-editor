// slice final39: standalone Chromium probe of CSS background-image tile geometry (contain/cover, position %, fractional boxes) vs canvas drawImage candidates.
// usage: CHROMIUM_PATH= node q39-bgtile.mjs <image.png|checker> [transform-scale]
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import fs from 'node:fs'
const [imgArg = 'checker', scaleArg = '1'] = process.argv.slice(2)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 700, height: 500 }, deviceScaleFactor: 1 })
let src
if (imgArg === 'checker') src = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 480; c.height = 360; const x = c.getContext('2d'); x.fillStyle = '#246'; x.fillRect(0, 0, 480, 360); x.fillStyle = '#fc4'; for (let i = 0; i < 480; i += 30) for (let j = 0; j < 360; j += 30) if (((i + j) / 30) % 2 === 0) x.fillRect(i, j, 30, 30); x.strokeStyle = '#fff'; x.lineWidth = 5; x.strokeRect(10, 10, 460, 340); return c.toDataURL() })
else src = 'data:image/png;base64,' + fs.readFileSync(imgArg).toString('base64')
await page.setContent(`<body style="margin:0;background:#808080"></body>`)
const info = await page.evaluate((s) => new Promise((r) => { const i = new Image(); i.onload = () => { window.__img = i; r([i.naturalWidth, i.naturalHeight]) }; i.src = s }), src)
const [iw, ih] = info
// candidate rules
const rules = {
  // area = unsnapped box; tile float; pos float; dest = box float
  float: (L, T, W, H, size, pp) => { const a = [W, H]; return { a, L, T } },
}
const K = +scaleArg
const rnd = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647
const R = rnd(7)
const cases = []
for (let n = 0; n < 40; n++) {
  const size = ['contain', 'cover'][n % 2]
  const L = 20 + R() * 100, T = 20 + R() * 100
  const W = 120 + R() * 200, H = 90 + R() * 160
  const pp = [['20% 80%'], ['center'], ['0% 0%'], ['70% 30%']][n % 4][0]
  cases.push({ size, L, T, W, H, pp })
}
const results = []
const variants = []
for (const areaMode of ['float', 'snap']) for (const tileMode of ['float', 'round', 'snapSize', 'ceil']) for (const posMode of ['float', 'round', 'snapOff']) variants.push({ areaMode, tileMode, posMode })
const score = Object.fromEntries(variants.map((v) => [JSON.stringify(v), { px: 0, sad: 0 }]))
for (const c of cases) {
  const out = await page.evaluate(({ c, K }) => {
    document.body.innerHTML = ''
    const host = document.createElement('div')
    host.style.cssText = `position:absolute;left:0;top:0;width:700px;height:500px;transform-origin:0 0;transform:scale(${K})`
    const d = document.createElement('div')
    d.style.cssText = `position:absolute;left:${c.L}px;top:${c.T}px;width:${c.W}px;height:${c.H}px;background:url(${window.__img.src}) ${c.pp} / ${c.size} no-repeat`
    host.appendChild(d); document.body.appendChild(host)
    return true
  }, { c, K })
  const clip = { x: 0, y: 0, width: 700, height: 500 }
  const shot = PNG.sync.read(await page.screenshot({ clip }))
  for (const v of variants) {
    const data = await page.evaluate(({ c, v, K }) => {
      const cv = document.createElement('canvas'); cv.width = 700; cv.height = 500
      const x = cv.getContext('2d'); x.fillStyle = '#808080'; x.fillRect(0, 0, 700, 500)
      const img = window.__img, iw = img.naturalWidth, ih = img.naturalHeight
      const S = (a) => a * K
      // device-space box
      const dl = S(c.L), dt = S(c.T), dw = S(c.W), dh = S(c.H)
      const sl = Math.round(dl), st = Math.round(dt), sw = Math.round(dl + dw) - sl, sh = Math.round(dt + dh) - st
      const [aw, ah] = v.areaMode === 'float' ? [dw, dh] : [sw, sh]
      const k = c.size === 'cover' ? Math.max(aw / iw, ah / ih) : Math.min(aw / iw, ah / ih)
      let tw = iw * k, th = ih * k
      if (v.tileMode === 'round') { tw = Math.round(tw); th = Math.round(th) }
      else if (v.tileMode === 'ceil') { tw = Math.ceil(tw); th = Math.ceil(th) }
      const pm = { '20% 80%': [0.2, 0.8], center: [0.5, 0.5], '0% 0%': [0, 0], '70% 30%': [0.7, 0.3] }[c.pp]
      let px = (aw - tw) * pm[0], py = (ah - th) * pm[1]
      if (v.posMode === 'round') { px = Math.round(px); py = Math.round(py) }
      const ox = v.areaMode === 'float' ? dl : sl, oy = v.areaMode === 'float' ? dt : st
      let X = ox + px, Y = oy + py
      if (v.posMode === 'snapOff') { X = Math.round(ox + px); Y = Math.round(oy + py) }
      if (v.tileMode === 'snapSize') { const x2 = Math.round(X + tw), y2 = Math.round(Y + th); X = Math.round(X); Y = Math.round(Y); tw = x2 - X; th = y2 - Y }
      x.save(); x.beginPath(); x.rect(sl, st, sw, sh); x.clip()
      x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'low'
      x.drawImage(img, X, Y, tw, th); x.restore()
      return cv.toDataURL()
    }, { c, v, K })
    const e = PNG.sync.read(Buffer.from(data.split(',')[1], 'base64'))
    let px = 0, sad = 0
    for (let k = 0; k < shot.data.length; k += 4) { const d = Math.abs(shot.data[k] - e.data[k]) + Math.abs(shot.data[k + 1] - e.data[k + 1]) + Math.abs(shot.data[k + 2] - e.data[k + 2]); if (d > 40) px++; sad += d }
    const s = score[JSON.stringify(v)]; s.px += px; s.sad += sad
  }
}
const rows = Object.entries(score).sort((a, b) => a[1].px - b[1].px)
console.log(`image ${iw}x${ih} scale ${K}, ${cases.length} cases`)
for (const [k, s] of rows.slice(0, 8)) console.log(k, s.px, (s.sad / cases.length).toFixed(0))
console.log('worst', rows[rows.length - 1][0], rows[rows.length - 1][1].px)
await browser.close()
