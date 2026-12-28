// Usage: PORT=5351 CHROMIUM_PATH=... node final1fx.mjs <outDir> <fixture.mp4> <name> '<look json>' [frame]
// Preview: screenshot of the paused Player at <frame>. Export: real MP4 of the same project, frame <frame> decoded with ffmpeg. analysis in final1fx-analyze.py.
import { chromium } from 'playwright'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
const [outDir, fixture, name, lookJson, frameArg] = process.argv.slice(2)
const frame = Number(frameArg ?? 15)
fs.mkdirSync(outDir, { recursive: true })
const PORT = process.env.PORT ?? 5351
const url = `http://127.0.0.1:${PORT}/fixtures/${fixture}`
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined, args: ['--autoplay-policy=no-user-gesture-required'] })
const page = await browser.newPage({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('pageerror', e.message.slice(0, 200)))
await page.goto(`http://127.0.0.1:${PORT}/final1fx.html`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const look = JSON.parse(lookJson)
await page.evaluate((c) => window.__mount(c), { videoUrl: url, look, frame })
await page.locator('#stage > div').first().screenshot({ path: `${outDir}/${name}-preview.png` })
const r = await page.evaluate((c) => window.__export(c), { videoUrl: url, look })
if (!r.ok) { console.log(name, 'EXPORT FAILED', r.reason, r.error); process.exit(1) }
fs.writeFileSync(`${outDir}/${name}.${r.ext}`, Buffer.from(r.b64, 'base64'))
execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', `${outDir}/${name}.${r.ext}`, '-vf', `select=eq(n\\,${frame})`, '-frames:v', '1', `${outDir}/${name}-export.png`])
console.log(name, JSON.stringify({ ...r, b64: undefined }))
await browser.close()
