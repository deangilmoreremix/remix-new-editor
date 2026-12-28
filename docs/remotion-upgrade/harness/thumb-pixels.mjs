// Usage: PORT=5322 CHROMIUM_PATH=/opt/pw-browsers/chromium node thumb-pixels.mjs <outDir> [--count 30|all] [--slot overlay]
// Gallery thumbnail PIXEL check (slice designs2), not just DOM: mounts the real DesignGallery (window.__auditGallery), then for an evenly spread
// sample of designs screenshots the thumbnail box (still frame), hovers the card and screenshots twice more (the hover preview plays).
// Per design it records: still frame non-blank (luminance std-dev, distinct colours, share of pixels away from the placeholder #06090d),
// and animated-preview works (hover frame A vs B differ, hover frame differs from the still).
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import fs from 'node:fs'
import path from 'node:path'
const argv = process.argv.slice(2)
const outDir = argv[0]; fs.mkdirSync(outDir, { recursive: true })
const opt = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : d }
const COUNT_ARG = opt('count', 30), slot = opt('slot', 'overlay')
const PORT = process.env.PORT ?? 5312
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 1000, height: 900 } })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const g = await page.evaluate((s) => window.__auditGallery(s), slot)
const labels = await page.evaluate(() => [...document.querySelectorAll('button[aria-label]')].map((b) => b.getAttribute('aria-label')).filter((l) => !/^none/i.test(l)))
const COUNT = COUNT_ARG === 'all' ? labels.length : Number(COUNT_ARG) // --count all checks EVERY card
const step = labels.length / COUNT
const sample = Array.from({ length: COUNT }, (_, i) => labels[Math.floor(i * step)])
const stats = (png) => {
  const d = png.data; let sum = 0, sum2 = 0, n = 0, away = 0; const colors = new Set()
  for (let k = 0; k < d.length; k += 4) {
    const l = 0.299 * d[k] + 0.587 * d[k + 1] + 0.114 * d[k + 2]
    sum += l; sum2 += l * l; n++
    colors.add(((d[k] >> 3) << 10) | ((d[k + 1] >> 3) << 5) | (d[k + 2] >> 3))
    if (Math.abs(d[k] - 6) + Math.abs(d[k + 1] - 9) + Math.abs(d[k + 2] - 13) > 24) away++
  }
  const mean = sum / n
  return { lumaStd: +Math.sqrt(Math.max(0, sum2 / n - mean * mean)).toFixed(2), colors: colors.size, awayPct: +((away / n) * 100).toFixed(1) }
}
const differ = (a, b) => {
  let c = 0
  for (let k = 0; k < a.data.length; k += 4) if (Math.abs(a.data[k] - b.data[k]) + Math.abs(a.data[k + 1] - b.data[k + 1]) + Math.abs(a.data[k + 2] - b.data[k + 2]) > 40) c++
  return +((c / (a.data.length / 4)) * 100).toFixed(2)
}
const rows = []
for (const name of sample) {
  const id = name
  const card = page.locator(`button[aria-label="${name.replace(/"/g, '\\"')}"]`).first()
  const box = card.locator('span[style*="aspect-ratio"]').first()
  await card.scrollIntoViewIfNeeded()
  await page.mouse.move(2, 2)
  await page.waitForTimeout(700)
  const still = PNG.sync.read(await box.screenshot())
  const bb = await box.boundingBox()
  await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2)
  await page.waitForTimeout(350)
  const a = PNG.sync.read(await box.screenshot())
  await page.waitForTimeout(600)
  const b = PNG.sync.read(await box.screenshot())
  await page.mouse.move(2, 2)
  const st = stats(still)
  const row = { id, name, still: st, nonBlank: st.lumaStd > 3 && st.colors > 8 && st.awayPct > 3, hoverVsStillPct: differ(still, a), hoverAvsBPct: differ(a, b) }
  row.animates = row.hoverAvsBPct > 0.05 || row.hoverVsStillPct > 0.05
  rows.push(row)
  if (!row.nonBlank || !row.animates) fs.writeFileSync(path.join(outDir, `thumb-${id}-still.png`), PNG.sync.write(still))
  console.log(id.padEnd(34), JSON.stringify(st), 'hover-vs-still', row.hoverVsStillPct, 'hoverA-vs-B', row.hoverAvsBPct)
}
const summary = { slot, galleryCards: g.shown, galleryThumbFailsDom: g.results.filter((r) => r.thumb.length).length, sampled: rows.length, nonBlank: rows.filter((r) => r.nonBlank).length, animates: rows.filter((r) => r.animates).length, blank: rows.filter((r) => !r.nonBlank).map((r) => r.id), notAnimating: rows.filter((r) => !r.animates).map((r) => r.id) }
fs.writeFileSync(path.join(outDir, 'thumb-pixels.json'), JSON.stringify({ summary, rows }, null, 1))
console.log(JSON.stringify(summary))
await browser.close()
