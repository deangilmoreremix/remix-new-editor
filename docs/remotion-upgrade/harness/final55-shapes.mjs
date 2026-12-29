// Usage: PORT=5501 CHROMIUM_PATH=/opt/pw-browsers/chromium node final55-shapes.mjs <outDir> [aspect,...]
// final55: main-picture masks, mask keyframes + motion path, charts beyond 0..100, 16 categories, multi-series. Same layout as final51-shapes. Phase 11: for 16:9, 9:16, 1:1 renders (a) a grid of every shape kind and (b) path drawing + motion along a path through the REAL composition:
// live Player frame (screenshot), the still export (captureCompositionFrame) and a decoded frame of the real exported MP4 (exportPersonalizedVideo).
import { chromium } from 'playwright'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
const [outDir, aspArg] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const ASPECTS = (aspArg ?? '16:9,9:16,1:1').split(',')
const hide = Object.fromEntries(['productImage', 'headline', 'businessName', 'cta', 'tagline', 'offer', 'logo'].map((k) => [k, { visible: false }]))
const B = (kind, over) => ({ id: `shape-${kind}-1`, kind, visible: true, x: 0.5, y: 0.5, width: 0.2, height: 0.2, rotation: 0, opacity: 1, fill: '#f59e0b', stroke: 'none', strokeWidth: 0, cornerRadius: 0.25, points: 6, innerRatio: 0.45, startFrame: 0, animation: 'none', animationDelay: 0, ...over })
const MAIN = '__main__'
const kfs = (a, b) => [{ frame: 0, easing: 'linear', ...a }, { frame: 40, easing: 'linear', ...b }]
const maskMainCase = (aspect) => {
  const tall = aspect === '9:16'
  const sz = tall ? 0.8 : 0.5
  const shapes = [
    B('star', { id: 'shape-star-1', x: 0.5, y: 0.5, width: sz, height: sz, maskTarget: MAIN, drawIn: 20, points: 5, innerRatio: 0.5, rotation: 10 }),
  ]
  return { id: `mainmask-${aspect.replace(':', 'x')}`, aspect, frame: 30, layerPatch: hide, settings: { durationInFrames: 45, shapes } }
}
const maskKfCase = (aspect) => {
  const tall = aspect === '9:16'
  const sz = tall ? 0.7 : 0.4
  const shapes = [
    B('heart', { id: 'shape-heart-1', x: 0.38, y: 0.5, width: sz, height: sz * 0.95, maskTarget: MAIN, keyframes: kfs({ dx: 0, dy: 0, scale: 1, rotation: 0 }, { dx: 0.22, dy: 0.06, scale: 0.6, rotation: 40 }), motionPath: { preset: 'arc', dx: 0.0, dy: -0.12, delay: 0, duration: 40 } }),
  ]
  return { id: `maskkf-${aspect.replace(':', 'x')}`, aspect, frame: 30, layerPatch: hide, settings: { durationInFrames: 45, shapes } }
}
const chartsBig = (aspect) => {
  const tall = aspect === '9:16', sq = aspect === '1:1'
  const cw = tall ? 0.88 : sq ? 0.85 : 0.44
  const lab = { showValues: true, showAxis: true, textColor: '#ffffff', fontSize: tall ? 0.03 : 0.02, drawIn: 20 }
  const wk = Array.from({ length: 16 }, (_, i) => `Week ${i + 1} sales`)
  const wv = Array.from({ length: 16 }, (_, i) => 300 + ((i * 937) % 1100))
  const yy = tall ? [0.12, 0.38, 0.7] : sq ? [0.14, 0.5, 0.84] : [0.27, 0.27, 0.75]
  const xx = tall || sq ? [0.5, 0.5, 0.5] : [0.25, 0.75, 0.5]
  const shapes = [
    B('bar-chart', { id: 'shape-bar-chart-1', x: xx[0], y: yy[0], width: cw, height: tall ? 0.22 : sq ? 0.22 : 0.2, fill: '#22c55e', values: [250, 1250, 800, 1100], labels: ['Jan', 'Feb', 'Mar', 'Apr'], suffix: '$', ...lab }),
    B('bar-chart', { id: 'shape-bar-chart-2', x: xx[1], y: yy[1], width: cw, height: tall ? 0.22 : sq ? 0.22 : 0.2, fill: '#3b82f6', values: wv, labels: wk, ...lab, showValues: false }),
    B('line-chart', { id: 'shape-line-chart-1', x: tall || sq ? 0.5 : 0.5, y: yy[2], width: tall ? 0.88 : sq ? 0.85 : 0.5, height: tall ? 0.24 : sq ? 0.22 : 0.16, fill: '#f59e0b', stroke: '#f59e0b', strokeWidth: 5, values: [30, 60, 45, 90, 70], seriesName: 'Store', series: [{ name: 'Online', values: [10, 40, 80, 60, 95] }, { name: 'Phone', values: [5, 15, 25, 20, 35], color: '#ec4899' }], labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], ...lab, showValues: false }),
  ]
  return { id: `chartsbig-${aspect.replace(':', 'x')}`, aspect, frame: 40, layerPatch: hide, settings: { durationInFrames: 60, shapes } }
}
const chartsGroup = (aspect) => {
  const tall = aspect === '9:16', sq = aspect === '1:1'
  const lab = { showValues: true, showAxis: true, textColor: '#ffffff', fontSize: tall ? 0.03 : 0.022, drawIn: 20 }
  const shapes = [
    B('bar-chart', { id: 'shape-bar-chart-1', x: 0.5, y: 0.5, width: tall ? 0.9 : sq ? 0.85 : 0.6, height: tall ? 0.4 : sq ? 0.5 : 0.7, fill: '#22c55e', values: [40, 80, 60, 95], seriesName: 'Store', series: [{ name: 'Online', values: [20, 100, 90, 30] }, { name: 'Phone', values: [10, 30, 70, 50] }], labels: ['Q1', 'Q2', 'Q3', 'Q4'], suffix: '%', ...lab }),
  ]
  return { id: `chartsgroup-${aspect.replace(':', 'x')}`, aspect, frame: 40, layerPatch: hide, settings: { durationInFrames: 60, shapes } }
}
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 1100 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://127.0.0.1:${process.env.PORT ?? 5501}/fx.html`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const report = []
for (const asp of ASPECTS) for (const c of [maskMainCase(asp), maskKfCase(asp), chartsBig(asp), chartsGroup(asp)]) {
  const t0 = Date.now()
  await page.evaluate((cc) => window.__fxMount(cc), c)
  await page.locator('#stage').screenshot({ path: `${outDir}/${c.id}-preview.png` })
  const st = await page.evaluate((cc) => window.__fxCapture(cc), c)
  if (st.ok) fs.writeFileSync(`${outDir}/${c.id}-still.png`, Buffer.from(st.png, 'base64'))
  const r = await page.evaluate((cc) => window.__fxExportVideo(cc), c)
  if (!r.ok) { console.log(c.id, 'EXPORT FAILED', r.reason, r.error); report.push({ id: c.id, error: r.error }); continue }
  const mp4 = `${outDir}/${c.id}.mp4`
  fs.writeFileSync(mp4, Buffer.from(r.b64, 'base64'))
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', mp4, '-vf', `select=eq(n\\,${c.frame})`, '-vsync', '0', '-frames:v', '1', `${outDir}/${c.id}-mp4f${c.frame}.png`])
  report.push({ id: c.id, aspect: c.aspect, ext: r.ext, w: r.w, h: r.h, frames: r.frames, exportMs: r.ms, kinds: c.settings.shapes.map((s) => s.kind) })
  console.log(c.id, r.ext, `${r.w}x${r.h}`, r.frames, 'frames', `${Date.now() - t0}ms`)
}
fs.writeFileSync(`${outDir}/report.json`, JSON.stringify(report, null, 1))
await browser.close()
