// Usage: PORT=5302 CHROMIUM_PATH=/opt/pw-browsers/chromium node transition.mjs <outDir>
// Scene transitions (@remotion/transitions presentations) between the opening scene and the video, preview vs export still.
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import fs from 'node:fs'
import path from 'node:path'

const [outDir] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const PORT = process.env.PORT ?? 5302
const D = 24
const MAIN = 90
const IDS = ['fade', 'slide', 'wipe', 'flip', 'clock-wipe', 'iris']
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 1960, height: 1120 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${PORT}/motion.html`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const scenes = await page.evaluate(() => window.__scenes())
console.log('scene designs', scenes.length)
const intro = scenes.find((s) => s.category === 'full-scene')?.id ?? scenes[0].id
const outro = scenes.filter((s) => s.id !== intro)[0]?.id
console.log('intro', intro, 'outro', outro)
const base = { text: 'Same-day repairs you can trust', layer: { animation: 'none' }, durationInFrames: MAIN, intro, outro }
const dims0 = await page.evaluate((c) => window.__mount(c), { ...base, frame: 0 })
const fps = 30
// opening scene length = total frames - video - closing scene length; closing scene found by mounting without it.
const dimsNoOutro = await page.evaluate((c) => window.__mount(c), { ...base, outro: null, frame: 0 })
const introLen = dimsNoOutro.frames - MAIN
const outroLen = dims0.frames - dimsNoOutro.frames
console.log({ frames: dims0.frames, introLen, outroLen })
const decode = (b) => PNG.sync.read(b)
async function shot(c) {
  const dims = await page.evaluate((cc) => window.__mount(cc), c)
  return decode(await page.screenshot({ clip: { x: 0, y: 0, width: dims.width, height: dims.height } }))
}
async function exp(c) {
  const r = await page.evaluate((cc) => window.__capture(cc), c)
  if (!r.ok) throw new Error('export still failed ' + r.error)
  return { png: decode(Buffer.from(r.png, 'base64')), raw: Buffer.from(r.png, 'base64') }
}
// number of pixels whose summed channel difference exceeds thr
function diffN(a, b, thr = 30) {
  let n = 0
  const w = Math.min(a.width, b.width), h = Math.min(a.height, b.height)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * a.width + x) * 4, j = (y * b.width + x) * 4
    if (Math.abs(a.data[i] - b.data[j]) + Math.abs(a.data[i + 1] - b.data[j + 1]) + Math.abs(a.data[i + 2] - b.data[j + 2]) > thr) n++
  }
  return n
}
const total = dims0.width * dims0.height
const frames = {
  'before-start': introLen - 4,
  'mid': introLen + Math.round(D / 2),
  'after-settled': introLen + D + 20,
  'outro-mid': introLen + MAIN - Math.round(D / 2),
  'outro-settled': introLen + MAIN - D - 10,
}
const report = []
// Reference frames with a hard cut.
const ref = {}
for (const [k, f] of Object.entries(frames)) ref[k] = { p: await shot({ ...base, frame: f }), e: (await exp({ ...base, frame: f })).png }
const refIntroOnly = await shot({ ...base, frame: introLen - 1 })
const refMainOnly = await shot({ ...base, frame: introLen + D + 20 })
for (const id of IDS) {
  const row = { id, frames: {} }
  for (const timing of ['linear', 'spring']) {
    if (timing === 'spring' && id !== 'fade') continue
    const st = { id, durationFrames: D, timing }
    for (const [k, f] of Object.entries(frames)) {
      const c = { ...base, frame: f, sceneTransition: st }
      const p = await shot(c)
      const e = await exp(c)
      const key = timing === 'linear' ? k : `${k}-${timing}`
      if (k === 'mid' || k === 'outro-mid') {
        fs.writeFileSync(path.join(outDir, `t-${id}-${key}-preview.png`), PNG.sync.write(p))
        fs.writeFileSync(path.join(outDir, `t-${id}-${key}-export.png`), e.raw)
      }
      row.frames[key] = {
        previewVsExportDiffPx: diffN(p, e.png),
        previewVsHardCutPx: diffN(p, ref[k].p),
        exportVsHardCutPx: diffN(e.png, ref[k].e),
        ...(k === 'mid' ? { previewVsIntroOnlyPx: diffN(p, refIntroOnly), previewVsMainOnlyPx: diffN(p, refMainOnly) } : {}),
      }
    }
  }
  report.push(row)
  console.log(id.padEnd(11), JSON.stringify(Object.fromEntries(Object.entries(row.frames).map(([k, v]) => [k, `pe=${v.previewVsExportDiffPx} hc=${v.previewVsHardCutPx}`]))))
  fs.writeFileSync(path.join(outDir, 'transition-report.json'), JSON.stringify({ intro, outro, introLen, outroLen, D, MAIN, totalPixels: total, report }, null, 2))
}
await browser.close()
