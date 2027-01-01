// Usage: PORT=5503 CHROMIUM_PATH=... node final47-snap.mjs <outDir>   (needs the repo vite serving /docs/remotion-upgrade/harness/layers.html)
// Real mouse drag on the REAL OverlayEditor (inside the real provider): snapping to the frame centre, to another layer's centre, and the Alt bypass.
import { chromium } from 'playwright'
import fs from 'node:fs'
const [outDir] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1500, height: 1400 } })
const errors = []; page.on('pageerror', (e) => errors.push(e.message))
await page.goto(`http://127.0.0.1:${process.env.PORT ?? 5503}/docs/remotion-upgrade/harness/layers.html`, { waitUntil: 'load', timeout: 120000 })
await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 })
await page.getByRole('button', { name: 'Skip tour' }).click().catch(() => {})
await page.waitForTimeout(1200)
const results = []
const check = (n, p, d) => { results.push({ name: n, pass: !!p, detail: d }); console.log(p ? 'PASS' : 'FAIL', n, JSON.stringify(d ?? '')) }
const layer = (id) => page.evaluate((i) => JSON.parse(JSON.stringify(window.__settings.layers.find((l) => l.id === i))), id)
const set = (id, patch) => page.evaluate(([i, p]) => window.__ctx.updatePreviewLayer(i, p), [id, patch])
const stageW = await page.evaluate(() => { const e = document.querySelector('[aria-label="Move Headline"]'); let p = e; while (p && !(p.style && p.style.aspectRatio)) p = p.parentElement; return p.getBoundingClientRect().width })
async function dragBy(dxPx, { alt = false } = {}) {
  const b = await page.locator('[aria-label="Move Headline"]').first().boundingBox()
  const x0 = b.x + b.width / 2, y0 = b.y + b.height / 2
  await page.mouse.move(x0, y0); await page.mouse.down(); if (alt) await page.keyboard.down('Alt')
  await page.mouse.move(x0 + dxPx, y0, { steps: 8 })
  const guides = await page.locator('[data-testid="snap-guide-x"]').count()
  await page.mouse.up(); if (alt) await page.keyboard.up('Alt'); await page.waitForTimeout(400)
  return guides
}
// text layers are centred on x: put the headline at 0.46, centre-anchored, and drag it 0.04 - 3px/stage to the right
await set('headline', { x: 0.46, y: 0.4, textAlign: 'center', typography: undefined })
await page.waitForTimeout(500)
const g1 = await dragBy(0.04 * stageW - 3)
const h1 = await layer('headline')
check('snap to the frame centre: a vertical guide is drawn and x lands on 0.5000 (raw pointer would be 0.4951)', g1 > 0 && Math.abs(h1.x - 0.5) < 0.0006, { guides: g1, x: h1.x })
await set('headline', { x: 0.46 }); await page.waitForTimeout(400)
const g2 = await dragBy(0.04 * stageW - 3, { alt: true })
const h2 = await layer('headline')
check('Alt bypasses snapping: no guide, x is the raw pointer position (0.495 +-0.002)', g2 === 0 && Math.abs(h2.x - 0.4951) < 0.002, { guides: g2, x: h2.x })
await set('headline', { x: 0.62, y: 0.4 }); await set('businessName', { x: 0.7, y: 0.68, textAlign: 'center' }); await page.waitForTimeout(500)
const g3 = await dragBy(0.08 * stageW - 3)
const h3 = await layer('headline')
check("snap to another layer's centre (business name at 0.70): guide + x lands on 0.7000", g3 > 0 && Math.abs(h3.x - 0.7) < 0.0006, { guides: g3, x: h3.x })
await page.screenshot({ path: `${outDir}/snap-final.png` })
fs.writeFileSync(`${outDir}/final47-snap.json`, JSON.stringify({ results, errors }, null, 1))
await browser.close()
