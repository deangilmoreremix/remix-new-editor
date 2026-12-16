// Usage: PORT=<vite port> CHROMIUM_PATH=... node typo.mjs <outDir>
// Real-Chromium verification of the text typography controls: for each case the PRODUCTION composition is drawn in the live Player (preview)
// and rendered through the production export-still path (@remotion/web-renderer). Geometry is read from (a) the layout engine, (b) the preview DOM
// and (c) coloured pixels decoded from the exported PNG; see typo-verify.py for the assertions.
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'

const outDir = process.argv[2]
fs.mkdirSync(outDir, { recursive: true })
const HIDE = { businessName: { visible: false }, offer: { visible: false }, cta: { visible: false }, tagline: { visible: false }, logo: { visible: false }, productImage: { visible: false }, serviceImage: { visible: false } }
const HEAD = 'Reliable comfort for every home'
const MULTI = 'Reliable comfort for every home and every season of the year, installed by certified local technicians'
const h = (patch, text = HEAD) => ({ aspect: '16:9', brand: { businessName: '', headline: text }, layerPatch: { ...HIDE, headline: { color: '#ffffff', x: 0.5, y: 0.35, scale: 0.09, ...patch } } })
const cases = [
  { id: 'base', ...h({}) },
  { id: 'ls-pos', ...h({ typography: { letterSpacing: 0.15 } }) },
  { id: 'ls-neg', ...h({ typography: { letterSpacing: -0.04 } }) },
  { id: 'outline', ...h({ typography: { outline: { color: '#ff0000', width: 0.06 } } }) },
  { id: 'shadow', ...h({ typography: { shadow: { color: '#00ff00', distance: 0.12, softness: 0 } } }) },
  { id: 'bg-single', ...h({ typography: { background: { color: '#0000ff', opacity: 1, padding: 0.4, radius: 0.35 } } }) },
  { id: 'bg-multi', ...h({ scale: 0.07, typography: { background: { color: '#0000ff', opacity: 1, padding: 0.4, radius: 0.35 } } }, MULTI) },
  { id: 'bg-multi-left', ...h({ scale: 0.07, textAlign: 'left', typography: { background: { color: '#0000ff', opacity: 1, padding: 0.4, radius: 0.35 } } }, MULTI) },
  { id: 'gradient', ...h({ typography: { gradient: { from: '#ff0000', to: '#0000ff', angle: 90 } } }) },
  { id: 'gradient-fx', ...h({ typography: { gradient: { from: '#ff0000', to: '#0000ff', angle: 90 }, shadow: { color: '#00ff00', distance: 0.12, softness: 0 } } }) },
  { id: 'gradient-multi', ...h({ scale: 0.07, typography: { gradient: { from: '#ff0000', to: '#0000ff', angle: 90 } } }, MULTI) },
  { id: 'opacity', ...h({ typography: { textOpacity: 0.4 } }) },
  { id: 'opacity-fx', ...h({ typography: { textOpacity: 0.7, shadow: { color: '#00ff00', distance: 0.12, softness: 0 } } }) },
  { id: 'gradient-outline', ...h({ typography: { gradient: { from: '#ffffff', to: '#ffff00', angle: 90 }, outline: { color: '#ff0000', width: 0.05 } } }) },
  { id: 'upper', ...h({ typography: { textCase: 'upper' } }) },
  { id: 'anchor-left', ...h({ x: 0.1, typography: { anchor: 'top-left' } }) },
  { id: 'anchor-right', ...h({ x: 0.9, typography: { anchor: 'top-right' } }) },
  { id: 'line-tight', ...h({ scale: 0.06, typography: { lineHeight: 0.9 } }, MULTI) },
  { id: 'line-loose', ...h({ scale: 0.06, typography: { lineHeight: 1.7 } }, MULTI) },
  { id: 'line-base', ...h({ scale: 0.06 }, MULTI) },
  { id: 'combo', ...h({ scale: 0.07, typography: { letterSpacing: 0.08, textCase: 'upper', outline: { color: '#ff0000', width: 0.04 }, background: { color: '#0000ff', opacity: 1, padding: 0.35, radius: 0.3 } } }, MULTI) },
]
const only = process.env.ONLY ? process.env.ONLY.split(',') : null
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 1800 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${process.env.PORT ?? 5199}/`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const report = []
for (const c of cases.filter((x) => !only || only.includes(x.id))) {
  await page.evaluate((cc) => window.__mount(cc), c)
  const m = await page.evaluate(() => {
    const player = [...document.querySelectorAll('#root div')].find((d) => d.getBoundingClientRect().width >= 900 && d.style.aspectRatio)
    const fr = player.getBoundingClientRect()
    const k = 1920 / fr.width // preview px -> composition px
    const rel = (r) => ({ left: (r.left - fr.left) * k, top: (r.top - fr.top) * k, right: (r.right - fr.left) * k, bottom: (r.bottom - fr.top) * k })
    // Drawn lines: the text range of each line row.
    const lines = [...player.querySelectorAll('[data-testid="text-line"]')].map((e) => { const rg = document.createRange(); rg.selectNodeContents(e); const r = rg.getBoundingClientRect(); return { ...rel(r), text: e.textContent, rowTop: rel(e.getBoundingClientRect()).top, rowBottom: rel(e.getBoundingClientRect()).bottom } })
    const bgPath = player.querySelector('[data-testid="text-background-svg"] path')
    const bg = bgPath ? rel(bgPath.getBoundingClientRect()) : null
    const layer = window.__lastProps.settings.layers.find((l) => l.id === 'headline')
    const text = window.__lastProps.brand.headline
    const box = window.__pr.toBox(layer, 1920, 1080, text)
    return { lines, bg, box, fontSize: box.fontSizePx }
  })
  await page.screenshot({ path: path.join(outDir, `${c.id}-preview.png`), clip: { x: 0, y: 0, width: 960, height: 540 } })
  const cap = await page.evaluate((cc) => window.__capture(cc), c)
  if (!cap.ok) { console.log(c.id, 'export FAILED', cap.error); continue }
  fs.writeFileSync(path.join(outDir, `${c.id}-export.png`), Buffer.from(cap.png, 'base64'))
  report.push({ id: c.id, typography: c.layerPatch.headline.typography ?? null, ...m, exportSize: [cap.width, cap.height] })
  console.log(c.id.padEnd(14), 'lines', m.lines.length, 'bg', m.bg ? 'yes' : '-', 'export', `${cap.width}x${cap.height}`)
}
fs.writeFileSync(path.join(outDir, 'typo-report.json'), JSON.stringify(report, null, 1))
await browser.close()
