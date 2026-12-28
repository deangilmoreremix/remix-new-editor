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
const ASPECT = process.env.ASPECT ?? '16:9'
const h = (patch, text = HEAD) => ({ aspect: ASPECT, brand: { businessName: '', headline: text }, layerPatch: { ...HIDE, headline: { color: '#ffffff', x: 0.5, y: 0.35, scale: 0.09, ...patch } } })
const cases = [
  { id: 'base', ...h({}) },
  { id: 'ls-short-base', ...h({ scale: 0.05, y: 0.12 }, 'Comfort') },
  { id: 'ls-short-neg', ...h({ scale: 0.05, y: 0.12, typography: { letterSpacing: -0.04 } }, 'Comfort') },
  { id: 'ls-pos', ...h({ typography: { letterSpacing: 0.15 } }) },
  { id: 'ls-neg', ...h({ typography: { letterSpacing: -0.04 } }) },
  { id: 'outline', ...h({ typography: { outline: { color: '#ff0000', width: 0.06 } } }) },
  { id: 'shadow', ...h({ y: 0.1, typography: { shadow: { color: '#00ff00', distance: 0.12, softness: 0 } } }) },
  { id: 'bg-single', ...h({ typography: { background: { color: '#0000ff', opacity: 1, padding: 0.4, radius: 0.35 } } }) },
  { id: 'bg-multi', ...h({ scale: 0.07, typography: { background: { color: '#0000ff', opacity: 1, padding: 0.4, radius: 0.35 } } }, MULTI) },
  { id: 'bg-multi-left', ...h({ scale: 0.07, textAlign: 'left', typography: { background: { color: '#0000ff', opacity: 1, padding: 0.4, radius: 0.35 } } }, MULTI) },
  { id: 'gradient', ...h({ typography: { gradient: { from: '#ff0000', to: '#0000ff', angle: 90 } } }) },
  { id: 'gradient-fx', ...h({ typography: { gradient: { from: '#ff0000', to: '#0000ff', angle: 90 }, shadow: { color: '#00ff00', distance: 0.12, softness: 0 } } }) },
  { id: 'gradient-multi', ...h({ scale: 0.07, typography: { gradient: { from: '#ff0000', to: '#0000ff', angle: 90 } } }, MULTI) },
  { id: 'opacity', ...h({ y: 0.1, typography: { textOpacity: 0.4 } }) },
  { id: 'opacity-fx', ...h({ y: 0.1, typography: { textOpacity: 0.7, shadow: { color: '#00ff00', distance: 0.12, softness: 0 } } }) },
  { id: 'gradient-outline', ...h({ typography: { gradient: { from: '#ffffff', to: '#ffff00', angle: 90 }, outline: { color: '#ff0000', width: 0.05 } } }) },
  { id: 'upper', ...h({ typography: { textCase: 'upper' } }) },
  { id: 'anchor-left', ...h({ x: 0.1, typography: { anchor: 'top-left' } }) },
  { id: 'anchor-right', ...h({ x: 0.9, typography: { anchor: 'top-right' } }) },
  { id: 'line-tight', ...h({ scale: 0.06, typography: { lineHeight: 0.9 } }, MULTI) },
  { id: 'line-loose', ...h({ scale: 0.06, typography: { lineHeight: 1.7 } }, MULTI) },
  { id: 'line-base', ...h({ scale: 0.06 }, MULTI) },
  { id: 'combo', ...h({ scale: 0.07, typography: { letterSpacing: 0.08, textCase: 'upper', outline: { color: '#ff0000', width: 0.04 }, background: { color: '#0000ff', opacity: 1, padding: 0.35, radius: 0.3 } } }, MULTI) },
]
const CTA_TEXT = ['16:9', '21:9'].includes(ASPECT) ? 'Book your visit today' : 'Book now' // one line, so the letter-spacing / ring / shadow checks measure a single row
const ctaPatch = (patch, text = CTA_TEXT) => ({ aspect: ASPECT, layout: 'special-offer', layerId: 'cta', kind: 'cta', brand: { businessName: '', headline: '', cta: text }, layerPatch: { ...HIDE, cta: { visible: true, color: '#22c55e', x: 0.5, y: 0.3, scale: 0.06, ...patch } } })
cases.push(
  { id: 'opacity-outline', ...h({ y: 0.1, typography: { textOpacity: 0.5, outline: { color: '#ff0000', width: 0.05 } } }) },
  { id: 'opacity-shadow-ring', ...h({ y: 0.1, typography: { textOpacity: 0.5, outline: { color: '#ff0000', width: 0.04 }, shadow: { color: '#00ff00', distance: 0.1, softness: 0 } } }) },
  { id: 'gradient-opacity-outline', ...h({ y: 0.1, typography: { textOpacity: 0.5, gradient: { from: '#ffffff', to: '#ffff00', angle: 90 }, outline: { color: '#ff0000', width: 0.05 } } }) },
  { id: 'cta-base', ...ctaPatch({}) },
  { id: 'cta-ls', ...ctaPatch({ typography: { letterSpacing: 0.12 } }) },
  { id: 'cta-outline', ...ctaPatch({ typography: { outline: { color: '#ff0000', width: 0.04 } } }) },
  { id: 'cta-shadow', ...ctaPatch({ typography: { shadow: { color: '#0000ff', distance: 0.1, softness: 0 } } }) },
  { id: 'cta-opacity', ...ctaPatch({ typography: { textOpacity: 0.4 } }) },
  { id: 'cta-combo', ...ctaPatch({ typography: { letterSpacing: 0.08, textCase: 'upper', lineHeight: 1.3, textOpacity: 0.7, outline: { color: '#ff0000', width: 0.035 } } }) },
)
const only = process.env.ONLY ? process.env.ONLY.split(',') : null
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 1800 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${process.env.PORT ?? 5199}/`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const report = []
for (const c of cases.filter((x) => !only || only.includes(x.id))) {
  await page.evaluate((cc) => window.__mount(cc), c)
  const m = await page.evaluate((cid) => {
    const player = [...document.querySelectorAll('#root div')].find((d) => d.getBoundingClientRect().width >= 900 && d.style.aspectRatio)
    const fr = player.getBoundingClientRect()
    const k = window.__lastProps.settings.width / fr.width // preview px -> composition px
    const rel = (r) => ({ left: (r.left - fr.left) * k, top: (r.top - fr.top) * k, right: (r.right - fr.left) * k, bottom: (r.bottom - fr.top) * k })
    // Drawn lines: the text range of each line row.
    const lines = [...player.querySelectorAll('[data-testid="text-line"]')].map((e) => { const rg = document.createRange(); rg.selectNodeContents(e); const r = rg.getBoundingClientRect(); return { ...rel(r), text: e.textContent, rowTop: rel(e.getBoundingClientRect()).top, rowBottom: rel(e.getBoundingClientRect()).bottom } })
    const bgPath = player.querySelector('[data-testid="text-background-svg"] path')
    const bg = bgPath ? rel(bgPath.getBoundingClientRect()) : null
    const layer = window.__lastProps.settings.layers.find((l) => l.id === cid.layerId)
    const text = window.__lastProps.brand[cid.kind]
    const box = window.__pr.toBox(layer, window.__lastProps.settings.width, window.__lastProps.settings.height, text)
    const pillEl = lines.length && cid.kind === 'cta' ? player.querySelector('[data-testid="text-line"]').closest('span') : null
    return { lines, bg, box, fontSize: box.fontSizePx, pill: pillEl ? rel(pillEl.getBoundingClientRect()) : null }
  }, { layerId: c.layerId ?? 'headline', kind: c.kind ?? 'headline' })
  const pv = await page.evaluate(() => { const p = [...document.querySelectorAll('#root div')].find((d) => d.getBoundingClientRect().width >= 900 && d.style.aspectRatio).getBoundingClientRect(); return { w: p.width, h: p.height, comp: [window.__lastProps.settings.width, window.__lastProps.settings.height] } })
  await page.screenshot({ path: path.join(outDir, `${c.id}-preview.png`), clip: { x: 0, y: 0, width: Math.round(pv.w), height: Math.round(pv.h) } })
  const cap = await page.evaluate((cc) => window.__capture(cc), c)
  if (!cap.ok) { console.log(c.id, 'export FAILED', cap.error); continue }
  fs.writeFileSync(path.join(outDir, `${c.id}-export.png`), Buffer.from(cap.png, 'base64'))
  report.push({ id: c.id, aspect: ASPECT, comp: pv.comp, previewPx: [pv.w, pv.h], typography: (c.layerPatch[c.kind ?? 'headline'] ?? {}).typography ?? null, ...m, exportSize: [cap.width, cap.height] })
  console.log(c.id.padEnd(14), 'lines', m.lines.length, 'bg', m.bg ? 'yes' : '-', 'export', `${cap.width}x${cap.height}`)
}
fs.writeFileSync(path.join(outDir, 'typo-report.json'), JSON.stringify(report, null, 1))
await browser.close()
