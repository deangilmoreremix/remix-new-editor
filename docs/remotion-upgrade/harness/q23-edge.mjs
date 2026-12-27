// slice final23: where does the browser put the edge of a scaled card, and where does the web renderer put it?
// usage: PORT=5425 CHROMIUM_PATH=... node q23-edge.mjs <html file> [w h]
// For every element with data-card, prints: layout rect (transform off), expected edges for A (unsnapped), B (local rect snapped), and the measured
// browser edge / export edge (from the antialiased coverage on the card's centre row / column against the background colour).
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import fs from 'node:fs'
const [file, w = '640', h = '360'] = process.argv.slice(2)
const html = fs.readFileSync(file, 'utf8')
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const p = await b.newPage({ viewport: { width: +w, height: +h } })
await p.goto(`http://localhost:${process.env.PORT ?? 5425}/htmlprobe.html`, { waitUntil: 'networkidle' }); await p.waitForFunction(() => window.__ready === true)
await p.evaluate((v) => { window.__snapCards = v }, process.env.SNAP === '1')
const r = await p.evaluate(([h, w, ht]) => window.__run(h, +w, +ht, false), [html, w, h])
if (!r.ok) { console.log('ERR', r.error); process.exit(1) }
const exp = PNG.sync.read(Buffer.from(r.png, 'base64'))
console.log(JSON.stringify(await p.evaluate(() => window.__snapRes)))
await p.setContent(`<body style="margin:0;background:#335"><div style="position:absolute;inset:0">${html}</div></body>`)
const ref = PNG.sync.read(await p.screenshot())
const cards = await p.evaluate(() => [...document.querySelectorAll('[data-card]')].map((e) => {
  const t = e.style.transform; e.style.transform = 'none'; const L = e.getBoundingClientRect(); e.style.transform = t
  const T = e.getBoundingClientRect(); const cs = getComputedStyle(e)
  return { L: [L.left, L.top, L.right, L.bottom], T: [T.left, T.top, T.right, T.bottom], origin: cs.transformOrigin, tr: t }
}))
// edge position from coverage: scan a line, background = first pixel, fill = pixel at the middle; edge = first index + (1 - coverage)
const bg = (img, x, y) => { const i = (y * img.width + x) * 4; return [img.data[i], img.data[i + 1], img.data[i + 2]] }
const edge = (img, line, vertical, from, to, step) => { // returns subpixel edge coordinate scanning from..to
  const get = (k) => vertical ? bg(img, line, k) : bg(img, k, line)
  const c0 = get(from), c1 = get((from + to) >> 1); const ch = [0, 1, 2].reduce((m, i) => Math.abs(c1[i] - c0[i]) > Math.abs(c1[m] - c0[m]) ? i : m, 0)
  const den = c1[ch] - c0[ch]; if (Math.abs(den) < 8) return null
  let sum = 0; for (let k = from; step > 0 ? k <= (from + to) >> 1 : k >= (from + to) >> 1; k += step) sum += Math.min(1, Math.max(0, (get(k)[ch] - c0[ch]) / den))
  // sum of coverages from `from` to the middle: edge = middle - sum (rising) ; for decreasing direction mirror
  const mid = (from + to) >> 1; return step > 0 ? mid + 1 - sum : mid + sum
}
for (const [i, c] of cards.entries()) {
  const [l, t, rr, bt] = c.T, cx = Math.round((l + rr) / 2), cy = Math.round((t + bt) / 2)
  const m = (img) => ({
    top: edge(img, cx, true, Math.floor(t) - 4, cy, 1), bottom: edge(img, cx, true, Math.ceil(bt) + 4, cy, -1),
    left: edge(img, cy, false, Math.floor(l) - 4, cx, 1), right: edge(img, cy, false, Math.ceil(rr) + 4, cx, -1) })
  const f = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v == null ? null : +v.toFixed(2)]))
  console.log(i, 'layout', c.L.map((v) => +v.toFixed(2)).join(','), 'origin', c.origin, c.tr)
  console.log('  true  ', c.T.map((v) => +v.toFixed(2)).join(','), '(l,t,r,b)')
  console.log('  browser', JSON.stringify(f(m(ref)))); console.log('  export ', JSON.stringify(f(m(exp))))
}
await b.close()
