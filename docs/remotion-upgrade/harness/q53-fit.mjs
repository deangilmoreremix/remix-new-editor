// slice final53: brute-force the tile (X,Y,tw,th) Blink used for `url() 50% 50% / cover no-repeat` in a box: exhaustive grid, canvas drawImage, count differing px. usage: node q53-fit.mjs L,T,W,H [size] [pos]
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 400, height: 520 } })
await page.setContent(`<body style="margin:0;background:#000"></body>`)
await page.evaluate(() => new Promise((r) => { const c = document.createElement('canvas'); c.width = 480; c.height = 360; const x = c.getContext('2d')
  for (let j = 0; j < 12; j++) for (let i = 0; i < 16; i++) { x.fillStyle = (i + j) % 2 ? `rgb(${40 + i * 10},${60 + j * 12},200)` : `rgb(230,${200 - j * 8},${50 + i * 9})`; x.fillRect(i * 30, j * 30, 30, 30) }
  const im = new Image(); im.onload = () => { window.__img = im; r() }; im.src = c.toDataURL() }))
export async function dom(L, T, W, H, size = 'cover', pos = '50% 50%') {
  await page.evaluate(({ L, T, W, H, size, pos }) => { document.body.innerHTML = `<div style="position:absolute;left:${L}px;top:${T}px;width:${W}px;height:${H}px;background:url(${window.__img.src}) ${pos} / ${size} no-repeat"></div>` }, { L, T, W, H, size, pos })
  const s = PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: 400, height: 520 } })); return Array.from(s.data) }
export async function search(sd, snap, ranges) { // ranges: {X:[lo,hi,step],...}
  return await page.evaluate(({ sd, snap, ranges }) => { const [sl, st, sw, sh] = snap; const cv = document.createElement('canvas'); cv.width = 400; cv.height = 520; const x = cv.getContext('2d', { willReadFrequently: true }); x.imageSmoothingEnabled = true
    const cost = (X, Y, tw, th) => { x.fillStyle = '#000'; x.fillRect(0, 0, 400, 520); x.save(); x.beginPath(); x.rect(sl, st, sw, sh); x.clip(); x.drawImage(window.__img, X, Y, tw, th); x.restore(); const d = x.getImageData(sl, st, sw, sh).data; let c = 0; for (let j = 0; j < sh; j++) for (let i = 0; i < sw; i++) { const k = (j * sw + i) * 4, q = ((st + j) * 400 + sl + i) * 4; if (Math.abs(d[k] - sd[q]) + Math.abs(d[k + 1] - sd[q + 1]) + Math.abs(d[k + 2] - sd[q + 2]) > 40) c++ } return c }
    const it = (r) => { const o = []; for (let v = r[0]; v <= r[1] + 1e-9; v += r[2]) o.push(v); return o }
    let best = [1e9]; for (const tw of it(ranges.tw)) for (const th of it(ranges.th)) for (const X of it(ranges.X)) for (const Y of it(ranges.Y)) { const c = cost(X, Y, tw, th); if (c < best[0]) best = [c, X, Y, tw, th] } return best }, { sd, snap, ranges }) }
export async function mipSearch(sd, snap, X0, Y0, tw, th) {
  return await page.evaluate(({ sd, snap, X0, Y0, tw, th }) => { const [sl, st, sw, sh] = snap; const cv = document.createElement('canvas'); cv.width = 400; cv.height = 520; const x = cv.getContext('2d', { willReadFrequently: true })
    const res = []
    for (const level of [0, 1, 2]) for (const mq of ['low', 'high']) for (const fq of ['low', 'high']) {
      // mip: draw the picture at 1/2^level size
      const mw = Math.round(480 / 2 ** level), mh = Math.round(360 / 2 ** level); const m = document.createElement('canvas'); m.width = mw; m.height = mh; const mx = m.getContext('2d'); mx.imageSmoothingEnabled = true; mx.imageSmoothingQuality = mq; mx.drawImage(window.__img, 0, 0, mw, mh)
      let best = [1e9]
      for (const dy of [-0.25, -0.125, 0, 0.125, 0.25]) for (const dx of [-0.25, 0, 0.25]) { x.fillStyle = '#000'; x.fillRect(0, 0, 400, 520); x.save(); x.beginPath(); x.rect(sl, st, sw, sh); x.clip(); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = fq; x.drawImage(m, X0 + dx, Y0 + dy, tw, th); x.restore()
        const d = x.getImageData(sl, st, sw, sh).data; let c = 0; for (let j = 0; j < sh; j++) for (let i = 0; i < sw; i++) { const k = (j * sw + i) * 4, q = ((st + j) * 400 + sl + i) * 4; if (Math.abs(d[k] - sd[q]) + Math.abs(d[k + 1] - sd[q + 1]) + Math.abs(d[k + 2] - sd[q + 2]) > 40) c++ } if (c < best[0]) best = [c, dx, dy] }
      res.push(`L${level} mip:${mq} fin:${fq} -> ${best.join('/')}`) }
    return res }, { sd, snap, X0, Y0, tw, th }) }
