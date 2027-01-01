// Usage: PORT=5185 CHROMIUM_PATH=/opt/pw-browsers/chromium node duck-export.mjs <outDir>
// Exports (production exportPersonalizedVideo, real Chromium) the same ducked project the live-ducking harness plays (steady 440 Hz track, duck 0.7 over 0.5 s
// before 4 s, back over 0.8 s after 6 s, 10 s at 30 fps), writes the MP4 and the plan's per-frame gain (trackGainAt, the numbers the live envelope engine samples).
// duck-export-compare.py decodes the MP4 and compares its audio envelope with that plan.
import { chromium } from 'playwright'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
const [outDir] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const wav = `${outDir}/tone.wav`
execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100:duration=12', '-ac', '1', '-c:a', 'pcm_s16le', '-af', 'volume=0.5', wav])
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--autoplay-policy=no-user-gesture-required'] })
const page = await browser.newPage({ viewport: { width: 1000, height: 1800 } })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.route('**/__a/**', (r) => r.fulfill({ status: 200, body: fs.readFileSync(wav), headers: { 'content-type': 'audio/wav', 'access-control-allow-origin': '*', 'accept-ranges': 'none' } }))
await page.goto(`http://localhost:${process.env.PORT ?? 5199}/`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const track = { id: 'tone', url: '/__a/tone.wav', name: 'tone', kind: 'music', volume: 1, fadeIn: 0, fadeOut: 0, start: 0, trimStart: 0, muted: false }
const ducking = { enabled: true, depth: 0.7, attackSec: 0.5, releaseSec: 0.8, windows: [{ startSec: 4, endSec: 6 }], includeVideoSound: true }
const c = { id: 'duck-export', aspect: '16:9', brand: {}, patch: { durationInFrames: 300, audioTracks: [track], ducking } }
const r = await page.evaluate((cc) => window.__exportVideo(cc), c)
if (!r.ok) { console.log('FAILED', JSON.stringify(r)); process.exit(1) }
fs.writeFileSync(`${outDir}/duck-export.${r.ext}`, Buffer.from(r.b64, 'base64'))
const plan = await page.evaluate(({ track, ducking, fps, frames }) => {
  const AM = window.__am
  const mix = { audioTracks: [track], ducking, fps, durationInFrames: frames }
  const tr = AM.effectiveTracks(mix, null)[0]
  const out = []
  for (let f = 0; f < frames; f++) out.push(AM.trackGainAt(tr, f, fps, frames, undefined, { ...mix, audioTracks: [tr] }))
  return { fps, frames, gains: out }
}, { track, ducking, fps: r.fps, frames: r.frames })
fs.writeFileSync(`${outDir}/duck-export-plan.json`, JSON.stringify(plan))
console.log(JSON.stringify({ ...r, b64: undefined }), 'plan frames', plan.gains.length)
await browser.close()
