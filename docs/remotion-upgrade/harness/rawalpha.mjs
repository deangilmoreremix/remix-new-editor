// Usage: PORT=5173 node rawalpha.mjs <outDir>  - calls renderMediaOnWeb directly (no export-engine guard) with transparent:true for each codec/container pair.
import { chromium } from 'playwright'
import fs from 'node:fs'
const outDir = process.argv[2]
fs.mkdirSync(outDir, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage()
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${process.env.PORT ?? 5173}/`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const out = {}
for (const [container, codec] of [['webm', 'vp9'], ['webm', 'vp8'], ['mkv', 'vp9'], ['mkv', 'vp8'], ['mp4', 'vp9'], ['mov', 'vp9'], ['mp4', 'h264'], ['mp4', 'h265'], ['mp4', 'av1'], ['webm', 'av1'], ['mkv', 'av1']]) {
  const r = await page.evaluate(([c, k]) => window.__rawAlpha({ id: 'a', aspect: '16:9', brand: { businessName: 'Alpha Test', headline: 'Transparent', offer: '', cta: '' } }, c, k), [container, codec])
  const { b64, ...rest } = r
  out[`${container}-${codec}`] = rest
  if (r.ok) fs.writeFileSync(`${outDir}/raw-${container}-${codec}.${container}`, Buffer.from(b64, 'base64'))
  console.log(container, codec, JSON.stringify(rest))
}
fs.writeFileSync(`${outDir}/raw-alpha-results.json`, JSON.stringify(out, null, 2))
await browser.close()
