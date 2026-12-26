// Usage: node designcollision.mjs <out.json> -- real Chromium: mounts designs in the production Player, measures text rects, runs the product's design-collision check.
import { chromium } from 'playwright'
import fs from 'node:fs'
const BASE = process.env.BASE ?? 'http://127.0.0.1:5321'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1100, height: 800 } })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`${BASE}/docs/remotion-upgrade/harness/quality.html`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const designs = await page.evaluate(() => window.__designList())
const want = designs.filter((d) => d.role === 'overlay' && ['lower-third', 'animated-headline', 'promo-cta'].includes(d.category)).slice(0, 12)
const out = []
for (const d of want) {
  for (const hl of [{ x: 0.5, y: 0.5 }, { x: 0.5, y: 0.5, far: true }, null]) {
    const spot = hl ? { x: hl.x, y: hl.far ? 0.08 : hl.y } : null
    const r = await page.evaluate((a) => window.__designCollision(a), { id: d.id, headline: spot, frame: 45 })
    out.push({ design: d.id, category: d.category, headline: spot, ...r })
    console.log(d.id.padEnd(34), JSON.stringify(spot).padEnd(24), 'items', r.items?.length, 'collisions', r.collisions, r.issues?.[0]?.message?.slice(0, 110) ?? '')
  }
}
fs.writeFileSync(process.argv[2], JSON.stringify(out, null, 1))
await browser.close()
