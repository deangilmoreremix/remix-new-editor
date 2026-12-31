// Usage: PORT=5173 node batchprefs.mjs <outDir> '<prefs json>' [n]  - a real batch of n videos with the saved export prefs; writes the files with the extension the batch reports.
import { chromium } from 'playwright'
import fs from 'node:fs'
const [outDir, prefsJson, n = '3'] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 1800 } })
await page.goto(`http://localhost:${process.env.PORT ?? 5173}/`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const r = await page.evaluate(([p, k]) => window.__batchPrefs({ n: k, prefs: p }), [JSON.parse(prefsJson), Number(n)])
const tag = Buffer.from(prefsJson).toString('hex').slice(0, 8)
r.files.forEach((f, i) => { if (f.b64) { fs.writeFileSync(`${outDir}/batch-${process.argv[3] ? '' : ''}${tag}-${i + 1}.${f.extension}`, Buffer.from(f.b64, 'base64')); f.b64 = undefined } })
console.log(prefsJson, JSON.stringify(r))
await browser.close()
