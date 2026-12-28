import { chromium } from 'playwright'
import fs from 'node:fs'
const out = process.argv[2]
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage()
page.on('pageerror', (e) => console.log('pageerror', e.message))
page.on('console', (m) => { if (m.type() === 'error') console.log('console.error', m.text().slice(0, 200)) })
await page.goto(`http://localhost:${process.env.PORT}/exp.html`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const b64 = await page.evaluate(() => window.__probe())
fs.writeFileSync(out, Buffer.from(b64, 'base64'))
await browser.close()
