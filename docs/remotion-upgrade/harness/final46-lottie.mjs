// Usage: PORT=5502 CHROMIUM_PATH=/opt/pw-browsers/chromium node final46-lottie.mjs <outDir>
// Lottie layer (three first-party samples, one recoloured) preview (Player) vs the decoded frames of the REAL exported MP4
// (exportPersonalizedVideo) at 16:9, 9:16 and 1:1, three moments each. Writes mp4/preview PNGs and final46-lottie-report.json.
// Decoding and diffing is done by final46-lottie-diff.py afterwards.
import { chromium } from 'playwright'
import fs from 'node:fs'
const [outDir] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const noText = { productImage: { visible: false }, headline: { visible: false }, businessName: { visible: false }, cta: { visible: false }, tagline: { visible: false }, offer: { visible: false }, logo: { visible: false } }
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1000, height: 1200 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('pageerror', e.message.slice(0, 200)))
await page.goto(`http://localhost:${process.env.PORT ?? 5502}/fx.html`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const POS = { '16:9': [[0.25, 0.5], [0.5, 0.5], [0.75, 0.5]], '1:1': [[0.25, 0.5], [0.5, 0.5], [0.75, 0.5]], '9:16': [[0.5, 0.2], [0.5, 0.5], [0.5, 0.8]] }
const WIDTH = { '16:9': 0.22, '1:1': 0.22, '9:16': 0.5 }
const report = []
for (const aspect of ['16:9', '9:16', '1:1']) {
  const samples = await page.evaluate(() => window.__lottieSamples())
  const lotties = samples.map((s, i) => ({ id: `s${i}`, name: s.name, data: s.data, visible: true, x: POS[aspect][i][0], y: POS[aspect][i][1], width: WIDTH[aspect], rotation: i === 2 ? 12 : 0, opacity: i === 1 ? 0.8 : 1, speed: 1, loop: true, startFrame: 0, animation: 'none', ...(i === 1 ? { colors: { '#2563eb': '#16a34a' } } : {}) }))
  const base = { aspect, layerPatch: noText, settings: { fps: 30 } }
  const withL = { ...base, settings: { ...base.settings, lotties } }
  const r = await page.evaluate((s) => window.__fxExportVideo(s), withL)
  if (!r.ok) { console.log(aspect, 'EXPORT FAILED', r.reason, r.error); report.push({ aspect, error: r.error }); continue }
  const tag = aspect.replace(':', 'x')
  fs.writeFileSync(`${outDir}/lottie-${tag}.${r.ext}`, Buffer.from(r.b64, 'base64'))
  console.log(aspect, r.ext, r.ms + 'ms', r.frames, 'frames', r.w + 'x' + r.h)
  const frames = [Math.round(0.5 * r.fps), Math.round(1.1 * r.fps), Math.round(1.7 * r.fps)].map((f) => Math.min(f, r.frames - 2))
  for (const f of frames) {
    for (const [label, spec] of [['with', withL], ['without', base]]) {
      await page.evaluate((s) => window.__fxMount(s), { ...spec, frame: f })
      await page.locator('#stage').screenshot({ path: `${outDir}/lottie-${tag}-f${f}-preview-${label}.png` })
    }
  }
  report.push({ aspect, tag, ext: r.ext, fps: r.fps, w: r.w, h: r.h, nFrames: r.frames, frames })
}
fs.writeFileSync(`${outDir}/final46-lottie-report.json`, JSON.stringify(report, null, 1))
await browser.close()
