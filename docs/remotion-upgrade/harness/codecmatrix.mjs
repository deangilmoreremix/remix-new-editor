// Usage: PORT=5173 node codecmatrix.mjs <outDir> [name,...]  - real exports through exportPersonalizedVideo for each codec/container/bitrate option.
// Writes <outDir>/<name>.<ext> and <outDir>/results.json (the engine's own result, before ffprobe).
import { chromium } from 'playwright'
import fs from 'node:fs'
const [outDir, only] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const brand = { businessName: 'Smith & Sons Plumbing', headline: 'Same-day repairs you can trust', offer: '20% off this week', cta: 'Book online today' }
const base = { id: 'codec', aspect: '16:9', brand }
const K = (n) => n * 1000
const cases = [
  { name: 'h264-mp4', opts: { videoCodec: 'h264', container: 'mp4' } },
  { name: 'h265-mp4', opts: { videoCodec: 'h265', container: 'mp4' } },
  { name: 'vp9-webm', opts: { videoCodec: 'vp9', container: 'webm' } },
  { name: 'vp8-webm', opts: { videoCodec: 'vp8', container: 'webm' } },
  { name: 'av1-mp4', opts: { videoCodec: 'av1', container: 'mp4' } },
  { name: 'av1-webm', opts: { videoCodec: 'av1', container: 'webm' } },
  { name: 'h264-mkv', opts: { videoCodec: 'h264', container: 'mkv' } },
  { name: 'vp9-mkv', opts: { videoCodec: 'vp9', container: 'mkv' } },
  { name: 'av1-mkv', opts: { videoCodec: 'av1', container: 'mkv' } },
  { name: 'h264-mov', opts: { videoCodec: 'h264', container: 'mov' } },
  { name: 'h265-mov', opts: { videoCodec: 'h265', container: 'mov' } },
  { name: 'vp9-mp4', opts: { videoCodec: 'vp9', container: 'mp4' } },
  { name: 'h264-webm-invalid', opts: { videoCodec: 'h264', container: 'webm' } },
  { name: 'h264-mp4-500k', opts: { videoCodec: 'h264', container: 'mp4', videoBitrate: K(500) } },
  { name: 'h264-mp4-2000k', opts: { videoCodec: 'h264', container: 'mp4', videoBitrate: K(2000) } },
  { name: 'h264-mp4-8000k', opts: { videoCodec: 'h264', container: 'mp4', videoBitrate: K(8000) } },
  { name: 'vp9-webm-1000k', opts: { videoCodec: 'vp9', container: 'webm', videoBitrate: K(1000) } },
  { name: 'av1-mp4-1000k', opts: { videoCodec: 'av1', container: 'mp4', videoBitrate: K(1000) } },
  { name: 'transparent-webm-vp9', opts: { transparent: true, videoCodec: 'vp9', container: 'webm' } },
  { name: 'transparent-webm-vp8', opts: { transparent: true, videoCodec: 'vp8', container: 'webm' } },
  { name: 'transparent-mkv-vp9', opts: { transparent: true, videoCodec: 'vp9', container: 'mkv' } },
  { name: 'transparent-mp4-vp9-forced', opts: { transparent: true, videoCodec: 'vp9', container: 'mp4', __forceUnguarded: true } },
  { name: 'transparent-mp4-h264', opts: { transparent: true, videoCodec: 'h264', container: 'mp4' } },
  { name: 'transparent-mp4-h265', opts: { transparent: true, videoCodec: 'h265', container: 'mp4' } },
  { name: 'transparent-webm-av1', opts: { transparent: true, videoCodec: 'av1', container: 'webm' } },
]
// Bitrate fidelity needs footage the encoder cannot compress to nothing: noise.mp4 (ffmpeg testsrc2 + mild noise, 1920x1080, 5 s) next to this script.
for (const [codec, container] of [['h264', 'mp4'], ['vp9', 'webm'], ['av1', 'mp4'], ['vp8', 'webm']].filter(([c]) => !process.env.BR_CODECS || process.env.BR_CODECS.split(',').includes(c))) {
  for (const k of [1000, 3000, 9000]) cases.push({ name: `noise-${codec}-${k}k`, video: true, opts: { videoCodec: codec, container, videoBitrate: K(k) } })
  for (const q of ['very-low', 'high']) cases.push({ name: `noise-${codec}-${q}`, video: true, opts: { videoCodec: codec, container, videoBitrate: q } })
}
const want = only ? only.split(',') : cases.map((c) => c.name)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 1800 } })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${process.env.PORT ?? 5173}/`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const results = {}
for (const c of cases.filter((x) => want.includes(x.name))) {
  const r = await page.evaluate(([cc, o]) => window.__exportFull(cc, o), [c.video ? { ...base, videoUrl: '/noise.mp4' } : base, { ...c.opts, ...(c.video ? {} : { scale: 0.5 }) }])
  const { b64, ...rest } = r
  results[c.name] = { requested: c.opts, ...rest }
  if (r.ok) fs.writeFileSync(`${outDir}/${c.name}.${r.ext}`, Buffer.from(b64, 'base64'))
  console.log(c.name, JSON.stringify(rest))
}
fs.writeFileSync(`${outDir}/results${only ? '-' + only.slice(0, 20) : ''}.json`, JSON.stringify(results, null, 2))
await browser.close()
