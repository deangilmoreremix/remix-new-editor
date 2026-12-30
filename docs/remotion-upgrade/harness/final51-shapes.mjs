// Usage: PORT=5501 CHROMIUM_PATH=/opt/pw-browsers/chromium node final51-shapes.mjs <outDir> [aspect,...]
// final51: badges, labelled charts and shape masks (video layer clipped by a revealing star / a rotated heart). Same layout as final45-shapes. Phase 11: for 16:9, 9:16, 1:1 renders (a) a grid of every shape kind and (b) path drawing + motion along a path through the REAL composition:
// live Player frame (screenshot), the still export (captureCompositionFrame) and a decoded frame of the real exported MP4 (exportPersonalizedVideo).
import { chromium } from 'playwright'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
const [outDir, aspArg] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const ASPECTS = (aspArg ?? '16:9,9:16,1:1').split(',')
const hide = Object.fromEntries(['productImage', 'headline', 'businessName', 'cta', 'tagline', 'offer', 'logo'].map((k) => [k, { visible: false }]))
const B = (kind, over) => ({ id: `shape-${kind}-1`, kind, visible: true, x: 0.5, y: 0.5, width: 0.2, height: 0.2, rotation: 0, opacity: 1, fill: '#f59e0b', stroke: 'none', strokeWidth: 0, cornerRadius: 0.25, points: 6, innerRatio: 0.45, startFrame: 0, animation: 'none', animationDelay: 0, ...over })
const badgeCase = (aspect) => {
  const tall = aspect === '9:16', sq = aspect === '1:1'
  const w = tall ? 0.8 : sq ? 0.7 : 0.4
  const rows = tall ? [0.12, 0.26, 0.42, 0.58, 0.74] : sq ? [0.14, 0.32, 0.5, 0.72] : [0.15, 0.4, 0.62, 0.85]
  const shapes = [
    B('badge', { id: 'shape-badge-1', x: 0.5, y: rows[0], width: w, height: 0.07, fill: '#f59e0b', badgeText: 'NEW', badgeStyle: 'pill', textColor: '#111111' }),
    B('badge', { id: 'shape-badge-2', x: 0.5, y: rows[1], width: w, height: 0.07, fill: '#ef4444', badgeText: 'FREE SHIPPING TODAY', badgeStyle: 'ribbon', textColor: '#ffffff' }),
    B('badge', { id: 'shape-badge-3', x: 0.5, y: rows[2], width: tall ? 0.5 : 0.22, height: tall ? 0.5 : 0.22, fill: '#22c55e', stroke: '#064e3b', strokeWidth: 4, badgeText: 'BEST SELLER 2025', badgeStyle: 'seal', textColor: '#ffffff' }),
    B('badge', { id: 'shape-badge-4', x: 0.5, y: rows[3], width: w * 0.6, height: 0.06, fill: '#3b82f6', badgeText: 'LIMITED TIME OFFER ONLY THIS WEEK AT PARTICIPATING STORES', badgeStyle: 'pill', textColor: '#ffffff' }),
  ]
  return { id: `badges-${aspect.replace(':', 'x')}`, aspect, frame: 20, layerPatch: hide, settings: { durationInFrames: 30, shapes } }
}
const chartCase = (aspect) => {
  const tall = aspect === '9:16', sq = aspect === '1:1'
  const cw = tall ? 0.86 : sq ? 0.8 : 0.3
  const pos = tall ? [[0.5, 0.2], [0.5, 0.5], [0.5, 0.8]] : sq ? [[0.5, 0.2], [0.5, 0.52], [0.5, 0.84]] : [[0.18, 0.5], [0.5, 0.5], [0.82, 0.5]]
  const ch = tall ? 0.3 : sq ? 0.22 : 0.3
  const lab = { showValues: true, showAxis: true, suffix: '%', textColor: '#ffffff', fontSize: tall ? 0.03 : 0.022, drawIn: 20 }
  const shapes = [
    B('bar-chart', { id: 'shape-bar-chart-1', x: pos[0][0], y: pos[0][1], width: cw, height: ch, fill: '#22c55e', values: [40, 80, 60, 95], labels: ['Mon', 'Tue', 'Wednesday sessions', 'Thu'], ...lab }),
    B('line-chart', { id: 'shape-line-chart-1', x: pos[1][0], y: pos[1][1], width: cw, height: ch, fill: '#f59e0b', stroke: '#f59e0b', strokeWidth: 5, values: [20, 55, 40, 85, 70], labels: ['Q1', 'Q2', 'Q3', 'Q4', 'Q5'], ...lab }),
    B('donut-chart', { id: 'shape-donut-chart-1', x: pos[2][0], y: pos[2][1], width: tall ? 0.6 : sq ? 0.5 : 0.28, height: tall ? 0.6 : sq ? 0.5 : 0.3, fill: '#3b82f6', values: [50, 30, 20], labels: ['Web', 'Store', 'Phone'], ...lab, showAxis: false }),
  ]
  return { id: `charts-${aspect.replace(':', 'x')}`, aspect, frame: 40, layerPatch: hide, settings: { durationInFrames: 60, shapes } }
}
const VL = (id, over) => ({ id, name: id, src: '/fixtures/vl-count.mp4', visible: true, x: 0.5, y: 0.5, width: 0.4, aspect: 1.6, rotation: 0, opacity: 1, radius: 0, trimStart: 0, rate: 1, muted: true, volume: 0, startFrame: 0, ...over })
const maskCase = (aspect) => {
  const tall = aspect === '9:16'
  const vw = tall ? 0.8 : 0.4
  const pos = tall ? [[0.5, 0.27], [0.5, 0.73]] : [[0.27, 0.5], [0.73, 0.5]]
  const shapes = [
    B('star', { id: 'shape-star-1', x: pos[0][0], y: pos[0][1], width: vw, height: vw, maskTarget: 'vlayer-1', drawIn: 30, points: 5, innerRatio: 0.5 }),
    B('heart', { id: 'shape-heart-1', x: pos[1][0], y: pos[1][1], width: vw * 0.85, height: vw * 0.8, rotation: 20, maskTarget: 'vlayer-2' }),
  ]
  const videoLayers = [VL('vlayer-1', { x: pos[0][0], y: pos[0][1], width: vw, aspect: 1 }), VL('vlayer-2', { x: pos[1][0], y: pos[1][1], width: vw, aspect: 1, trimStart: 0.4 })]
  return { id: `mask-${aspect.replace(':', 'x')}`, aspect, frame: 12, layerPatch: hide, settings: { durationInFrames: 45, shapes, videoLayers } }
}
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 1100 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://127.0.0.1:${process.env.PORT ?? 5501}/fx.html`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const report = []
for (const asp of ASPECTS) for (const c of [badgeCase(asp), chartCase(asp), maskCase(asp)]) {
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
