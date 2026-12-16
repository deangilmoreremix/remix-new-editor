// Usage: PORT=5302 CHROMIUM_PATH=/opt/pw-browsers/chromium node audio.mjs <outDir>
// Audio continuity across scene transitions: exports the SAME project (opening scene + video with a steady 440 Hz tone + closing scene)
// as a real MP4 with a hard cut and with a scene transition, then compares the two soundtracks with ffmpeg.
import { chromium } from 'playwright'
import fs from 'node:fs'
const [outDir] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const PORT = process.env.PORT ?? 5302
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 1960, height: 1120 } })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${PORT}/motion.html`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const scenes = await page.evaluate(() => window.__scenes())
const intro = scenes.find((s) => s.category === 'full-scene')?.id ?? scenes[0].id
const outro = scenes.filter((s) => s.id !== intro)[0]?.id
const base = { text: 'Same-day repairs you can trust', layer: { animation: 'none' }, durationInFrames: 120, intro, outro, videoUrl: `http://localhost:${PORT}/test-av.mp4`, frame: 0 }
for (const [name, st] of [['hardcut', undefined], ['fade24', { id: 'fade', durationFrames: 24, timing: 'linear' }], ['iris24', { id: 'iris', durationFrames: 24, timing: 'spring' }]]) {
  const t0 = Date.now()
  const r = await page.evaluate((c) => window.__exportVideo(c), { ...base, sceneTransition: st })
  if (!r.ok) { console.log(name, 'EXPORT FAILED', r.reason, r.error); continue }
  const f = `${outDir}/${name}.${r.ext}`
  fs.writeFileSync(f, Buffer.from(r.b64, 'base64'))
  console.log(name, JSON.stringify({ ...r, b64: undefined }), f, `${Math.round((Date.now() - t0) / 1000)}s`)
}
await browser.close()
