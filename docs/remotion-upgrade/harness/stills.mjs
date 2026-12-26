import { chromium } from 'playwright'
import fs from 'node:fs'
const [OUT] = process.argv.slice(2); fs.mkdirSync(OUT, { recursive: true })
const BASE = process.env.BASE ?? 'http://127.0.0.1:5321'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 800 } })
await page.goto(`${BASE}/docs/remotion-upgrade/harness/quality.html`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const r = await page.evaluate((u) => window.__stills({ videoUrl: u }), `${BASE}/docs/remotion-upgrade/harness/fixtures/quality-busy.mp4`)
for (const [k, ext] of [['png', 'png'], ['jpeg', 'jpg'], ['thumb', 'png']]) fs.writeFileSync(`${OUT}/still.${k === 'thumb' ? 'thumb' : 'full'}.${ext}`, Buffer.from(r[k], 'base64'))
console.log(JSON.stringify({ size: r.size, jpegType: r.jpegType, thumbSize: r.thumbSize }))
await browser.close()
