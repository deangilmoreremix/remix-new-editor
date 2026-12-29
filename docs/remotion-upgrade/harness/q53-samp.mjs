// slice final53: is the url() background mismatch geometry or sampling? DOM cover tile on integer / fractional boxes vs canvas drawImage of the float tile, per smoothing quality.
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 400, height: 520 } })
await page.setContent(`<body style="margin:0;background:#000"></body>`)
await page.evaluate(() => new Promise((r) => { const c = document.createElement('canvas'); c.width = 480; c.height = 360; const x = c.getContext('2d')
  for (let j = 0; j < 12; j++) for (let i = 0; i < 16; i++) { x.fillStyle = (i + j) % 2 ? `rgb(${40 + i * 10},${60 + j * 12},200)` : `rgb(230,${200 - j * 8},${50 + i * 9})`; x.fillRect(i * 30, j * 30, 30, 30) }
  const im = new Image(); im.onload = () => { window.__img = im; r() }; im.src = c.toDataURL() }))
const size = process.argv[2] || 'cover'
const cases = (process.argv.slice(3).length ? process.argv.slice(3) : ['10,10,294,389', '10,10,294,432', '10,10,200,150', '10,10,300,300', '10,10,233,171']).map((s) => s.split(',').map(Number))
const q = ['low', 'medium', 'high']
for (const [L, T, W, H] of cases) {
  await page.evaluate(({ L, T, W, H, size }) => { document.body.innerHTML = `<div style="position:absolute;left:${L}px;top:${T}px;width:${W}px;height:${H}px;background:url(${window.__img.src}) 50% 50% / ${size} no-repeat"></div>` }, { L, T, W, H, size })
  const s = PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: 400, height: 520 } }))
  const sl = Math.round(L), st = Math.round(T), sw = Math.round(L + W) - sl, sh = Math.round(T + H) - st
  const k = size === 'cover' ? Math.max(sw / 480, sh / 360) : Math.min(sw / 480, sh / 360), tw = 480 * k, th = 360 * k, X = sl + (sw - tw) / 2, Y = st + (sh - th) / 2
  const out = []
  for (const qq of q) { const n = await page.evaluate(({ sd, sl, st, sw, sh, X, Y, tw, th, qq }) => { const cv = document.createElement('canvas'); cv.width = 400; cv.height = 520; const x = cv.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#000'; x.fillRect(0, 0, 400, 520); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = qq; x.save(); x.beginPath(); x.rect(sl, st, sw, sh); x.clip(); x.drawImage(window.__img, X, Y, tw, th); x.restore()
      const d = x.getImageData(0, 0, 400, 520).data; let c = 0, mx = 0; for (let j = st; j < st + sh; j++) for (let i = sl; i < sl + sw; i++) { const p = (j * 400 + i) * 4; const df = Math.abs(d[p] - sd[p]) + Math.abs(d[p + 1] - sd[p + 1]) + Math.abs(d[p + 2] - sd[p + 2]); if (df > 40) c++; mx = Math.max(mx, df) } return [c, mx] }, { sd: Array.from(s.data), sl, st, sw, sh, X, Y, tw, th, qq }); out.push(`${qq}:${n[0]}px/max${n[1]}`) }
  console.log([L, T, W, H].join(','), 'tile', tw.toFixed(2), th.toFixed(2), '|', out.join(' '))
}
await browser.close()
