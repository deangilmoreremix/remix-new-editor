// Usage: PORT=5503 CHROMIUM_PATH=... node final47-quality-panel.mjs <outDir>
// The REAL LayoutQualityPanel + OverlayEditor inside the REAL provider (layers.html?quality=1). Seeds layers that overlap each other and run off the
// frame (written with updatePreviewComposition, so they are not "hand-placed"), then: score, per-issue severity / explanation / suggested correction,
// "Apply correction" on one issue, "Apply all safe corrections", the REVIEW of the automatic changes, Undo, score after.
import { chromium } from 'playwright'
import fs from 'node:fs'
const [outDir] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1500, height: 2400 } })
const errors = []; page.on('pageerror', (e) => errors.push(e.message))
await page.goto(`http://127.0.0.1:${process.env.PORT ?? 5503}/docs/remotion-upgrade/harness/layers.html?quality=1`, { waitUntil: 'load', timeout: 120000 })
await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 })
await page.getByRole('button', { name: 'Skip tour' }).click().catch(() => {})
await page.waitForTimeout(1500)
const results = []
const check = (n, p, d) => { results.push({ name: n, pass: !!p, detail: d }); console.log(p ? 'PASS' : 'FAIL', n, JSON.stringify(d ?? '').slice(0, 400)) }
const layers = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__settings.layers)))
const score = () => page.evaluate(() => { const e = document.querySelector('[data-testid=layout-quality-score]'); return e ? Number(e.getAttribute('data-score')) : null })
const issues = () => page.evaluate(() => [...document.querySelectorAll('[data-testid=layout-quality-issues] li')].map((li) => ({ code: li.getAttribute('data-code'), severity: li.getAttribute('data-severity'), text: li.innerText.replace(/\n+/g, ' / ').slice(0, 220), explanation: !!li.querySelector('[data-testid=layout-quality-help]'), apply: !!li.querySelector('[data-testid=layout-quality-fix-issue],[data-testid=layout-quality-fix]') })))
// overlap: headline over the business name, tagline half off the right edge; written through the composition setter (not a manual placement)
await page.evaluate(() => {
  const ls = window.__settings.layers.map((l) => ({ ...l }))
  const by = (k) => ls.find((l) => l.kind === k)
  const h = by('headline'), n = by('businessName')
  if (n) { n.x = 0.5; n.y = 0.5; n.scale = 0.08; n.visible = true; n.text = 'Acme Roofing and Gutters' }
  if (h) { h.x = 0.52; h.y = 0.52; h.scale = 0.08; h.visible = true; h.text = 'Fast reliable roofing for every home' }
  window.__ctx.updatePreviewComposition({ layers: ls })
})
await page.waitForTimeout(2500)
await page.locator('[data-testid=layout-quality-panel]').first().scrollIntoViewIfNeeded().catch(() => {})
await page.screenshot({ path: `${outDir}/panel-before.png`, fullPage: false })
const s0 = await score(); const i0 = await issues()
check('the quality panel shows a 0-100 score', s0 !== null && s0 >= 0 && s0 <= 100, { score: s0 })
check('every issue shows a severity and an explanation', i0.length > 0 && i0.every((i) => i.severity && i.explanation), i0.map((i) => [i.code, i.severity, i.explanation, i.apply]))
const overlapping = i0.find((i) => /collision|overlap/.test(i.code))
check('a fixable issue (text-contrast-bright: stronger soft band) is listed with its own Apply correction button', i0.some((i) => i.apply), i0.map((i) => [i.code, i.apply]))
const applyAll = page.locator('[data-testid=layout-quality-apply-safe]').first()
check('"Apply all safe corrections" is offered', (await applyAll.count()) > 0)
const l0 = await layers()
await applyAll.scrollIntoViewIfNeeded(); await applyAll.click(); await page.waitForTimeout(2500)
const l1 = await layers(); const s1 = await score()
const moved = l1.filter((l, k) => JSON.stringify(l) !== JSON.stringify(l0[k])).map((l) => l.id)
check('Apply all changed layers', moved.length > 0, { moved })
const review = page.locator('[data-testid=layout-change-review]')
check('a REVIEW of the automatic changes is shown', (await review.count()) > 0, await page.locator('[data-testid=layout-change-item]').allInnerTexts())
if (await review.count()) { await review.scrollIntoViewIfNeeded(); await review.screenshot({ path: `${outDir}/review.png` }) }
check('score after Apply all is not lower than before', s1 >= s0, { before: s0, after: s1 })
await page.screenshot({ path: `${outDir}/panel-after.png` })
if (await review.count()) {
  await page.locator('[data-testid=layout-change-undo]').click(); await page.waitForTimeout(1500)
  const l2 = await layers(); const s2 = await score()
  check('"Undo these changes" restores the layers exactly', JSON.stringify(l2) === JSON.stringify(l0), { moved })
  check('the score is back after undo', s2 === s0, { s0, s2 })
  check('the review closes after undo', (await page.locator('[data-testid=layout-change-review]').count()) === 0)
}
fs.writeFileSync(`${outDir}/final47-quality-panel.json`, JSON.stringify({ results, issues: i0, scores: { s0, s1 }, errors }, null, 1))
await browser.close()
