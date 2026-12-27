// slice final23: for one frame, every text node's local geometry (ancestor transform chain) and its shift between preview and export (vertical profile match).
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
const [id, aspect, frame, filter = ''] = [process.argv[2], process.argv[3], +process.argv[4], process.argv[5]]
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 2000, height: 1200 } })
await page.goto(`http://localhost:${process.env.PORT ?? 5425}/`, { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.__ready === true)
const info = await page.evaluate((c) => window.__cmpInfo(c), { id, aspect })
await page.setViewportSize({ width: Math.max(2000, info.width + 40), height: Math.max(1200, info.height + 40) })
await page.evaluate((c) => window.__cmpMount(c), { id, aspect, frame })
const nodes = await page.evaluate((flt) => {
  const out = []; const w = document.createTreeWalker(document.querySelector('[data-remotion-design]') ?? document.body, NodeFilter.SHOW_TEXT)
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const t = n.textContent.trim(); if (!t || (flt && !t.includes(flt))) continue
    const el = n.parentElement; const r = document.createRange(); r.selectNodeContents(n); const q = r.getBoundingClientRect(); if (q.width === 0) continue
    const chain = []; for (let p = el; p && p !== document.body; p = p.parentElement) { const cs = getComputedStyle(p); if (cs.transform !== 'none') chain.push(cs.transform.slice(0, 40)) }
    const cs = getComputedStyle(el)
    // model: the browser paints the text at round(offset from the nearest transformed ancestor's box origin) in that ancestor's content space
    let N = null; for (let p = el; p && p !== document.body; p = p.parentElement) if (getComputedStyle(p).transform !== 'none') { N = p; break }
    let pred = null
    if (N) {
      const own = new DOMMatrix(getComputedStyle(N).transform); let Kp = 1
      for (let p = N.parentElement; p && p !== document.body; p = p.parentElement) { const tt = getComputedStyle(p).transform; if (tt !== 'none') Kp *= new DOMMatrix(tt).a }
      const keep = N.style.transform; N.style.transform = 'none'
      const nr = N.getBoundingClientRect(); const r2 = document.createRange(); r2.selectNodeContents(n); const q2 = r2.getBoundingClientRect(); N.style.transform = keep
      const ou = nr.top / Kp; const oy = (q2.top - nr.top) / Kp, ox = (q2.left - nr.left) / Kp
      pred = { Kn: +own.a.toFixed(4), Kp: +Kp.toFixed(4), oy: +oy.toFixed(3), roundDy: +((Math.round(oy) - oy) * own.a * Kp).toFixed(3), nodeDy: +((Math.round(ou) - ou) * Kp).toFixed(3), ou: +ou.toFixed(3), roundDx: +((Math.round(ox) - ox) * own.a * Kp).toFixed(3) }
    }
    out.push({ pred, t: t.slice(0, 22), x: +q.left.toFixed(2), y: +q.top.toFixed(2), w: +q.width.toFixed(2), h: +q.height.toFixed(2), fs: cs.fontSize, lh: cs.lineHeight, nchain: chain.length })
  }
  return out
}, filter)
const p = PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: info.width, height: info.height } }))
const r = await page.evaluate((c) => window.__cmpCapture(c), { id, aspect, frame }); const e = PNG.sync.read(Buffer.from(r.png, 'base64'))
const lum = (im, x, y) => { const i = (y * im.width + x) * 4; return im.data[i] + im.data[i + 1] + im.data[i + 2] }
for (const n of nodes) {
  const x0 = Math.max(0, Math.floor(n.x) - 2), x1 = Math.min(info.width - 1, Math.ceil(n.x + n.w) + 2), y0 = Math.max(0, Math.floor(n.y) - 6), y1 = Math.min(info.height - 1, Math.ceil(n.y + n.h) + 6)
  // best integer + subpixel (by profile centroid) vertical shift: compare centre of mass of |lum - bg| per row
  const prof = (im) => { const rows = []; const bg = lum(im, x0, y0); let s = 0, m = 0; for (let y = y0; y <= y1; y++) { let a = 0; for (let x = x0; x <= x1; x++) a += Math.abs(lum(im, x, y) - bg); rows.push(a); s += a; m += a * y } return { cy: m / Math.max(1, s), s } }
  const a = prof(p), b = prof(e)
  console.log(JSON.stringify({ ...n, dyExportMinusPreview: +(b.cy - a.cy).toFixed(3), sumRatio: +(b.s / Math.max(1, a.s)).toFixed(3) }))
}
await browser.close()
