// slice final33: the product's own batch name function + downloadWebExportBlob in real Chromium; reports the browser's saved name and the file on disk.
// usage: PORT= CHROMIUM_PATH= node q33-download-real.mjs <outdir>
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
const outDir = process.argv[2]
fs.rmSync(outDir, { recursive: true, force: true }); fs.mkdirSync(outDir, { recursive: true })
const labels = ['مطعم الأصالة', '北京烤鸭店', 'Café Münchën', 'مطعم الأصالة', 'Smith & Sons Plumbing']
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const ctx = await browser.newContext({ acceptDownloads: true })
const page = await ctx.newPage()
await page.goto(`http://localhost:${process.env.PORT}/`, { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.__ready === true)
const names = await page.evaluate((l) => window.__q33Names(l, 'mp4'), labels)
const rows = []
for (let i = 0; i < names.length; i++) {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.evaluate((n) => window.__q33Download(n), names[i])])
  const suggested = dl.suggestedFilename()
  await dl.saveAs(path.join(outDir, suggested))
  rows.push({ label: labels[i], passedToAdownload: names[i], savedByChromium: suggested })
}
console.log(JSON.stringify(rows, null, 1))
console.log('on disk:', fs.readdirSync(outDir).sort().join(' | '))
console.log('distinct files:', new Set(rows.map((r) => r.savedByChromium)).size, 'of', rows.length)
await browser.close()
