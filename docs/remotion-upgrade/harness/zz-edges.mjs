import { chromium } from 'playwright'
import { PNG } from 'pngjs'
const [id, aspect, frameArg] = process.argv.slice(2)
const frames = frameArg.split(',').map(Number)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 2000, height: 1200 } })
await page.goto(`http://localhost:${process.env.PORT}/`, { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.__ready === true)
const info = await page.evaluate((c) => window.__cmpInfo(c), { id, aspect })
for (const frame of frames) {
await page.evaluate((c) => window.__cmpMount(c), { id, aspect, frame })
const cards = await page.evaluate(() => {
  const out = []
  for (const el of document.getElementById('stage').querySelectorAll('*')) {
    if (!getComputedStyle(el).backgroundImage.includes('url(') || el.children.length === 0 && false) continue
    const cs = getComputedStyle(el); if (cs.transform === 'none') continue
    const t = el.style.transform; const m = /scale\(([\d.]+)\)/.exec(t); if (!m) continue
    const b0 = el.getBoundingClientRect()
    el.style.transform = 'none'; const b = el.getBoundingClientRect(); el.style.transform = t
    out.push({ s: +m[1], left: b.left, top: b.top, w: b.width, h: b.height, rect: [b0.left, b0.top, b0.width, b0.height] })
  }
  return out })
const P = PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: info.width, height: info.height } }))
const r = await page.evaluate((c) => window.__cmpCapture(c), { id, aspect, frame })
const E = PNG.sync.read(Buffer.from(r.png, 'base64'))
const lum = (im, x, y) => { const k = (y * im.width + x) * 4; return im.data[k] * .3 + im.data[k + 1] * .59 + im.data[k + 2] * .11 }
const cov = (im, get, out, edgeIn) => { const o = get(out), i = get(edgeIn); return o === i ? NaN : 0 }
console.log('frame', frame)
cards.forEach((c, n) => {
  const cx = Math.round(c.left + c.w / 2), cy = Math.round(c.top + c.h / 2)
  const sl = Math.round(c.left), sr = Math.round(c.left + c.w), st = Math.round(c.top), sb = Math.round(c.top + c.h)
  const ccx = (sl + sr) / 2, ccy = (st + sb) / 2, hw = (sr - sl) / 2 * c.s, hh = (sb - st) / 2 * c.s
  const pred = { L: ccx - hw, R: ccx + hw, T: ccy - hh, B: ccy + hh }
  const f3 = (v) => v.toFixed(3)
  const edgeCov = (im, axis, side, pos) => {
    // pos: true edge coordinate; pixel p = floor(pos) (left/top: first partly covered; right/bottom: last partly covered)
    const p = Math.floor(pos)
    const g = axis === 'x' ? (q) => lum(im, q, cy) : (q) => lum(im, cx, q)
    const out = side < 0 ? g(p - 1) : g(p + 1), inn = side < 0 ? g(p + 1) : g(p - 1)
    return (g(p) - out) / (inn - out)
  }
  const row = []
  for (const [nm, ax, sd, pos] of [['L', 'x', -1, pred.L], ['R', 'x', 1, pred.R], ['T', 'y', -1, pred.T], ['B', 'y', 1, pred.B]]) {
    const frac = nm === 'L' || nm === 'T' ? 1 - (pos - Math.floor(pos)) : pos - Math.floor(pos)
    row.push(`${nm} true ${f3(frac)} P ${f3(edgeCov(P, ax, sd, pos))} E ${f3(edgeCov(E, ax, sd, pos))}`)
  }
  console.log(`card${n + 1} s=${c.s} layout=[${[c.left, c.top, c.w, c.h].map(f3)}]`, row.join(' | '))
})
}
await browser.close()
