// Usage: PORT=<vite port> CHROMIUM_PATH=... node outline-probe.mjs <outDir> [id,id]
import { chromium } from 'playwright'
import fs from 'node:fs'
const [outDir, ids] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const only = ids ? ids.split(',') : null
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 600 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${process.env.PORT ?? 5391}/blurprobe.html${process.env.K ? '?k=' + process.env.K : ''}`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const list = await page.evaluate(() => window.__ids)
for (const p of list.filter((x) => !only || only.includes(x.id))) {
  await page.evaluate((id) => window.__mount(id), p.id)
  await page.locator('#probe').screenshot({ path: `${outDir}/${p.id}-preview.png` })
  const r = await page.evaluate((id) => window.__export(id), p.id)
  if (!r.ok) { console.log(p.id, 'EXPORT FAILED', r.error); continue }
  fs.writeFileSync(`${outDir}/${p.id}-export.png`, Buffer.from(r.png, 'base64'))
  console.log(p.id, 'ok')
}
fs.writeFileSync(`${outDir}/ids.json`, JSON.stringify(list, null, 1))
await browser.close()
