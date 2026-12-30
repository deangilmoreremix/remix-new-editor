// Usage: PORT=5312 CHROMIUM_PATH=/opt/pw-browsers/chromium node tplfix-compare.mjs <outDir> <id,id,...|all> [--aspect 16:9] [--n 8] [--frames 50,52,54] [--shard i/n] [--span full|120] [--raster 1] [--keep 0|1]
// For each design: N frames spread over its duration, real preview screenshot (native size) vs real export still (captureCompositionFrame);
// writes both PNGs for each frame and prints the number of pixels that differ, so a preview/export mismatch is reproduced, not assumed.
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import fs from 'node:fs'
import path from 'node:path'
const argv = process.argv.slice(2)
const outDir = argv[0]; fs.mkdirSync(outDir, { recursive: true })
const opt = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : d }
const aspect = opt('aspect', '16:9'), N = Number(opt('n', 8)), shard = opt('shard', '0/1').split('/').map(Number)
const PORT = process.env.PORT ?? 5312
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 2000, height: 1200 } })
if (process.env.SNAP) await page.addInitScript((mode) => {
  for (const K of [CanvasRenderingContext2D, self.OffscreenCanvasRenderingContext2D].filter(Boolean)) { window.__fillPatched = (window.__fillPatched||0)+1; const o = K.prototype.fillText
  K.prototype.fillText = function (t, x, y, w) {
    const m = this.getTransform(); const ty = m.f, tx = m.e; if (mode === 'log') { (window.__ft = window.__ft || []).push([t.slice(0,14), +x.toFixed(2), +y.toFixed(3), [m.a,m.b,m.c,m.d,m.e,m.f].map(v=>+v.toFixed(3)).join(','), this.canvas && this.canvas.width]); }
    // snap device-space baseline to whole pixel (mode 'y') or both (mode 'xy')
    if (mode === 'local' || mode === 'localceil' || mode === 'localfloor') { const yy = mode === 'local' ? Math.round(y) : mode === 'localceil' ? Math.ceil(y) : Math.floor(y); return o.call(this, t, x, yy, w) }
    const v = y * m.d + ty; const ny = mode === 'ceil' ? Math.ceil(v) : mode === 'floor' ? Math.floor(v) : mode === 'plus1' ? Math.round(v) + 1 : Math.round(v), nx = x * m.a + tx
    const dy = (ny - ty) / m.d - y, dx = (nx - tx) / m.a - x
    return o.call(this, t, mode === 'xy' ? x + dx : x, y + dy, w)
  } }
}, process.env.SNAP)
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
if (opt('raster', '0') === '1') await page.evaluate(() => window.__useRasterFixtures(true)) // slice designs4: raster (PNG) pictures instead of the SVG fixtures
let ids = argv[1].split(',')
if (argv[1] === 'all') ids = (await page.evaluate(() => window.__auditCatalog())).designs.map((d) => d.id)
ids = ids.filter((_, i) => i % shard[1] === shard[0])
const report = []
for (const id of ids) {
  const info = await page.evaluate((c) => window.__cmpInfo(c), { id, aspect })
  if (!(await page.evaluate(([i, a]) => window.__auditSupported(i, a), [id, aspect])).supported) { report.push({ id, aspect, blocked: true }); continue }
  // slice final19: the viewport must hold the whole composition (a 9:16 frame is 1920 tall; at 1200 only the top 62% was compared before)
  await page.setViewportSize({ width: Math.max(2000, info.width + 40), height: Math.max(1200, info.height + 40) })
  const rows = []
  const span = opt('span', '120') === 'full' ? info.frames - 1 : Math.min(info.frames - 1, 120) // full: entrance, settled and exit all sampled
  const explicit = opt('frames', '') ? opt('frames', '').split(',').map(Number) : null
  for (let i = 0; i < (explicit ? explicit.length : N); i++) {
    const frame = explicit ? explicit[i] : Math.round((span * (i + 0.5)) / N)
    await page.evaluate((c) => window.__cmpMount(c), { id, aspect, frame })
    const p = PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: info.width, height: info.height } }))
    const r = await page.evaluate((c) => window.__cmpCapture(c), { id, aspect, frame })
    if (!r.ok) { rows.push({ frame, error: r.error }); continue }
    const eb = Buffer.from(r.png, 'base64'); const e = PNG.sync.read(eb)
    let diff = 0, bright = 0, ebright = 0
    for (let k = 0; k < p.data.length; k += 4) {
      if (Math.abs(p.data[k] - e.data[k]) + Math.abs(p.data[k + 1] - e.data[k + 1]) + Math.abs(p.data[k + 2] - e.data[k + 2]) > 40) diff++
      if (p.data[k] + p.data[k + 1] + p.data[k + 2] > 150) bright++
      if (e.data[k] + e.data[k + 1] + e.data[k + 2] > 150) ebright++
    }
    const base = `${id}-${aspect.replace(':', 'x')}-f${frame}`
    if (opt('keep', '1') === '1' || diff / (p.width * p.height) > 0.01) { fs.writeFileSync(path.join(outDir, base + '-preview.png'), PNG.sync.write(p)); fs.writeFileSync(path.join(outDir, base + '-export.png'), eb) }
    rows.push({ frame, diffPx: diff, diffPct: +(100 * diff / (p.width * p.height)).toFixed(2), previewBright: bright, exportBright: ebright })
  }
  report.push({ id, aspect, frames: info.frames, rows })
  console.log(id.padEnd(26), rows.map((r) => r.error ? 'ERR' : `${r.frame}:${r.diffPct}%`).join(' '))
}
fs.writeFileSync(path.join(outDir, `compare-report-${shard[0]}.json`), JSON.stringify(report, null, 1))
console.log(JSON.stringify(await page.evaluate(() => window.__ft)))
await browser.close()
