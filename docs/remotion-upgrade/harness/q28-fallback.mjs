// slice final28: does the masonry canvas path take the card, or fall back (and why)? usage: PORT= CHROMIUM_PATH= node q28-fallback.mjs <id> [aspect]
import { chromium } from 'playwright'
const id = process.argv[2] ?? 'rve-masonry-gallery', aspect = process.argv[3] ?? '16:9'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 2000, height: 1200 } })
await page.goto(`http://localhost:${process.env.PORT}/`, { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.__ready === true)
const info = await page.evaluate((c) => window.__cmpInfo(c), { id, aspect })
await page.setViewportSize({ width: Math.max(2000, info.width + 40), height: Math.max(1200, info.height + 40) })
for (const [label, setup] of [['svg pics', ''], ['raster pics', 'raster'], ['no pics', 'nopic']]) {
  await page.evaluate((s) => { if (s === 'raster') window.__useRasterFixtures(true); if (s === 'nopic') window.__noFixtures() }, setup)
  for (const data of ['short', 'medium', 'long']) {
    await page.evaluate(() => { window.__mu = [] })
    const r = await page.evaluate((c) => window.__cmpCapture(c), { id, aspect, data, frame: 20 })
    console.log(label.padEnd(12), data.padEnd(7), r.ok ? 'ok' : r.error, 'fallback reasons:', JSON.stringify(await page.evaluate(() => window.__mu)))
  }
  await page.evaluate(() => { window.__useRasterFixtures?.(false) })
}
await browser.close()
