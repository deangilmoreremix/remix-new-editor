// Usage: PORT=5306 CHROMIUM_PATH=/opt/pw-browsers/chromium node layers-motionblur.mjs <outDir>
// Real MP4 exports (60 frames, h264, 1920x1080) of moving shapes / a Lottie clip / a text layer with and without @remotion/motion-blur,
// decoded with ffmpeg at frame 15 (mid-motion), plus the live Player's frame 15 and the still export's frame 15 for comparison.
// Analysis: layers-motionblur-analyze.py <outDir>.
import { chromium } from 'playwright'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
const [outDir] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const LOTTIE = JSON.parse(fs.readFileSync(new URL('./fixtures/spin-square.json', import.meta.url), 'utf8'))
const noText = { layerPatch: { productImage: { visible: false }, headline: { visible: false }, businessName: { visible: false }, cta: { visible: false }, tagline: { visible: false }, offer: { visible: false }, logo: { visible: false } } }
const KF = [{ frame: 0, dx: -0.3, easing: 'linear' }, { frame: 30, dx: 0.3, easing: 'linear' }]
const sh = (over) => ({ id: 's-rect', kind: 'rect', visible: true, x: 0.5, y: 0.5, width: 0.1, height: 0.1, rotation: 0, opacity: 1, fill: '#ff0000', stroke: 'none', strokeWidth: 0, cornerRadius: 0.2, points: 6, innerRatio: 0.45, startFrame: 0, animation: 'none', animationDelay: 0, keyframes: KF, ...over })
const lo = (over) => ({ id: 'l1', name: 'spin', data: LOTTIE, visible: true, x: 0.5, y: 0.5, width: 0.2, rotation: 0, opacity: 1, speed: 1, loop: true, startFrame: 0, animation: 'none', keyframes: KF, ...over })
const base = { settings: { durationInFrames: 60 } }
const withSettings = (extra) => ({ ...noText, settings: { durationInFrames: 60, ...extra } })
const CASES = [
  { id: 'shape-off', ...withSettings({ shapes: [sh({})] }) },
  { id: 'shape-blur', ...withSettings({ shapes: [sh({ motionBlur: { intensity: 0.8, mode: 'blur' } })] }) },
  { id: 'shape-trail', ...withSettings({ shapes: [sh({ motionBlur: { intensity: 0.8, mode: 'trail' } })] }) },
  { id: 'lottie-off', ...withSettings({ lotties: [lo({})] }) },
  { id: 'lottie-blur', ...withSettings({ lotties: [lo({ motionBlur: { intensity: 0.8, mode: 'blur' } })] }) },
  { id: 'text-off', layerPatch: { ...noText.layerPatch, headline: { visible: true, animation: 'none', animationDelay: 0, opacity: 1, color: '#ff0000', keyframes: KF } }, ...base },
  { id: 'text-blur', layerPatch: { ...noText.layerPatch, headline: { visible: true, animation: 'none', animationDelay: 0, opacity: 1, color: '#ff0000', keyframes: KF, effects: { brightness: 1, contrast: 1, saturation: 1, blur: 0, motionBlur: { intensity: 0.8, mode: 'blur' } } } }, ...base },
]
const only = process.argv[3] ? process.argv[3].split(',') : null
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${process.env.PORT ?? 5306}/fx.html`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const report = []
for (const c of CASES.filter((x) => !only || only.includes(x.id))) {
  const t0 = Date.now()
  const r = await page.evaluate((cc) => window.__fxExportVideo(cc), c)
  if (!r.ok) { console.log(c.id, 'EXPORT FAILED', r.reason, r.error); report.push({ id: c.id, error: r.error }); continue }
  fs.writeFileSync(`${outDir}/mb-${c.id}.mp4`, Buffer.from(r.b64, 'base64'))
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', `${outDir}/mb-${c.id}.mp4`, '-vf', 'select=eq(n\\,15)', '-vsync', '0', '-frames:v', '1', `${outDir}/mb-${c.id}-mp4f15.png`])
  await page.evaluate((cc) => window.__fxMount({ ...cc, frame: 15 }), c)
  await page.locator('#stage').screenshot({ path: `${outDir}/mb-${c.id}-preview.png` })
  const s = await page.evaluate((cc) => window.__fxCapture({ ...cc, frame: 15 }), c)
  if (s.ok) fs.writeFileSync(`${outDir}/mb-${c.id}-still.png`, Buffer.from(s.png, 'base64'))
  report.push({ id: c.id, ext: r.ext, exportMs: r.ms, frames: r.frames, fps: r.fps })
  console.log(c.id, JSON.stringify({ ext: r.ext, ms: r.ms, frames: r.frames }), `${Date.now() - t0}ms total`)
}
fs.writeFileSync(`${outDir}/mb-report.json`, JSON.stringify(report, null, 1))
await browser.close()
