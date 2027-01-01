// Usage: PORT=5501 CHROMIUM_PATH=/opt/pw-browsers/chromium node final45-shapes.mjs <outDir> [aspect,...]
// Phase 11: for 16:9, 9:16, 1:1 renders (a) a grid of every shape kind and (b) path drawing + motion along a path through the REAL composition:
// live Player frame (screenshot), the still export (captureCompositionFrame) and a decoded frame of the real exported MP4 (exportPersonalizedVideo).
import { chromium } from 'playwright'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
const [outDir, aspArg] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const ASPECTS = (aspArg ?? '16:9,9:16,1:1').split(',')
const hide = Object.fromEntries(['productImage', 'headline', 'businessName', 'cta', 'tagline', 'offer', 'logo'].map((k) => [k, { visible: false }]))
const KINDS = ['rect', 'rounded-rect', 'circle', 'ellipse', 'triangle', 'polygon', 'star', 'arrow', 'line', 'divider', 'progress-bar', 'counter', 'heart', 'pie', 'callout', 'path', 'bar-chart']
const COLORS = ['#f59e0b', '#22c55e', '#ef4444', '#a855f7', '#06b6d4', '#ec4899']
const base = (kind, i, cols, rows) => {
  const col = i % cols, row = Math.floor(i / cols)
  const x = (col + 0.5) / cols, y = (row + 0.5) / rows
  const linear = kind === 'line' || kind === 'divider'
  return { id: `shape-${kind}-1`, kind, visible: true, x, y, width: 0.8 / cols, height: linear ? 0 : 0.8 / cols * 0.8, rotation: 0, opacity: 1, fill: linear || kind === 'path' ? 'none' : COLORS[i % COLORS.length], stroke: linear || kind === 'path' ? '#ffffff' : '#111111', strokeWidth: linear || kind === 'path' ? 8 : 4, cornerRadius: 0.25, points: kind === 'star' ? 5 : 6, innerRatio: 0.45, startFrame: 0, animation: 'none', animationDelay: 0, drawIn: 10,
    ...(kind === 'progress-bar' ? { height: 0.03, trackColor: 'rgba(255,255,255,0.3)', value: 70 } : {}), ...(kind === 'counter' ? { from: 0, to: 250, decimals: 0, prefix: '$', suffix: '+', fontSize: 0.8 / cols * 0.45, fontWeight: 800, fill: '#ffffff', stroke: 'none', strokeWidth: 0 } : {}),
    ...(kind === 'pie' ? { value: 65, stroke: 'none', strokeWidth: 0 } : {}), ...(kind === 'bar-chart' ? { values: [40, 70, 55, 95] } : {}), ...(kind === 'path' ? { pathPreset: 'wave' } : {}) }
}
const gridCase = (aspect) => {
  const cols = aspect === '9:16' ? 3 : aspect === '1:1' ? 4 : 6
  const rows = Math.ceil(KINDS.length / cols)
  return { id: `grid-${aspect.replace(':', 'x')}`, aspect, frame: 20, layerPatch: hide, settings: { durationInFrames: 30, shapes: KINDS.map((k, i) => base(k, i, cols, rows)) } }
}
const motionCase = (aspect) => {
  const mk = (over) => ({ ...base('circle', 0, 3, 3), width: 0.07, height: 0.07, fill: '#f59e0b', stroke: '#111111', ...over })
  const shapes = [
    { ...base('path', 0, 1, 1), id: 'shape-path-1', x: 0.5, y: 0.2, width: 0.8, height: 0.12, stroke: '#22d3ee', strokeWidth: 10, drawIn: 40, pathPreset: 'wave' },
    { ...base('path', 0, 1, 1), id: 'shape-path-2', x: 0.25, y: 0.38, width: 0.3, height: 0.1, stroke: '#a3e635', strokeWidth: 10, drawIn: 40, pathPreset: 'check' },
    mk({ id: 'shape-circle-1', x: 0.1, y: 0.75, motionPath: { preset: 's-curve', dx: 0.8, dy: 0.15, delay: 0, duration: 40, showPath: true } }),
    mk({ id: 'shape-circle-2', kind: 'arrow', x: 0.1, y: 0.62, width: 0.09, height: 0.05, fill: '#ef4444', motionPath: { preset: 'arc', dx: 0.8, dy: 0.2, delay: 0, duration: 40, orient: true, showPath: true } }),
  ].map((s, i) => (i === 3 ? { ...s, kind: 'arrow' } : s))
  return { id: `motion-${aspect.replace(':', 'x')}`, aspect, frame: 20, layerPatch: hide, settings: { durationInFrames: 60, shapes } }
}
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 1100 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${process.env.PORT ?? 5501}/fx.html`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const report = []
for (const asp of ASPECTS) for (const c of [gridCase(asp), motionCase(asp)]) {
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
