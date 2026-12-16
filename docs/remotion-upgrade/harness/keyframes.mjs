// Usage: PORT=5302 CHROMIUM_PATH=/opt/pw-browsers/chromium node keyframes.mjs <outDir>
// The keyframe presets (a wrapper OUTSIDE the layer's own animation) on a headline: text pixel box at start / middle / end, preview vs export.
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import fs from 'node:fs'
import path from 'node:path'
const [outDir] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 1960, height: 1120 } })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${process.env.PORT ?? 5302}/motion.html`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const kf = (frame, p) => ({ frame, easing: 'ease-in-out', ...p })
const PRESETS = {
  'zoom-in': [kf(0, { scale: 1 }), kf(90, { scale: 1.2 })],
  drift: [kf(0, { dx: -0.06 }), kf(90, { dx: 0.06 })],
  float: [kf(0, { dy: 0.04 }), kf(90, { dy: -0.04 })],
  'fade-in-out': [kf(0, { opacity: 0 }), kf(15, { opacity: 1 }), kf(75, { opacity: 1 }), kf(90, { opacity: 0 })],
  wobble: [kf(0, { rotation: -4 }), kf(45, { rotation: 4 }), kf(90, { rotation: -4 })],
}
const diffBox = (a, b, thr = 90) => { let l = 1e9, r = -1, t = 1e9, bt = -1; for (let y = 0; y < a.height; y++) for (let x = 0; x < a.width; x++) { const i = (y * a.width + x) * 4; if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) > thr) { if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > bt) bt = y } } return r < 0 ? null : [l, r + 1, t, bt + 1] }
const shot = async (c) => { const d = await page.evaluate((cc) => window.__mount(cc), c); return PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: d.width, height: d.height } })) }
const exp = async (c) => { const r = await page.evaluate((cc) => window.__capture(cc), c); return PNG.sync.read(Buffer.from(r.png, 'base64')) }
const out = []
for (const [id, keyframes] of Object.entries(PRESETS)) {
  const row = { id, frames: {} }
  for (const frame of [0, 45, 90]) {
    const c = { layer: { animation: 'none', keyframes, endFrame: 150 }, frame }
    const p = diffBox(await shot(c), await shot({ ...c, hide: true })); const e = diffBox(await exp(c), await exp({ ...c, hide: true }))
    row.frames[frame] = { preview: p, export: e }
  }
  out.push(row)
  console.log(id.padEnd(12), JSON.stringify(row.frames))
}
fs.writeFileSync(path.join(outDir, 'keyframes-report.json'), JSON.stringify(out, null, 2))
await browser.close()
