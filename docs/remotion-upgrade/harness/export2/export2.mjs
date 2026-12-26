// Usage: PORT=5331 CHROMIUM_PATH=/opt/pw-browsers/chromium node export2.mjs <outDir> <specs.json> <mediaDir> [id,id]
// Runs each spec through window.__run (production exportPersonalizedVideo) in real Chromium; files in mediaDir are served at /__v/<name>.
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
const [outDir, specsFile, mediaDir, ids] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const all = JSON.parse(fs.readFileSync(specsFile, 'utf8'))
const want = ids ? ids.split(',') : all.map((c) => c.id)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] })
const page = await browser.newPage({ viewport: { width: 1000, height: 900 } })
page.on('console', (m) => { if (process.env.DEBUG_CONSOLE) console.log('console', m.type(), m.text().slice(0, 300)) })
page.on('pageerror', (e) => console.log('pageerror', e.message))
if (mediaDir) await page.route('**/__v/**', (route) => {
  const f = path.join(mediaDir, decodeURIComponent(new URL(route.request().url()).pathname.replace('/__v/', '')))
  if (!fs.existsSync(f)) return route.fulfill({ status: 404 })
  const ext = path.extname(f).slice(1)
  const type = { mp4: 'video/mp4', wav: 'audio/wav', png: 'image/png', json: 'application/json' }[ext] ?? 'application/octet-stream'
  return route.fulfill({ status: 200, body: fs.readFileSync(f), headers: { 'content-type': type, 'access-control-allow-origin': '*', 'accept-ranges': 'none' } })
})
await page.goto(`http://localhost:${process.env.PORT ?? 5331}/export2/export2.html`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 })
for (const c of all.filter((x) => want.includes(x.id))) {
  const r = await page.evaluate((cc) => window.__run(cc), c)
  if (!r.ok) { console.log(c.id, 'FAILED', r.reason, r.error, r.ms + 'ms'); continue }
  const f = `${outDir}/${c.id}.${r.ext}`
  fs.writeFileSync(f, Buffer.from(r.b64, 'base64'))
  console.log(c.id, JSON.stringify({ ...r, b64: undefined }), f)
}
await browser.close()
