// Usage: PORT=5331 CHROMIUM_PATH=/opt/pw-browsers/chromium node export2/lottie.mjs <outDir> <lottieDir> [name,name]
// Third-party Lottie files through the product: live preview (Player + @remotion/lottie, SVG) vs the export path
// (captureCompositionFrame = @remotion/web-renderer) at two moments each; writes preview/export PNGs and lottie-report.json.
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
const [outDir, dir, names] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const noText = { productImage: { visible: false }, headline: { visible: false }, businessName: { visible: false }, cta: { visible: false }, tagline: { visible: false }, offer: { visible: false }, logo: { visible: false } }
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json') && (!names || names.split(',').includes(f.replace('.json', ''))))
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1000, height: 1200 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('pageerror', e.message.slice(0, 200)))
await page.goto(`http://localhost:${process.env.PORT ?? 5331}/fx.html`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const report = []
for (const f of files) {
  const name = f.replace('.json', '')
  const data = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))
  const secs = (data.op - data.ip) / data.fr
  const val = await page.evaluate((d) => window.__validateLottie?.(d), data).catch(() => null)
  for (const frac of [0.3, 0.7]) {
    const frame = Math.max(1, Math.min(140, Math.round(secs * frac * 30)))
    const spec = { id: `${name}-${frac}`, frame, layerPatch: noText, settings: { lotties: [{ id: 'l1', name, data, visible: true, x: 0.5, y: 0.5, width: 0.5, rotation: 0, opacity: 1, speed: 1, loop: true, startFrame: 0, animation: 'none' }] } }
    await page.evaluate((s) => window.__fxMount(s), spec)
    await page.locator('#stage').screenshot({ path: `${outDir}/${name}-${frac}-preview.png` })
    const r = await page.evaluate((s) => window.__fxCapture(s), spec)
    if (!r.ok) { console.log(name, frac, 'EXPORT FAILED', r.error); report.push({ name, frac, frame, exportError: r.error }); continue }
    fs.writeFileSync(`${outDir}/${name}-${frac}-export.png`, Buffer.from(r.png, 'base64'))
    report.push({ name, frac, frame })
    console.log(name, frac, 'frame', frame, 'ok')
  }
}
fs.writeFileSync(`${outDir}/lottie-report.json`, JSON.stringify(report, null, 1))
await browser.close()
