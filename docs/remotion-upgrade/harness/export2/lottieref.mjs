import { chromium } from 'playwright'
import fs from 'node:fs'
const [outDir, file, frame, renderer] = process.argv.slice(2)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 520, height: 520 } })
await page.goto(`http://localhost:${process.env.PORT ?? 5331}/export2/lottieref.html`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
await page.evaluate(([d, r, f]) => window.__ref(d, r, f), [JSON.parse(fs.readFileSync(file, 'utf8')), renderer ?? 'svg', Number(frame)])
await page.locator('#a').screenshot({ path: outDir })
await browser.close()
