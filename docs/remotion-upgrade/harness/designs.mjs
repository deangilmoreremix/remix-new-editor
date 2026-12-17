// Usage: PORT=5302 CHROMIUM_PATH=/opt/pw-browsers/chromium node designs.mjs <outDir> [category]
// Every registered design of a category (default `transition`) drawn as an opening scene at its mid-point, preview vs export still.
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import fs from 'node:fs'
import path from 'node:path'
const [outDir, category = 'transition'] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 1960, height: 1120 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
await page.goto(`http://localhost:${process.env.PORT ?? 5302}/motion.html`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const designs = await page.evaluate((c) => window.__designs(c), category)
console.log(category, 'designs', designs.length)
const out = []
for (const d of designs) {
  const base = { text: 'Same-day repairs you can trust', layer: { animation: 'none' }, durationInFrames: 60, intro: d.id }
  const row = { id: d.id, role: d.role, frames: {} }
  for (const [label, frac] of [['start', 0.02], ['mid', 0.5], ['end', 0.95]]) {
    try {
      const dims = await page.evaluate((c) => window.__mount(c), { ...base, frame: 0 })
      const introLen = dims.frames - 60
      const frame = Math.max(0, Math.min(introLen - 1, Math.round(introLen * frac)))
      const dims2 = await page.evaluate((c) => window.__mount(c), { ...base, frame })
      const p = PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: dims2.width, height: dims2.height } }))
      const r = await page.evaluate((c) => window.__capture(c), { ...base, frame })
      if (!r.ok) { row.frames[label] = { error: r.error }; continue }
      const e = PNG.sync.read(Buffer.from(r.png, 'base64'))
      let diff = 0, nonBg = 0
      for (let i = 0; i < Math.min(p.data.length, e.data.length); i += 4) {
        if (Math.abs(p.data[i] - e.data[i]) + Math.abs(p.data[i + 1] - e.data[i + 1]) + Math.abs(p.data[i + 2] - e.data[i + 2]) > 40) diff++
        if (p.data[i] + p.data[i + 1] + p.data[i + 2] > 120) nonBg++
      }
      row.frames[label] = { frame, introLen, previewVsExportDiffPx: diff, brightPx: nonBg, totalPx: p.width * p.height }
      if (label === 'mid') { fs.writeFileSync(path.join(outDir, `d-${d.id}-mid-preview.png`), PNG.sync.write(p)); fs.writeFileSync(path.join(outDir, `d-${d.id}-mid-export.png`), Buffer.from(r.png, 'base64')) }
    } catch (err) { row.frames[label] = { error: String(err).slice(0, 160) } }
  }
  out.push(row)
  const m = row.frames.mid
  console.log(d.id.padEnd(34), m?.error ? 'ERROR ' + m.error : `mid diff=${m?.previewVsExportDiffPx} bright=${m?.brightPx}`)
  fs.writeFileSync(path.join(outDir, `designs-${category}-report.json`), JSON.stringify({ errors, out }, null, 2))
}
await browser.close()
