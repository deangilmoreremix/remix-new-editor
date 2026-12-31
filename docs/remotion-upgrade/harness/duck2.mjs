// Usage: PORT=5185 CHROMIUM_PATH=/opt/pw-browsers/chromium node duck2.mjs <outDir> <scenario> [legacy|envelope]
// scenarios: autoplay (fresh tab, default autoplay policy: Player autoPlay, then a real click), gesture (play() from a click), controls (mute/unmute, volume,
// seek paused/playing, rate, plan change mid-play), unmount (play, unmount, count live audio nodes). Real Chromium, real Player; the audio thread taps the output.
import { chromium } from 'playwright'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
const [outDir, scenario = 'controls', mode = 'envelope'] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const PORT = process.env.PORT ?? 5172
const wav = `${outDir}/tone.wav`
if (!fs.existsSync(wav)) execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100:duration=30', '-ac', '1', '-c:a', 'pcm_s16le', '-af', 'volume=0.5', wav])
const policyOpen = scenario !== 'autoplay' && scenario !== 'gesture'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: [policyOpen ? '--autoplay-policy=no-user-gesture-required' : '--autoplay-policy=document-user-activation-required'] })
const ctxB = await browser.newContext({ viewport: { width: 640, height: 400 } })
await ctxB.route('**/duck-tone.wav', (r) => r.fulfill({ body: fs.readFileSync(wav), contentType: 'audio/wav', headers: { 'access-control-allow-origin': '*' } }))
const page = await ctxB.newPage()
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.addInitScript(() => {
  const src = `class T extends AudioWorkletProcessor{constructor(){super();this.s=0;this.n=0}process(i){const c=i[0][0];if(c){for(let k=0;k<c.length;k++){this.s+=c[k]*c[k];this.n++}if(this.n>=480){this.port.postMessage({t:currentTime,rms:Math.sqrt(this.s/this.n)});this.s=0;this.n=0}}return true}}registerProcessor('tap',T)`
  const url = URL.createObjectURL(new Blob([src], { type: 'application/javascript' }))
  window.__samples = []
  window.__nodes = { ctxs: 0, gains: new Set(), gainsDisconnected: new Set(), sources: 0, ended: 0, states: [] }
  const Orig = window.AudioContext
  const origConnect = AudioNode.prototype.connect
  const taps = new WeakMap()
  window.AudioContext = class extends Orig {
    constructor(...a) {
      super(...a); window.__nodes.ctxs++; (window.__ctxs ??= []).push(this)
      if (window.__holdCtx) { const rs = this.resume.bind(this); this.resume = () => (window.__holdCtx ? Promise.resolve() : rs()); this.suspend() }
      this.addEventListener('statechange', () => window.__nodes.states.push([this.state, +this.currentTime.toFixed(3)]))
      taps.set(this, this.audioWorklet.addModule(url).then(() => { const n = new AudioWorkletNode(this, 'tap'); n.port.onmessage = (e) => window.__samples.push(e.data); n.connect(this.destination); return n }))
      const cg = this.createGain.bind(this), cs = this.createBufferSource.bind(this)
      this.createGain = () => { const g = cg(); window.__nodes.gains.add(g); return g }
      this.createBufferSource = () => { const s = cs(); window.__nodes.sources++; s.addEventListener('ended', () => window.__nodes.ended++); return s }
    }
  }
  const origDisc = AudioNode.prototype.disconnect
  AudioNode.prototype.disconnect = function (...a) { if (window.__nodes.gains.has(this)) window.__nodes.gainsDisconnected.add(this); return origDisc.apply(this, a) }
  AudioNode.prototype.connect = function (dest, ...a) {
    const r = origConnect.call(this, dest, ...a)
    if (dest && dest === this.context.destination && taps.has(this.context)) taps.get(this.context).then((n) => { if (this !== n) origConnect.call(this, n) })
    return r
  }
})
await page.goto(`http://localhost:${PORT}/duck.html`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const tone = `http://localhost:${PORT}/duck-tone.wav`
const mount = (extra = {}) => page.evaluate(([t, m, e]) => window.__duck.mount({ toneUrl: t, legacy: m === 'legacy', duration: 600, depth: 0, ...e }), [tone, mode, extra])
const mark = () => page.evaluate(() => window.__samples.length)
const rmsSince = async (n, skip = 0) => { const r = await page.evaluate(([n, skip]) => window.__samples.slice(n + skip).map((x) => x.rms), [n, skip]); return r.length ? +(r.reduce((a, b) => a + b, 0) / r.length).toFixed(4) : null }
const maxSince = async (n, skip = 0) => +(await page.evaluate(([n, skip]) => Math.max(0, ...window.__samples.slice(n + skip).map((x) => x.rms)), [n, skip])).toFixed(4)
const wait = (ms) => page.waitForTimeout(ms)
const out = { scenario, mode, policy: policyOpen ? 'no-user-gesture-required' : 'document-user-activation-required (gesture needed)' }
const STEADY = 0.0442 // 440 Hz at 0.5 amplitude, plan gain 1, volume 1
if (scenario === 'autoplay') {
  await mount({ autoPlay: true }); await wait(2500)
  const n0 = await mark()
  await wait(1500)
  out.beforeClick = { ctxState: await page.evaluate(() => window.__nodes.states.at(-1) ?? 'none'), maxRms: await maxSince(n0), frame: await page.evaluate(() => window.__duck.frame()) }
  await page.mouse.click(300, 150) // the first user gesture in the fresh tab
  const n1 = await mark(); await wait(2500)
  out.afterClick = { meanRms: await rmsSince(n1, 50), ratioToSteady: +((await rmsSince(n1, 50)) / STEADY).toFixed(2), maxRms: await maxSince(n1), stateLog: await page.evaluate(() => window.__nodes.states) }
}
if (scenario === 'gesture') {
  await mount(); await wait(2500)
  const n0 = await mark(); await page.evaluate(() => window.__duck.play()); await wait(1500) // play() with no gesture
  out.playWithoutGesture = { maxRms: await maxSince(n0) }
  await page.mouse.click(300, 150)
  const n1 = await mark(); await wait(2500)
  out.afterClick = { ratioToSteady: +((await rmsSince(n1, 50)) / STEADY).toFixed(2), maxRms: await maxSince(n1) }
}
if (scenario === 'controls') {
  await mount(); await wait(2500); await page.evaluate(() => window.__duck.play()); await wait(1500)
  let n = await mark(); await wait(800); out.steady = await rmsSince(n, 5)
  await page.evaluate(() => window.__duck.mute()); await wait(150); n = await mark(); await wait(600); out.muted = { max: await maxSince(n) }
  await page.evaluate(() => window.__duck.unmute()); await wait(150); n = await mark(); await wait(600); out.unmuted = { ratio: +((await rmsSince(n)) / STEADY).toFixed(2) }
  await page.evaluate(() => window.__duck.setVolume(0.5)); await wait(150); n = await mark(); await wait(600); out.volume05 = { ratio: +((await rmsSince(n)) / STEADY).toFixed(2), expected: 0.5 }
  await page.evaluate(() => window.__duck.setVolume(1)); await wait(150)
  // seek while playing: no silent 10 ms bin longer than 30 ms
  n = await mark(); await page.evaluate(() => window.__duck.seek(40)); await wait(800)
  const after = await page.evaluate((n) => window.__samples.slice(n).map((x) => x.rms), n); let run = 0, longest = 0; for (const v of after) { if (v < 0.005) { run++; longest = Math.max(longest, run) } else run = 0 }
  out.seekWhilePlaying = { longestSilentBins10ms: longest, frame: await page.evaluate(() => window.__duck.frame()) }
  // pause, seek while paused (silent), then play
  await page.evaluate(() => window.__duck.pause()); await wait(300); n = await mark()
  await page.evaluate(() => window.__duck.seek(90)); await wait(500); out.seekWhilePaused = { max: await maxSince(n), frame: await page.evaluate(() => window.__duck.frame()) }
  n = await mark(); await page.evaluate(() => window.__duck.play()); await wait(1000); out.playAfterSeek = { ratio: +((await rmsSince(n, 30)) / STEADY).toFixed(2) }
  // rate 2: timeline advances twice as fast; sound continues at full level
  const f0 = await page.evaluate(() => window.__duck.frame()); n = await mark()
  await page.evaluate(() => window.__duck.rerender({ rate: 2 })); await wait(2000)
  const f1 = await page.evaluate(() => window.__duck.frame())
  out.rate2 = { framesPer2s: f1 - f0, expectedAbout: 120, ratio: +((await rmsSince(n, 40)) / STEADY).toFixed(2) }
  await page.evaluate(() => window.__duck.rerender({ rate: 1 })); await wait(300)
  // plan change mid-play: seek before the duck window (t=3 s of a 4..6 s window), change the depth 0.7 -> 0.3, the level inside the window must follow
  await page.evaluate(() => window.__duck.seek(60)); await wait(300); await page.evaluate(() => window.__duck.rerender({ depth: 0.3 }))
  n = await mark(); await wait(2300) // timeline 3.3 .. 5.6 s: inside the window from 4.5 s
  const seg = await page.evaluate((n) => window.__samples.slice(n), n)
  const tail = seg.slice(-60).map((x) => x.rms) // last 0.6 s: well inside the window
  out.planChange = { levelInWindowRatio: +((tail.reduce((a, b) => a + b, 0) / tail.length) / STEADY).toFixed(2), expected: 0.7, note: 'depth 0.3 leaves 0.7 of the level' }
}
if (scenario === 'coldStart') {
  // a fresh tab whose AudioContext is held suspended (as a strict autoplay policy does) while the Player auto-plays; the first allowed start must sound once, at level
  await page.evaluate(() => { window.__holdCtx = true })
  await mount({ autoPlay: true }); await wait(2500)
  const n0 = await mark(); await wait(1000)
  out.whileHeld = { maxRms: await maxSince(n0), ctxStates: await page.evaluate(() => window.__ctxs.map((c) => c.state)), frame: await page.evaluate(() => window.__duck.frame()) }
  await page.evaluate(() => { window.__holdCtx = false; window.__ctxs.forEach((c) => c.resume()) }); await wait(300)
  const n1 = await mark(); await wait(1500)
  out.afterAllowed = { ratio: +((await rmsSince(n1, 5)) / STEADY).toFixed(2), max: await maxSince(n1), expectedRatio: 1, bufferSources: await page.evaluate(() => window.__nodes.sources) }
}
if (scenario === 'suspend') {
  // the context is suspended while playing (the browser can do this: tab policy, a device change) and resumed: sound must come back once, at the right level
  await mount(); await wait(2500); await page.evaluate(() => window.__duck.play()); await wait(1500)
  await page.evaluate(() => window.__ctxs.forEach((c) => c.suspend())); await wait(500)
  let n = await mark(); await wait(500); out.whileSuspended = { samples: (await page.evaluate((n) => window.__samples.length - n, n)), note: 'the audio thread is stopped' }
  await page.evaluate(() => window.__ctxs.forEach((c) => c.resume())); await wait(300); n = await mark(); await wait(1000)
  out.afterResume = { ratio: +((await rmsSince(n, 5)) / STEADY).toFixed(2), max: await maxSince(n), expectedRatio: 1, frame: await page.evaluate(() => window.__duck.frame()) }
}
if (scenario === 'removeTrack') {
  await mount(); await wait(2500); await page.evaluate(() => window.__duck.play()); await wait(2500)
  await page.evaluate(() => window.__duck.rerender({ noTrack: true })); await wait(1500)
  const n = await mark(); await wait(500)
  out.afterTrackRemoved = { maxRms: await maxSince(n) }
  out.nodes = await page.evaluate(() => ({ bufferSources: window.__nodes.sources, sourcesEnded: window.__nodes.ended, gainsCreated: window.__nodes.gains.size, gainsDisconnected: window.__nodes.gainsDisconnected.size }))
  out.nodes.sourcesStillRunning = out.nodes.bufferSources - out.nodes.sourcesEnded
}
if (scenario === 'unmount') {
  await mount(); await wait(2500); await page.evaluate(() => window.__duck.play()); await wait(2500)
  const n = await mark(); await page.evaluate(() => window.__duck.unmount()); await wait(400)
  const m = await mark(); await wait(1500)
  out.afterUnmount = { maxRmsAfter400ms: await maxSince(m) }
  out.nodes = await page.evaluate(() => ({ contexts: window.__nodes.ctxs, bufferSources: window.__nodes.sources, sourcesEnded: window.__nodes.ended, gainsCreated: window.__nodes.gains.size, gainsDisconnected: window.__nodes.gainsDisconnected.size }))
  out.nodes.sourcesStillRunning = out.nodes.bufferSources - out.nodes.sourcesEnded
  out.ctxStates = await page.evaluate(() => window.__ctxs.map((c) => c.state))
}
fs.writeFileSync(`${outDir}/duck2-${scenario}-${mode}.json`, JSON.stringify(out, null, 1))
console.log(JSON.stringify(out))
await browser.close()
