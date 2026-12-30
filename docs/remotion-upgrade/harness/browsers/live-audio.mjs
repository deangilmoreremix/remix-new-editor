// Usage: PORT=5341 PULSE_SINK=pzsink node browsers/live-audio.mjs <outDir> <audioDir>   (run under xvfb-run; PulseAudio with a null sink must be running)
// Plays the production Player (real click on Play) with a known soundtrack + audioMix settings, records the null sink's monitor with parec,
// then exports the SAME settings to MP4 (exportPersonalizedVideo) and dumps the product's own per-frame gains. analyze-live-audio.py compares.
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
const [outDir, audioDir] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const sink = process.env.PULSE_SINK ?? 'pzsink'
const spec = {
  id: 'live', frame: 0, aspect: '16:9',
  settings: {
    durationInFrames: 300,
    audioDuck: { enabled: true, level: 0.3, attack: 0.3, release: 0.6 },
    audioTracks: [
      { id: 'm', url: '/__a/music.wav', name: 'music', kind: 'music', volume: 0.8, fadeIn: 1.5, fadeOut: 1.5, start: 0, trimStart: 0, muted: false, loop: true },
      { id: 'v', url: '/__a/vo.wav', name: 'voiceover', kind: 'voiceover', volume: 1, fadeIn: 0, fadeOut: 0.3, start: 3.0, trimStart: 0, length: 3, muted: false, fileDuration: 3 },
    ],
  },
}
fs.writeFileSync(`${outDir}/spec.json`, JSON.stringify(spec, null, 1))
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium', headless: false, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 900, height: 700 } })
page.on('pageerror', (e) => console.log('pageerror', e.message.slice(0, 200)))
if (process.env.AUDIO_TRACE) await page.addInitScript(() => {
  // Diagnostic: log every gain-value write and every source-node start against the AudioContext clock (the raw data behind the ramp-lag diagnosis).
  window.__tr = []; let ctx = null; const t = () => (ctx ? ctx.currentTime : -1)
  const AC = window.AudioContext; window.AudioContext = function (...a) { ctx = new AC(...a); window.__ctx = ctx; return ctx }; window.AudioContext.prototype = AC.prototype
  const d = Object.getOwnPropertyDescriptor(AudioParam.prototype, 'value')
  Object.defineProperty(AudioParam.prototype, 'value', { get: d.get, set(v) { window.__tr.push(['g', performance.now(), t(), v]); d.set.call(this, v) } })
  const st = AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start = function (when, off, dur) { window.__tr.push(['s', performance.now(), t(), when, off, dur, this.buffer && this.buffer.duration]); return st.call(this, when, off, dur) }
})
await page.route('**/__a/**', (route) => {
  const f = path.join(audioDir, decodeURIComponent(new URL(route.request().url()).pathname.replace('/__a/', '')))
  return route.fulfill({ status: 200, body: fs.readFileSync(f), headers: { 'content-type': 'audio/wav', 'access-control-allow-origin': '*', 'accept-ranges': 'none' } })
})
await page.goto(`http://127.0.0.1:${process.env.PORT ?? 5341}/browsers.html${process.env.PRODUCT ? "?product=1" : ""}`, { waitUntil: 'load' })
await page.waitForFunction(() => window.__ready === true && window.__probeReady === true, null, { timeout: 180000 })
fs.writeFileSync(`${outDir}/gains.json`, JSON.stringify(await page.evaluate((s) => window.__gains(s), spec)))
await page.evaluate((s) => window.__mountLive(s), spec)
await page.evaluate(() => { window.__samples = []; const t0 = performance.now(); window.__iv = setInterval(() => { const st = window.__playerState?.(); if (st) window.__samples.push([Math.round(performance.now() - t0), st.frame, st.playing ? 1 : 0]) }, 50) })

const rec = spawn('parec', ['-d', `${sink}.monitor`, '--rate=48000', '--format=s16le', '--channels=2', '--file-format=wav', `${outDir}/live-recording.wav`], { stdio: 'inherit' })
await new Promise((r) => setTimeout(r, 1500))   // recording is running (silence) before Play
const btn = page.locator('[aria-label="Play video"], [aria-label="Play preview"], [aria-label="Play"], button[title*="Play" i]').first()
const box = await btn.boundingBox().catch(() => null)
console.log('play button box', JSON.stringify(box))
const tClick = Date.now()
if (box) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2); else await page.locator('#stage').click()
console.log('clicked, state', JSON.stringify(await page.evaluate(() => window.__playerState())))
// Diagnostic: STALL_MS=<ms>[@<delay ms after click>] blocks the page's main thread once (a busy machine / a long task), to see what the audio clock lead does to the ramps.
if (process.env.STALL_MS) { const [ms, at] = process.env.STALL_MS.split('@').map(Number); await page.evaluate(([m, a]) => { setTimeout(() => { const t = performance.now(); while (performance.now() - t < m); }, a || 300) }, [ms, at || 300]) }
for (let i = 0; i < 150; i++) {
  await new Promise((r) => setTimeout(r, 100))
  const st = await page.evaluate(() => window.__playerState())
  if (st && !st.playing && (st.frame >= 290 || st.frame === 0) && i > 20) break
}
await new Promise((r) => setTimeout(r, 1200))
rec.kill('SIGINT')
await new Promise((r) => rec.on('exit', r))
if (process.env.AUDIO_TRACE) fs.writeFileSync(`${outDir}/trace.json`, JSON.stringify(await page.evaluate(() => window.__tr)))
if (process.env.AUDIO_TRACE) fs.writeFileSync(`${outDir}/pev.json`, JSON.stringify(await page.evaluate(() => window.__pev)))
const samples = await page.evaluate(() => { clearInterval(window.__iv); return window.__samples })
fs.writeFileSync(`${outDir}/player-samples.json`, JSON.stringify({ clickAtMs: tClick, samples }))
console.log('player samples', samples.length, 'last', JSON.stringify(samples.at(-1)), 'live wallclock s', ((Date.now() - tClick) / 1000).toFixed(1))

// Export the same settings (production exportPersonalizedVideo) in the same page.
await page.evaluate(() => { document.getElementById('root').innerHTML = '' })
const r = await page.evaluate((s) => window.__fxExportVideo({ ...s, frame: undefined }), spec)
if (r.ok) fs.writeFileSync(`${outDir}/export.mp4`, Buffer.from(r.b64, 'base64')); console.log('export', JSON.stringify({ ...r, b64: undefined }))
await browser.close()
