// slice final31: --pct 0.2,0.5,0.8 (fractions of the duration) and --phase 1 (frames 4, 12, 50 %, 92 %)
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
if (process.env.MODE) await page.addInitScript((mode) => {
  // slice final23: snap the baseline of every fillText in LOCAL space (the space of the scaled ancestor) with a candidate rule
  const log = (window.__fl = [])
  for (const K of [CanvasRenderingContext2D, self.OffscreenCanvasRenderingContext2D].filter(Boolean)) { const o = K.prototype.fillText
    K.prototype.fillText = function (t, x, y, w) {
      const m = this.getTransform(); let ny = y
      const A = this.measureText(t).fontBoundingBoxAscent
      if (mode === 'round') ny = Math.round(y)
      else if (mode === 'top') ny = Math.round(y - A) + A
      else if (mode === 'topint') ny = Math.round(y - A) + Math.round(A)
      else if (mode === 'ceilA') ny = Math.round(y - A) + Math.ceil(A)
      else if (mode === 'floorA') ny = Math.round(y - A) + Math.floor(A)
      if (log.length < 3) log.push([t.slice(0, 12), +y.toFixed(3), +A.toFixed(3), +ny.toFixed(3), m.d])
      return o.call(this, t, x, ny, w) } }
}, process.env.MODE)
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
if (process.env.PRE_EVAL) await page.evaluate(process.env.PRE_EVAL) // slice final35: e.g. PRE_EVAL='window.__stageText(false)' to compare a switch in one build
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
  const pct = opt('pct', '') ? opt('pct', '').split(',').map(Number) : null // slice final31: frames at these fractions of the design's duration
  const phase = opt('phase', '0') === '1' // slice final31: first visible (frame 4), mid-entrance (frame 12), settled (50%), late (92%) of the design's own duration
  const explicit = opt('frames', '') ? opt('frames', '').split(',').map(Number) : phase ? [4, 12, Math.round((info.frames - 1) * 0.5), Math.round((info.frames - 1) * 0.92)] : pct ? pct.map((q) => Math.round((info.frames - 1) * q)) : null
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
await browser.close()
