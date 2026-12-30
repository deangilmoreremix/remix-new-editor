// slice final33: what actually lands on disk when a blob is downloaded through <a download="..."> with non-ASCII names, in real Chromium.
// usage: PORT= CHROMIUM_PATH= node q33-download.mjs <outdir> name1 name2 ...    (names are written EXACTLY as given to a.download)
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
const [outDir, ...names] = process.argv.slice(2)
fs.rmSync(outDir, { recursive: true, force: true }); fs.mkdirSync(outDir, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const ctx = await browser.newContext({ acceptDownloads: true })
const page = await ctx.newPage()
await page.goto(`http://localhost:${process.env.PORT}/`, { waitUntil: 'domcontentloaded' })
const rows = []
for (const name of names) {
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    page.evaluate((n) => { const b = new Blob([`payload for ${n}`], { type: 'video/mp4' }); const url = URL.createObjectURL(b); const a = document.createElement('a'); a.href = url; a.download = n; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000) }, name),
  ])
  const suggested = dl.suggestedFilename()
  const target = path.join(outDir, `${rows.length}__${suggested}`)
  await dl.saveAs(target)
  rows.push({ asked: name, suggested, onDisk: fs.readdirSync(outDir).filter((f) => f.startsWith(`${rows.length}__`)) })
}
console.log(JSON.stringify(rows, null, 1))
await browser.close()
