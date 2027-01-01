// Usage: PORT=5453 node browsers/audio-export-speech.mjs <outDir> <audioDir> <variant: mix|music|voice>
// Exports (production exportPersonalizedVideo) a 12 s project with a real-music loop (4 s file) and eSpeak speech, and dumps the product's per-frame gains.
// analyze-export-speech.py compares the exported audio to an independent expectation computed from the spec.
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
const [outDir, audioDir, variant = 'mix'] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const tracks = []
if (variant !== 'voice') tracks.push({ id: 'm', url: '/__a/music.wav', name: 'music', kind: 'music', volume: 0.8, fadeIn: 1.5, fadeOut: 1.5, start: 0, trimStart: 0, muted: false, loop: true })
if (variant !== 'music') tracks.push({ id: 'v', url: '/__a/vo.wav', name: 'voiceover', kind: 'voiceover', volume: 1, fadeIn: 0.5, fadeOut: 1.0, start: 3.0, trimStart: 0, length: 6.0, muted: false, fileDuration: 9.1 })
const spec = { id: 'sp', frame: 0, aspect: process.env.ASPECT ?? '16:9', settings: { durationInFrames: 360, audioDuck: variant === 'mix' ? { enabled: true, level: 0.3, attack: 0.3, release: 0.6 } : { enabled: false, level: 0.3, attack: 0.3, release: 0.6 }, audioTracks: tracks } }
fs.writeFileSync(`${outDir}/spec.json`, JSON.stringify(spec, null, 1))
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium', headless: process.env.HEADED ? false : true, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 900, height: 700 } })
page.on('pageerror', (e) => console.log('pageerror', e.message.slice(0, 200)))
await page.route('**/__a/**', (route) => {
  const f = path.join(audioDir, decodeURIComponent(new URL(route.request().url()).pathname.replace('/__a/', '')))
  return route.fulfill({ status: 200, body: fs.readFileSync(f), headers: { 'content-type': 'audio/wav', 'access-control-allow-origin': '*', 'accept-ranges': 'none' } })
})
await page.goto(`http://127.0.0.1:${process.env.PORT ?? 5453}/browsers.html`, { waitUntil: 'load' })
await page.waitForFunction(() => window.__ready === true && window.__probeReady === true, null, { timeout: 180000 })
fs.writeFileSync(`${outDir}/gains.json`, JSON.stringify(await page.evaluate((s) => window.__gains(s), spec)))
const t0 = Date.now()
const r = await page.evaluate((s) => window.__fxExportVideo({ ...s, frame: undefined }), spec)
if (r.ok) fs.writeFileSync(`${outDir}/export.mp4`, Buffer.from(r.b64, 'base64'))
console.log('export', JSON.stringify({ ...r, b64: undefined }), 'ms', Date.now() - t0)
await browser.close()
