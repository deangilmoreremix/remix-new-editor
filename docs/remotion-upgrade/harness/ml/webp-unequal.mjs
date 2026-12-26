// Usage: PORT=5332 CHROMIUM_PATH=/opt/pw-browsers/chromium node ml/webp-unequal.mjs <outDir> [label]
// Animated WebP with UNEQUAL frame durations (fixtures/vl-unequal.webp: red 1.5 s, blue 0.5 s, green 1.0 s, loop 3.0 s) through the real MP4 export.
// Samples the decoded MP4 every 0.1 s (ffmpeg, picture area) and prints the colour sequence; the expected sequence for a frame-accurate decode is
// R x15, B x5, G x10 repeated. Remotion 4.0.540 AnimatedImage (nearest start time) shows each frame only until half way to the next start.
import { chromium } from 'playwright'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
const [outDir, label = 'exact'] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const PORT = process.env.PORT ?? 5341
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 1800 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('pageerror', e.message))
page.on('console', (m) => { if (/ExactAnimatedImage/.test(m.text())) console.log('console:', m.text()) })
await page.goto(`http://localhost:${PORT}/ml.html`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const WEBP = '/fixtures/vl-unequal.webp'
const durations = await page.evaluate(async (u) => {
  const res = await fetch(u); const d = new ImageDecoder({ data: res.body, type: 'image/webp' }); await d.tracks.ready
  const out = []; for (let i = 0; i < d.tracks.selectedTrack.frameCount; i++) { const { image } = await d.decode({ frameIndex: i }); out.push({ ts: image.timestamp, dur: image.duration }); image.close() }
  return out
}, WEBP)
console.log('decoder timeline (us):', JSON.stringify(durations))
const c = { id: 'webp-unequal', aspect: '16:9', kind: 'headline', hideText: true, layout: 'product-showcase', noDim: true, brand: { productUrl: WEBP }, hints: { [WEBP]: { aspect: 2 } },
  layerPatch: { productImage: { visible: true, x: 0.3, y: 0.2, scale: 0.4, imageStyle: { shape: 'rounded-rect', radius: 0, fit: 'contain', cropX: 0.5, cropY: 0.5, borderWidth: 0, borderColor: '#fff', shadow: 'none', fill: null, auto: false } } }, patch: { durationInFrames: 150 } }
const r = await page.evaluate((cc) => window.__exportVideo(cc), c)
if (!r.ok) throw new Error(r.error)
const mp4 = path.join(outDir, `webp-unequal-${label}.` + r.ext); fs.writeFileSync(mp4, Buffer.from(r.b64, 'base64'))
const cls = (p) => (p[0] > 150 && p[1] < 80 && p[2] < 120 ? 'R' : p[2] > 150 && p[0] < 80 ? 'B' : p[1] > 120 && p[0] < 80 && p[2] < 120 ? 'G' : '-')
let seq = ''
for (let i = 0; i < 49; i++) {
  const t = i / 10 + 0.05
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', mp4, '-frames:v', '1', '-vf', 'scale=192:108', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 24 })
  const n = { R: 0, B: 0, G: 0, '-': 0 }
  for (let k = 0; k < raw.length; k += 3) n[cls([raw[k], raw[k + 1], raw[k + 2]])]++
  seq += n.R > 50 && n.R >= n.B && n.R >= n.G ? 'R' : n.B > 50 && n.B >= n.G ? 'B' : n.G > 50 ? 'G' : '-'
}
const expected = Array.from({ length: 49 }, (_, i) => { const t = (i / 10 + 0.05) % 3; return t < 1.5 ? 'R' : t < 2 ? 'B' : 'G' }).join('')
const mism = [...seq].filter((ch, i) => ch !== expected[i]).length
console.log(label, 'sequence every 0.1 s (sampled at t+0.05):', seq)
console.log(label, 'expected frame-accurate        :', expected)
console.log(label, 'mismatching samples:', mism, 'of 49')
fs.writeFileSync(path.join(outDir, `webp-unequal-${label}.json`), JSON.stringify({ label, durations, seq, expected, mismatches: mism, bytes: r.b64.length }, null, 1))
await browser.close()
