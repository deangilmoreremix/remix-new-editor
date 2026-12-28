// Usage: PORT=.. node secondpass.mjs <in.mp4> <out.mp4> — re-renders a finished MP4 through the timeline runner (the library-animation pass).
import { chromium } from 'playwright'
import fs from 'node:fs'
const [inp, out] = process.argv.slice(2)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 1800 } })
await page.goto(`http://localhost:${process.env.PORT ?? 5199}/`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const b64 = fs.readFileSync(inp).toString('base64')
const r = await page.evaluate(([b, c]) => window.__secondPass(b, c), [b64, { id: 'x', aspect: '16:9', brand: {} }])
if (!r.ok) console.log('FAILED', r.error); else { fs.writeFileSync(out, Buffer.from(r.b64, 'base64')); console.log('ok', out) }
await browser.close()
