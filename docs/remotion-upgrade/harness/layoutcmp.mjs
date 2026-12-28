// Usage: PORT=5325 CHROMIUM_PATH=/opt/pw-browsers/chromium node layoutcmp.mjs <out.json>
import { chromium } from 'playwright'
import fs from 'node:fs'
const out = process.argv[2]
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 800 } })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${process.env.PORT ?? 5325}/layoutcmp.html`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 })
const data = await page.evaluate(() => window.__cmp)
fs.writeFileSync(out, JSON.stringify({ chromium: browser.version(), cases: data }, null, 1))
console.log('cases', data.length, 'chromium', browser.version())
await browser.close()
