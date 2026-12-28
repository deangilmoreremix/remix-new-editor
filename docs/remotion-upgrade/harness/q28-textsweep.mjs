// slice final28: for one text (substring filter) at many frames: export-minus-preview vertical centroid shift next to the transform chain translations.
// usage: PORT= CHROMIUM_PATH= node q28-textsweep.mjs <id> <aspect> <frames,comma|auto:N:step> <textFilter> [modes]
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
const [id, aspect, framesArg, flt, modeArg = 'on'] = process.argv.slice(2)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 2000, height: 1200 } })
await page.goto(`http://localhost:${process.env.PORT}/`, { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.__ready === true)
const info = await page.evaluate((c) => window.__cmpInfo(c), { id, aspect })
await page.setViewportSize({ width: Math.max(2000, info.width + 40), height: Math.max(1200, info.height + 40) })
const frames = framesArg.includes(':') ? (() => { const [, s, st] = framesArg.split(':'); const o = []; for (let f = +s; f < info.frames; f += +st) o.push(f); return o })() : framesArg.split(',').map(Number)
const mode = modeArg
await page.evaluate((m) => { window.__masonryCanvas(m !== 'dom'); window.__localSnap(m !== 'dom'); window.__premul(m !== 'dom'); window.__pixAlign(m !== 'dom'); window.__boxSnap(m !== 'dom' && m !== 'text') }, mode)
for (const frame of frames) {
  await page.evaluate((c) => window.__cmpMount(c), { id, aspect, frame })
  const n = await page.evaluate((flt) => {
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n
    for (n = w.nextNode(); n; n = w.nextNode()) if (n.textContent.includes(flt)) break
    if (!n) return null
    const r = document.createRange(); r.selectNodeContents(n); const q = r.getBoundingClientRect()
    const chain = []
    for (let p = n.parentElement; p && p !== document.body; p = p.parentElement) { const cs = getComputedStyle(p); if (cs.transform !== 'none' || cs.opacity !== '1') { const m = new DOMMatrix(cs.transform); chain.push(`s${m.a.toFixed(4)}${m.f ? ' ty' + m.f.toFixed(3) : ''}${cs.opacity !== '1' ? ' op' + (+cs.opacity).toFixed(2) : ''}`) } }
    return { x: q.left, y: q.top, w: q.width, h: q.height, chain: chain.join(' < ') }
  }, flt)
  if (!n) { console.log(frame, 'no text'); continue }
  const p = PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: info.width, height: info.height } }))
  const r = await page.evaluate((c) => window.__cmpCapture(c), { id, aspect, frame }); const e = PNG.sync.read(Buffer.from(r.png, 'base64'))
  const lum = (im, x, y) => { const i = (y * im.width + x) * 4; return im.data[i] + im.data[i + 1] + im.data[i + 2] }
  const x0 = Math.max(0, Math.floor(n.x) - 2), x1 = Math.min(info.width - 1, Math.ceil(n.x + n.w) + 2), y0 = Math.max(0, Math.floor(n.y) - 6), y1 = Math.min(info.height - 1, Math.ceil(n.y + n.h) + 6)
  const prof = (im) => { const bg = lum(im, x0, y0); let s = 0, m = 0; for (let y = y0; y <= y1; y++) { let a = 0; for (let x = x0; x <= x1; x++) a += Math.abs(lum(im, x, y) - bg); s += a; m += a * y } return m / Math.max(1, s) }
  console.log(String(frame).padStart(3), 'bro', (prof(p) - n.y).toFixed(3), 'exo', (prof(e) - n.y).toFixed(3), 'y', n.y.toFixed(2).padStart(8), 'dy', (prof(e) - prof(p)).toFixed(3).padStart(7), n.chain)
}
await browser.close()
