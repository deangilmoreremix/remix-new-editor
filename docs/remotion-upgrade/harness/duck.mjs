// Usage: PORT=5172 CHROMIUM_PATH=/opt/pw-browsers/chromium node duck.mjs <outDir> [legacy|envelope] [stallMs]
// Real Chromium, real Remotion Player, real audio output. A steady 440 Hz tone is the music track; the plan ducks it 0.7 over 0.5 s before
// t=4 s. The AUDIO THREAD (an AudioWorklet tapping what reaches the speakers) records the loudness every 10 ms with the audio clock's
// timestamps, and the main thread is blocked for `stallMs` in the middle of the ramp. Prints the step sizes of the played ramp.
import { chromium } from 'playwright'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
const [outDir, mode = 'envelope', stallArg = '600'] = process.argv.slice(2)
const stallMs = Number(stallArg)
fs.mkdirSync(outDir, { recursive: true })
const PORT = process.env.PORT ?? 5172
const wav = `${outDir}/tone.wav`
execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100:duration=12', '-ac', '1', '-c:a', 'pcm_s16le', '-af', 'volume=0.5', wav])
const VIDEO = process.env.VIDEO === '1'
const mp4 = `${outDir}/av.mp4`
if (VIDEO) execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=30:duration=12', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100:duration=12', '-af', 'volume=0.5', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', mp4])
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--autoplay-policy=no-user-gesture-required'] })
const ctxB = await browser.newContext({ viewport: { width: 640, height: 400 } })
// BIG=1: the same tone as a real ~88 MB file (1000 s, above the 80 MB decode limit); STREAM=1: force the streaming path for the small file (maxBytes 0).
// The route answers Range requests like a real server (206), because a media element seeks with them.
const BIG = process.env.BIG === '1'
const toneFile = BIG ? `${process.env.BIGDIR ?? outDir}/tone-big.wav` : wav
if (BIG && !fs.existsSync(toneFile)) execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100:duration=1000', '-ac', '1', '-c:a', 'pcm_s16le', '-af', 'volume=0.5', toneFile])
const toneBytes = BIG ? null : fs.readFileSync(toneFile)
let toneRequests = 0
let bigServer = null
const toneUrlBase = () => `http://localhost:${PORT}`
if (BIG) {
  // an 88 MB body through the browser-automation route would be copied over the protocol; serve it from a real local HTTP server instead (Range aware, CORS open)
  const http = await import('node:http')
  const size = fs.statSync(toneFile).size
  bigServer = http.createServer((q, r) => {
    toneRequests++
    const h = { 'access-control-allow-origin': '*', 'accept-ranges': 'bytes', 'content-type': 'audio/wav' }
    const m = /bytes=(\d+)-(\d*)/.exec(q.headers.range ?? '')
    const a = m ? Number(m[1]) : 0, b = m && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1
    r.writeHead(m ? 206 : 200, { ...h, 'content-length': b - a + 1, ...(m ? { 'content-range': `bytes ${a}-${b}/${size}` } : {}) })
    fs.createReadStream(toneFile, { start: a, end: b }).pipe(r)
  }).listen(Number(PORT) + 1)
}
if (!BIG) await ctxB.route('**/duck-tone.wav', (r) => {
  toneRequests++
  const h = { 'access-control-allow-origin': '*', 'accept-ranges': 'bytes', 'content-type': 'audio/wav' }
  const m = /bytes=(\d+)-(\d*)/.exec(r.request().headers().range ?? '')
  if (!m) return r.fulfill({ status: 200, body: toneBytes, headers: { ...h, 'content-length': String(toneBytes.length) } })
  const a = Number(m[1]), b = m[2] ? Math.min(Number(m[2]), toneBytes.length - 1) : toneBytes.length - 1
  return r.fulfill({ status: 206, body: toneBytes.subarray(a, b + 1), headers: { ...h, 'content-range': `bytes ${a}-${b}/${toneBytes.length}`, 'content-length': String(b - a + 1) } })
})
if (VIDEO) await ctxB.route('**/duck-av.mp4', (r) => r.fulfill({ body: fs.readFileSync(mp4), contentType: 'video/mp4', headers: { 'access-control-allow-origin': '*' } }))
const page = await ctxB.newPage()
page.on('crash', () => console.log('PAGE CRASH')); page.on('close', () => console.log('PAGE CLOSE'))
page.on('pageerror', (e) => console.log('pageerror', e.message))
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log('console', m.type(), m.text().slice(0, 200)) })
await page.addInitScript(() => {
  // Tap everything that reaches an AudioContext destination with an AudioWorklet (audio thread): RMS per 480 frames with currentTime stamps.
  const src = `class T extends AudioWorkletProcessor{constructor(){super();this.s=0;this.n=0}process(i){const c=i[0][0];if(c){for(let k=0;k<c.length;k++){this.s+=c[k]*c[k];this.n++}if(this.n>=480){this.port.postMessage({t:currentTime,rms:Math.sqrt(this.s/this.n)});this.s=0;this.n=0}}return true}}registerProcessor('tap',T)`
  const url = URL.createObjectURL(new Blob([src], { type: 'application/javascript' }))
  window.__samples = []
  const Orig = window.AudioContext
  const origConnect = AudioNode.prototype.connect
  const taps = new WeakMap()
  window.AudioContext = class extends Orig {
    constructor(...a) { super(...a); taps.set(this, this.audioWorklet.addModule(url).then(() => { const n = new AudioWorkletNode(this, 'tap'); n.port.onmessage = (e) => window.__samples.push(e.data); n.connect(this.destination); return n })) }
  }
  AudioNode.prototype.connect = function (dest, ...a) {
    const r = origConnect.call(this, dest, ...a)
    if (dest && dest === this.context.destination && taps.has(this.context)) taps.get(this.context).then((n) => { if (this !== n) origConnect.call(this, n) })
    return r
  }
})
await page.goto(`http://localhost:${PORT}/duck.html`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
await page.evaluate((v) => { window.__video = v }, VIDEO)
const HOLD = process.env.HOLD ?? '' // loop | freeze: the Smart Speech hold (VIDEO=1), HOLD_FROM seconds of picture
const HOLD_FROM = Number(process.env.HOLD_FROM ?? (HOLD === 'loop' ? 3.7 : 5.5))
await page.evaluate(([m, HOLD, HOLD_FROM, STREAM, BIGURL]) => window.__duck.mount({ toneUrl: BIGURL ?? `http://localhost:${location.port}/duck-tone.wav`, videoUrl: window.__video ? `http://localhost:${location.port}/duck-av.mp4` : undefined, legacy: m === 'legacy', hold: HOLD || undefined, maxBytes: STREAM === '1' ? 0 : undefined, holdFromSec: HOLD_FROM }), [mode, HOLD, HOLD_FROM, process.env.STREAM, BIG ? `http://localhost:${Number(PORT) + 1}/duck-tone.wav` : null])
await page.waitForTimeout(2500) // decode / media players ready
await page.evaluate(() => window.__duck.play())
// wait until the Player shows ~3.7 s (the middle of the 3.5 .. 4.0 s ramp), then stall the main thread
await page.waitForFunction(() => window.__duck.frame() >= 111, null, { polling: 5, timeout: 15000 })
const stallFrame = await page.evaluate((ms) => { const f = window.__duck.frame(); const t = performance.now(); while (performance.now() - t < ms); return f }, stallMs)
await page.waitForTimeout(3500)
const frameEnd = await page.evaluate(() => window.__duck.frame())
await page.evaluate(() => window.__duck.pause())
let transport = null
if (process.env.TRANSPORT === '1') {
  // pause -> silence, seek while paused, play -> sound again at the new place, seek while playing -> no dropout longer than 150 ms
  const n0 = await page.evaluate(() => window.__samples.length)
  await page.waitForTimeout(600)
  const paused = await page.evaluate((n) => window.__samples.slice(n + 20).map((x) => x.rms), n0)
  await page.evaluate(() => { window.__duck.seek(30); window.__duck.play() })
  const n1 = await page.evaluate(() => window.__samples.length)
  await page.waitForTimeout(1200)
  const resumed = await page.evaluate((n) => window.__samples.slice(n).map((x) => x.rms), n1)
  await page.evaluate(() => window.__duck.seek(60))
  const n2 = await page.evaluate(() => window.__samples.length)
  await page.waitForTimeout(800)
  const afterSeek = await page.evaluate((n) => window.__samples.slice(n).map((x) => x.rms), n2)
  let run = 0, longest = 0; for (const v of afterSeek) { if (v < 0.005) { run++; longest = Math.max(longest, run) } else run = 0 }
  transport = { pausedMaxRms: +Math.max(0, ...paused).toFixed(4), resumedMeanRms: +(resumed.reduce((a, b) => a + b, 0) / Math.max(1, resumed.length)).toFixed(4), afterSeekLongestSilentBinsx10ms: longest, afterSeekMeanRms: +(afterSeek.reduce((a, b) => a + b, 0) / Math.max(1, afterSeek.length)).toFixed(4) }
  console.log('transport', JSON.stringify(transport))
  await page.evaluate(() => window.__duck.pause())
}
const samples = await page.evaluate(() => window.__samples)
fs.writeFileSync(`${outDir}/duck-${BIG ? 'big-' : ''}${process.env.STREAM === '1' ? 'stream-' : ''}${VIDEO ? 'video-' : ''}${HOLD ? 'hold' + HOLD + '-' : ''}${mode}-${stallMs}ms.json`, JSON.stringify({ mode, stallMs, stallFrame, frameEnd, samples }))
await browser.close()
bigServer?.close()
console.log('tone requests', toneRequests)
// analysis: 10 ms RMS bins in AUDIO-clock time, averaged to 50 ms, normalised by the steady level. A smooth 0.7 duck over 0.5 s moves <= 0.07 per 50 ms;
// a ramp collapsed by the stall moves most of the 0.7 in one go.
const bins = []
for (let i = 0; i + 5 <= samples.length; i += 5) bins.push({ t: samples[i].t, v: samples.slice(i, i + 5).reduce((a, b) => a + b.rms, 0) / 5 })
const full = bins.filter((b) => b.t > 0.5 && b.t < 3).reduce((a, b, _, arr) => a + b.v / arr.length, 0)
const ratio = bins.map((b) => ({ t: b.t, r: b.v / full }))
const d = ratio.slice(1).map((b, i) => ({ t: b.t, d: b.r - ratio[i].r }))
const worstDown = d.reduce((m, x) => (x.d < m.d ? x : m), { d: 0 })
const floor = Math.min(...ratio.filter((b) => b.t > 4.2 && b.t < 6).map((b) => b.r))
const rampBins = ratio.filter((b) => b.r < 0.97 && b.r > 0.33 && b.t < 5.5).length
const lowSpan = ratio.filter((b) => b.t > 3 && b.r < 0.33)
const out = { lowSpanSec: lowSpan.length ? +(lowSpan.at(-1).t - lowSpan[0].t + 0.05).toFixed(2) : 0, expectedLowSpanSec: 2.0, mode, stallMs, stallFrame, frameEnd, steadyRms: +full.toFixed(4), floorRatio: +floor.toFixed(3), expectedFloor: 0.3, worstDropPer50ms: +worstDown.d.toFixed(3), worstDropAt: +(worstDown.t ?? 0).toFixed(2), expectedSmoothDropPer50ms: -0.07, binsOnTheRamp50ms: rampBins, expectedBinsOnTheRamp: 10 }
fs.writeFileSync(`${outDir}/duck-${BIG ? 'big-' : ''}${process.env.STREAM === '1' ? 'stream-' : ''}${VIDEO ? 'video-' : ''}${HOLD ? 'hold' + HOLD + '-' : ''}${mode}-${stallMs}ms-summary.json`, JSON.stringify(out, null, 1))
console.log(JSON.stringify(out))
