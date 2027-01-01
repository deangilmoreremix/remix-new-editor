// slice final39: scan one tile coordinate (Y) of a cover background against Blink. usage: node q39-scan.mjs L T W H size pos  (prints best Y for each th in list)
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
const [L, T, W, H] = process.argv.slice(2, 6).map(Number)
const size = process.argv[6] ?? 'cover', pos = process.argv[7] ?? '20% 80%'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 500, height: 400 } })
await page.setContent(`<body style="margin:0;background:#808080"></body>`)
await page.evaluate(() => new Promise((r) => { const c = document.createElement('canvas'); c.width = 480; c.height = 360; const x = c.getContext('2d'); x.fillStyle = '#246'; x.fillRect(0, 0, 480, 360); x.fillStyle = '#fc4'; for (let i = 0; i < 480; i += 30) for (let j = 0; j < 360; j += 30) if (((i + j) / 30) % 2 === 0) x.fillRect(i, j, 30, 30); x.strokeStyle = '#fff'; x.lineWidth = 5; x.strokeRect(10, 10, 460, 340); const i = new Image(); i.onload = () => { window.__img = i; r() }; i.src = c.toDataURL() }))
await page.evaluate(({ L, T, W, H, size, pos }) => { document.body.innerHTML = `<div style="position:absolute;left:${L}px;top:${T}px;width:${W}px;height:${H}px;background:url(${window.__img.src}) ${pos} / ${size} no-repeat"></div>` }, { L, T, W, H, size, pos })
const shot = Array.from(PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: 500, height: 400 } })).data)
const res = await page.evaluate(({ L, T, W, H, shot, size, pos }) => {
  const img = window.__img; const sl = Math.round(L), st = Math.round(T), sw = Math.round(L + W) - sl, sh = Math.round(T + H) - st
  const pm = pos.split(' ').map((v) => parseFloat(v) / 100)
  const kf = (size === 'cover' ? Math.max : Math.min)(W / 480, H / 360), ks = (size === 'cover' ? Math.max : Math.min)(sw / 480, sh / 360)
  const cv = document.createElement('canvas'); cv.width = 500; cv.height = 400; const x = cv.getContext('2d', { willReadFrequently: true })
  const ev = (X, Y, tw, th) => { x.fillStyle = '#808080'; x.fillRect(0, 0, 500, 400); x.save(); x.beginPath(); x.rect(sl, st, sw, sh); x.clip(); x.drawImage(img, X, Y, tw, th); x.restore(); const d = x.getImageData(0, 0, 500, 400).data; let px = 0, sad = 0; for (let k = 0; k < d.length; k += 4) { const dd = Math.abs(d[k] - shot[k]) + Math.abs(d[k + 1] - shot[k + 1]) + Math.abs(d[k + 2] - shot[k + 2]); sad += dd; if (dd > 40) px++ } return [sad, px] }
  const out = { snapped: [sl, st, sw, sh] }
  const ntw = 480 * kf, nth = 360 * kf
  let X = L + (W - ntw) * pm[0], Y = T + (H - nth) * pm[1], tw = ntw, th = nth, best = [1e18]
  for (let pass = 0; pass < 3; pass++) {
    best = [1e18]; let bx = X, btw = tw
    for (let a = X - 1.5; a <= X + 1.5; a += 0.125) for (let b = tw - 2; b <= tw + 2; b += 0.125) { const r = ev(a, Y, b, th); if (r[0] < best[0]) { best = r; bx = a; btw = b } }
    X = bx; tw = btw; best = [1e18]; let by = Y, bth = th
    for (let a = Y - 1.5; a <= Y + 1.5; a += 0.125) for (let b = th - 2; b <= th + 2; b += 0.125) { const r = ev(X, a, tw, b); if (r[0] < best[0]) { best = r; by = a; bth = b } }
    Y = by; th = bth
  }
  out.fit = { X, Y, tw, th, sad: best[0], px: best[1] }; out.nominal = { X: L + (W - ntw) * pm[0], Y: T + (H - nth) * pm[1], tw: ntw, th: nth }
  return out
}, { L, T, W, H, shot, size, pos })
console.log(JSON.stringify(res))
await browser.close()
