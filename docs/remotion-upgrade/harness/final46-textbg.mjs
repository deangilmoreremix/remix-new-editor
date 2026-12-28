// Usage: PORT=5502 CHROMIUM_PATH=/opt/pw-browsers/chromium node final46-textbg.mjs <outDir>
// Multiline rounded text background (@remotion/rounded-text-box): preview (Player) vs frame decoded from the REAL exported MP4 at 3 aspects.
import { chromium } from 'playwright'
import fs from 'node:fs'
const [outDir] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const hide = { businessName: { visible: false }, offer: { visible: false }, cta: { visible: false }, tagline: { visible: false }, logo: { visible: false }, productImage: { visible: false }, serviceImage: { visible: false } }
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1000, height: 1200 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('pageerror', e.message.slice(0, 200)))
await page.goto(`http://localhost:${process.env.PORT ?? 5502}/fx.html`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const report = []
for (const aspect of ['16:9', '9:16', '1:1']) {
  const scale = aspect === '9:16' ? 0.05 : 0.065
  const mk = (bg) => ({ aspect, brand: { businessName: '', headline: 'Reliable comfort for every home and every season of the year, installed by certified local technicians' }, settings: { fps: 30 },
    layerPatch: { ...hide, headline: { color: '#ffffff', x: 0.5, y: 0.45, scale, ...(bg ? { typography: { background: { color: '#ff00ff', opacity: 0.85, padding: 0.35, radius: 0.4 } } } : {}) } } })
  const r = await page.evaluate((s) => window.__fxExportVideo(s), mk(true))
  if (!r.ok) { console.log(aspect, 'EXPORT FAILED', r.error); report.push({ aspect, error: r.error }); continue }
  const tag = aspect.replace(':', 'x')
  fs.writeFileSync(`${outDir}/textbg-${tag}.${r.ext}`, Buffer.from(r.b64, 'base64'))
  const f = 45
  for (const [label, bg] of [['with', true], ['without', false]]) {
    await page.evaluate((s) => window.__fxMount(s), { ...mk(bg), frame: f })
    await page.locator('#stage').screenshot({ path: `${outDir}/textbg-${tag}-f${f}-preview-${label}.png` })
  }
  const lines = await page.evaluate(() => document.querySelector('[data-testid="text-background-svg"]') ? 1 : 0)
  report.push({ aspect, tag, ext: r.ext, frames: [f], backgroundSvgInPreview: lines })
  console.log(aspect, r.ms + 'ms', 'bg svg in preview:', lines)
}
fs.writeFileSync(`${outDir}/final46-lottie-report.json`, JSON.stringify(report, null, 1))
await browser.close()
