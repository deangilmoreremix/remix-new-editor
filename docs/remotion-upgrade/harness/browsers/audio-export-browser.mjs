// Usage: PORT=5341 node browsers/audio-export-browser.mjs <firefox|webkit> <outDir>   (the audio dir must be served at /__a/ by the harness: symlink harness/__a)
// Exports the live-audio settings (music loop + fades + voiceover + ducking) through exportPersonalizedVideo IN THE GIVEN BROWSER and writes export.mp4;
// analyze-live-audio.py can then be pointed at a dir that has gains.json + export.mp4.
import fs from 'node:fs'
import { openBrowser, evalAsync } from './driver.mjs'
const [kind, outDir] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const spec = JSON.parse(fs.readFileSync(new URL('../../evidence/browsers/live-audio/spec.json', import.meta.url), 'utf8'))
const B = await openBrowser(kind)
const d = B.driver
await d.manage().setTimeouts({ script: 900000, pageLoad: 180000 })
await d.get(`http://127.0.0.1:${process.env.PORT ?? 5341}/browsers.html`)
for (let i = 0; i < 240 && !(await d.executeScript('return window.__ready === true && window.__probeReady === true')); i++) await new Promise((r) => setTimeout(r, 500))
fs.writeFileSync(`${outDir}/gains.json`, JSON.stringify(await d.executeScript('return window.__gains(arguments[0])', spec)))
const r = await evalAsync(d, 'return await window.__fxExportVideo(args[0])', { ...spec, frame: undefined })
if (r.ok) fs.writeFileSync(`${outDir}/export.mp4`, Buffer.from(r.b64, 'base64'))
console.log(kind, JSON.stringify({ ...r, b64: undefined }))
await B.close()
