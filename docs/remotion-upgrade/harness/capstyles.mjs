// Usage: PORT=.. CHROMIUM_PATH=.. node capstyles.mjs <outDir> [presetId,...]
// For every caption preset: what the live preview draws (caption-line DOM rect, in export pixels) vs what the production export-still draws
// (pixel difference between the frame with and without captions). Writes <outDir>/capstyles.json plus the PNG pairs for python analysis.
import { chromium } from 'playwright'
import fs from 'node:fs'
const [outDir, ids] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 1800 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${process.env.PORT ?? 5199}/`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const presets = ids ? ids.split(',') : await page.evaluate(() => window.__capPresetIds)
const TEXT = 'We fix heating and cooling the same day you call us'
const base = { aspect: '16:9', brand: { businessName: '', headline: '', offer: '', cta: '' }, frame: 90 }
const cues = [{ id: 'c1', start: 0, end: 6, text: TEXT }]
const save = (name, b64) => fs.writeFileSync(`${outDir}/${name}.png`, Buffer.from(b64, 'base64'))
const none = await page.evaluate((c) => window.__capture(c), { ...base, id: 'none' })
save('capstyles-none-export', none.png)
const report = []
for (const preset of presets) {
  const c = { ...base, id: preset, capPreset: preset, capCues: cues }
  await page.evaluate((cc) => window.__mount(cc), c)
  const m = await page.evaluate(() => {
    const player = [...document.querySelectorAll('#root div')].find((d) => d.getBoundingClientRect().width >= 900 && d.style.aspectRatio)
    const fr = player.getBoundingClientRect()
    const line = player.querySelector('[data-testid="caption-line"]')
    if (!line) return null
    const r = line.getBoundingClientRect()
    const words = [...line.querySelectorAll('[data-testid="caption-word"]')].map((w) => ({ t: w.textContent, active: w.dataset.active, color: getComputedStyle(w).color }))
    const cs = getComputedStyle(line)
    return { frameW: fr.width, rect: { left: r.left - fr.left, top: r.top - fr.top, right: r.right - fr.left, bottom: r.bottom - fr.top }, fontSize: cs.fontSize, font: cs.fontFamily.slice(0, 40), words }
  })
  const cap = await page.evaluate((cc) => window.__capture(cc), c)
  if (!m || !cap.ok) { report.push({ id: preset, error: !m ? 'no caption-line in preview' : cap.error }); console.log(preset, 'FAILED'); continue }
  save(`capstyles-${preset}-export`, cap.png)
  report.push({ id: preset, scale: cap.width / m.frameW, rect: m.rect, fontSize: m.fontSize, font: m.font, words: m.words })
  console.log(preset.padEnd(28), m.fontSize, 'ok')
}
fs.writeFileSync(`${outDir}/capstyles.json`, JSON.stringify(report, null, 1))
await browser.close()
