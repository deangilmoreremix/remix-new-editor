// Usage: PORT=<vite port> CHROMIUM_PATH=... node strokecheck.mjs <outDir>
// True-stroke outline (OutlineStrokeUnderlay): production composition in the live Player vs the export-still path, for solid and gradient text.
// Writes <id>-preview.png / <id>-export.png and report.json (DOM facts); stroke-verify.py measures them.
import { chromium } from 'playwright'
import fs from 'node:fs'
const [outDir] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const HIDE = { businessName: { visible: false }, offer: { visible: false }, cta: { visible: false }, tagline: { visible: false }, logo: { visible: false }, productImage: { visible: false }, serviceImage: { visible: false } }
const SHARP = 'WKYVXZ AXNMe'
const MULTI = 'Reliable comfort for every home and every season of the year'
const RED = { color: '#ff0000', width: 0.08 }
const h = (id, patch, text = SHARP) => ({ id, aspect: '16:9', frame: 90, brand: { businessName: '', headline: text }, layerPatch: { ...HIDE, headline: { color: '#ffffff', x: 0.5, y: 0.4, scale: 0.12, animation: 'none', ...patch } } })
const GRAD = { from: '#ffffff', to: '#ffff00', angle: 90 }
const cases = [
  h('solid-svg', { typography: { outline: RED } }),
  h('solid-thick', { typography: { outline: { color: '#ff0000', width: 0.15 } } }),
  h('solid-wordmode-ring', { animation: 'slide-up', typography: { outline: RED } }),
  h('grad-svg', { typography: { gradient: GRAD, outline: RED } }),
  h('grad-thick', { typography: { gradient: GRAD, outline: { color: '#ff0000', width: 0.15 } } }),
  h('grad-multi-left', { scale: 0.08, textAlign: 'left', x: 0.5, typography: { gradient: GRAD, outline: { color: '#ff0000', width: 0.06 } } }, MULTI),
  h('solid-multi-center', { scale: 0.08, typography: { outline: { color: '#ff0000', width: 0.06 } } }, MULTI),
  h('solid-shadow', { typography: { outline: RED, shadow: { color: '#00ff00', distance: 0.12, softness: 0 } } }),
  h('grad-shadow', { typography: { gradient: GRAD, outline: RED, shadow: { color: '#00ff00', distance: 0.12, softness: 0 } } }),
  h('solid-opacity', { typography: { textOpacity: 0.5, outline: RED } }),
  h('grad-opacity', { typography: { textOpacity: 0.5, gradient: GRAD, outline: RED } }),
  h('solid-rot', { rotation: 8, typography: { outline: RED } }),
  h('solid-spacing', { typography: { letterSpacing: 0.12, outline: RED } }),
  h('solid-upper-lower', { typography: { textCase: 'lower', outline: RED } }, 'WKYVXZ AXNMe'),
]
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 1200 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${process.env.PORT ?? 5333}/`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const report = []
for (const c of cases) {
  await page.evaluate((cc) => window.__mount(cc), c)
  await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(900)
  const m = await page.evaluate(() => {
    const player = [...document.querySelectorAll('#root div')].find((d) => d.getBoundingClientRect().width >= 900 && d.style.aspectRatio)
    const fr = player.getBoundingClientRect()
    const line = player.querySelector('[data-testid="text-line"]')
    const under = player.querySelector('[data-testid="text-outline-underlay"]')
    return { x: fr.left, y: fr.top, w: fr.width, h: fr.height, fontPx: line ? parseFloat(getComputedStyle(line).fontSize) : null, underlay: under ? under.getAttribute('data-outline-kind') ?? 'ring' : null, svgTexts: under ? under.querySelectorAll('svg text').length : 0 }
  })
  await page.screenshot({ path: `${outDir}/${c.id}-preview.png`, clip: { x: m.x, y: m.y, width: m.w, height: m.h } })
  const cap = await page.evaluate((cc) => window.__capture(cc), c)
  if (!cap.ok) { console.log(c.id, 'export FAILED', cap.error); continue }
  fs.writeFileSync(`${outDir}/${c.id}-export.png`, Buffer.from(cap.png, 'base64'))
  report.push({ id: c.id, ...m, exportSize: [cap.width, cap.height], outline: c.layerPatch.headline.typography?.outline ?? null })
  console.log(c.id.padEnd(20), 'underlay', m.underlay, 'svgTexts', m.svgTexts, 'fontPx', m.fontPx)
}
fs.writeFileSync(`${outDir}/report.json`, JSON.stringify(report, null, 1))
await browser.close()