export async function rowsCols(sd, snap, X, Y, tw, th) {
  return await page.evaluate(({ sd, snap, X, Y, tw, th }) => { const [sl, st, sw, sh] = snap; const cv = document.createElement('canvas'); cv.width = 400; cv.height = 520; const x = cv.getContext('2d', { willReadFrequently: true }); x.imageSmoothingEnabled = true
    x.fillStyle = '#000'; x.fillRect(0, 0, 400, 520); x.save(); x.beginPath(); x.rect(sl, st, sw, sh); x.clip(); x.drawImage(window.__img, X, Y, tw, th); x.restore()
    const d = x.getImageData(sl, st, sw, sh).data; const rows = {}, cols = {}; for (let j = 0; j < sh; j++) for (let i = 0; i < sw; i++) { const k = (j * sw + i) * 4, q = ((st + j) * 400 + sl + i) * 4; const df = Math.abs(d[k] - sd[q]) + Math.abs(d[k + 1] - sd[q + 1]) + Math.abs(d[k + 2] - sd[q + 2]); if (df > 40) { rows[j] = (rows[j] || 0) + 1; cols[i] = (cols[i] || 0) + 1 } }
    return { rows, cols } }, { sd, snap, X, Y, tw, th }) }
if (process.argv[1].endsWith('q53-fit.mjs')) {
  const [L, T, W, H] = process.argv[2].split(',').map(Number); const sl = Math.round(L), st = Math.round(T), sw = Math.round(L + W) - sl, sh = Math.round(T + H) - st
  const sd = await dom(L, T, W, H, process.argv[3], process.argv[4])
  const k = Math.max(sw / 480, sh / 360), tw0 = 480 * k, th0 = 360 * k
  const ranges = { tw: [tw0 - 1, tw0 + 1, 0.25], th: [th0 - 1, th0 + 1, 0.25], X: [sl + (sw - tw0) / 2 - 1.5, sl + (sw - tw0) / 2 + 1.5, 0.125], Y: [st + (sh - th0) / 2 - 1.5, st + (sh - th0) / 2 + 1.5, 0.125] }
  console.log('snap', sl, st, sw, sh, 'float tile', tw0.toFixed(3), th0.toFixed(3), 'float origin', (sl + (sw - tw0) / 2).toFixed(3), (st + (sh - th0) / 2).toFixed(3))
  if (process.argv[5] === 'rc') { const r = await rowsCols(sd, [sl, st, sw, sh], sl + (sw - tw0) / 2, st + (sh - th0) / 2, tw0, th0); const f = (o) => Object.entries(o).filter(e => e[1] > 20).map(e => e.join(':')).join(' '); console.log('rows', f(r.rows)); console.log('cols', f(r.cols)); await browser.close(); process.exit(0) }
  if (process.argv[5] === 'mip') { console.log((await mipSearch(sd, [sl, st, sw, sh], sl + (sw - tw0) / 2, st + (sh - th0) / 2, tw0, th0)).join('\n')); await browser.close(); process.exit(0) }
  console.log('best [cost,X,Y,tw,th]', JSON.stringify(await search(sd, [sl, st, sw, sh], ranges))); await browser.close() }
