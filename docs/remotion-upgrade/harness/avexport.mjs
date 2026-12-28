// Usage: PORT=5304 CHROMIUM_PATH=... node avexport.mjs <outDir> <casesFile.json> [audioDir] [caseId,...]
// Exports real MP4s through exportPersonalizedVideo for the cases in the JSON file. Files in audioDir are served at /__a/<name>
// (same origin as the harness) so a case can reference audio as { url: '/__a/music.wav' }.
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
const [outDir, casesFile, audioDir, ids] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const all = JSON.parse(fs.readFileSync(casesFile, 'utf8'))
const want = ids ? ids.split(',') : all.map((c) => c.id)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined, args: ['--autoplay-policy=no-user-gesture-required'] })
const page = await browser.newPage({ viewport: { width: 1000, height: 1800 } })
page.on('console', (m) => { if (process.env.DEBUG_CONSOLE) console.log('console', m.type(), m.text().slice(0, 300)) })
page.on('pageerror', (e) => console.log('pageerror', e.message))
if (audioDir) await page.route('**/__a/**', (route) => {
  const f = path.join(audioDir, decodeURIComponent(new URL(route.request().url()).pathname.replace('/__a/', '')))
  if (!fs.existsSync(f)) return route.fulfill({ status: 404 })
  const ext = path.extname(f).slice(1)
  return route.fulfill({ status: 200, body: fs.readFileSync(f), headers: { 'content-type': ext === 'wav' ? 'audio/wav' : ext === 'mp4' ? 'video/mp4' : 'audio/mpeg', 'access-control-allow-origin': '*', 'accept-ranges': 'none' } })
})
await page.goto(`http://localhost:${process.env.PORT ?? 5199}/`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
for (const c of all.filter((x) => want.includes(x.id))) {
  const r = await page.evaluate((cc) => window.__exportVideo(cc), c)
  if (!r.ok) { console.log(c.id, 'FAILED', r.reason, r.error, r.ms + 'ms'); continue }
  const f = `${outDir}/${c.id}.${r.ext}`
  fs.writeFileSync(f, Buffer.from(r.b64, 'base64'))
  console.log(c.id, JSON.stringify({ ...r, b64: undefined }), f)
}
await browser.close()
