// NOTE: needs the soundtrack files under harness/__a/ (served by vite as /__a/...): `sh browsers/gen-live-audio.sh __a`.
// Usage: PORT=5453 SELENIUM_PATH=<scratch>/node_modules/selenium-webdriver [xvfb-run -a] node browsers/export-compare.mjs <firefox|webkit|chromium> <outDir> [aspects=16:9,9:16]
// Round-trip of the SAME 5 s project (headline, offer, CTA, product image, music + a voice-over with a 2 kHz sync pip) in one engine:
// still PNG at frame 45 (export path), MP4 export, then ffmpeg decode. final36-compare.py compares the engines to chromium.
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { openBrowser, evalAsync } from './driver.mjs'
const [kind, outDir, aspects = '16:9,9:16'] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const base = `http://127.0.0.1:${process.env.PORT ?? 5453}`
const B = await openBrowser(kind)
const d = B.driver
await d.manage().setTimeouts({ script: 900000, pageLoad: 180000 })
const report = { browser: kind, version: (await d.getCapabilities()).get('browserVersion') ?? null, runs: {} }
const waitReady = async (flag) => { for (let i = 0; i < 240; i++) { if (await d.executeScript(`return window.${flag} === true`)) return; await new Promise((r) => setTimeout(r, 500)) } throw new Error('page never became ready: ' + flag) }
await d.get(`${base}/browsers.html`); await waitReady('__probeReady'); await waitReady('__ready')
report.ua = await d.executeScript('return navigator.userAgent')
for (const aspect of aspects.split(',')) {
  const tag = aspect.replace(':', 'x')
  const spec = {
    id: 'f36', frame: 45, aspect, layout: 'product-showcase',
    brand: { businessName: 'Smith & Sons Plumbing', headline: 'Same-day repairs you can trust', offer: '20% off this week', cta: 'Book online today' },
    settings: { durationInFrames: 150, audioTracks: [
      { id: 'm', url: '/__a/music.wav', name: 'music', kind: 'music', volume: 0.8, fadeIn: 0.5, fadeOut: 0.5, start: 0, trimStart: 0, muted: false, loop: true },
      { id: 'v', url: '/__a/vo.wav', name: 'voiceover', kind: 'voiceover', volume: 1, fadeIn: 0, fadeOut: 0, start: 1.0, trimStart: 0, length: 3, muted: false, fileDuration: 3 },
    ] },
  }
  const run = (report.runs[tag] = {})
  try {
    await evalAsync(d, 'await window.__fxMount(args[0])', spec)
    const st = await evalAsync(d, 'return await window.__fxCapture(args[0])', spec)
    if (!st.ok) throw new Error('still: ' + st.error)
    fs.writeFileSync(`${outDir}/still-${tag}.png`, Buffer.from(st.png, 'base64'))
    run.still = { width: st.width, height: st.height }
  } catch (e) { run.stillError = String(e.message ?? e).slice(0, 400) }
  if (process.env.STILL_ONLY) { console.log(kind, aspect, 'still only', JSON.stringify(run)); continue }
  try {
    const r = await evalAsync(d, 'return await window.__fxExportVideo(args[0])', { ...spec, frame: undefined })
    if (!r.ok) { run.export = { ok: false, reason: r.reason, error: r.error } } else {
      const f = `${outDir}/export-${tag}.${r.ext}`
      fs.writeFileSync(f, Buffer.from(r.b64, 'base64'))
      run.export = { ok: true, ext: r.ext, ms: r.ms, frames: r.frames, fps: r.fps, size: `${r.w}x${r.h}`, bytes: fs.statSync(f).size }
      try { execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-f', 'null', '-']); run.export.decode = 'ok' } catch (e) { run.export.decode = 'error: ' + String(e.stderr ?? e.message).slice(0, 200) }
    }
  } catch (e) { run.exportError = String(e.message ?? e).slice(0, 400) }
  console.log(kind, aspect, JSON.stringify(run).slice(0, 500))
}
fs.writeFileSync(`${outDir}/report.json`, JSON.stringify(report, null, 1))
await B.close()
