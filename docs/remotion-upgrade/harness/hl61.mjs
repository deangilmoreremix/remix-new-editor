// Usage: PORT=5313 CHROMIUM_PATH=... node hl61.mjs cases.json  -> prints the engine result per case in real Chromium.
import { chromium } from 'playwright'
import fs from 'node:fs'
const cases = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1000, height: 800 } })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.route('**/*', (r) => (/^(127\.0\.0\.1|localhost)$/.test(new URL(r.request().url()).hostname) ? r.continue() : r.abort()))
await page.goto(`http://127.0.0.1:${process.env.PORT ?? 5313}/docs/remotion-upgrade/harness/hl61.html`, { waitUntil: 'load', timeout: 180000 })
await page.waitForFunction(() => window.__ready === true, null, { timeout: 180000 })
await page.evaluate(() => document.fonts.ready)
const out = await page.evaluate((c) => window.__run(c), cases)
for (const o of out) console.log(JSON.stringify(o))
await browser.close()
