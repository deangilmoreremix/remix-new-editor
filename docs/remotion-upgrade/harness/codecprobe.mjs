// Usage: PORT=5173 node codecprobe.mjs <outJson>  - prints the renderer's and the raw WebCodecs capability matrix for this Chromium.
import { chromium } from 'playwright'
import fs from 'node:fs'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage()
await page.goto(`http://localhost:${process.env.PORT ?? 5173}/`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const r = await page.evaluate(() => window.__capMatrix())
if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(r, null, 2))
console.log(JSON.stringify(r, null, 1))
await browser.close()
