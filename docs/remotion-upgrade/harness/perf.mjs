// Measures the shared text layout engine in a real browser. Usage: node perf.mjs   (dev server on :5199)
import { chromium } from 'playwright'
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const p = await b.newPage()
await p.goto(`http://localhost:${process.env.PORT ?? 5199}/`, { waitUntil: 'networkidle' })
await p.waitForFunction(() => window.__ready)
const r = await p.evaluate(() => {
  const TL = window.__tl, PR = window.__pr
  const mk = (n) => Array.from({ length: n }, (_, i) => `Business ${i} International Heating Ventilation and Air Conditioning Contractors`)
  const layer = PR.createLayer('headline')
  const time = (fn) => { const t = performance.now(); fn(); return +(performance.now() - t).toFixed(2) }
  const texts = mk(200)
  TL.invalidateTextLayoutCache()
  const cold = time(() => texts.forEach((t) => PR.layerTextLayout({ ...layer, text: t }, 1920, 1080)))
  const warm = time(() => texts.forEach((t) => PR.layerTextLayout({ ...layer, text: t }, 1920, 1080)))
  const per60fps = time(() => { for (let f = 0; f < 300; f += 1) PR.toBox({ ...layer, text: texts[0] }, 1920, 1080) })
  return { texts: texts.length, coldTotalMs: cold, coldPerLayoutMs: +(cold / texts.length).toFixed(3), warmTotalMs: warm, warmPerLayoutMs: +(warm / texts.length).toFixed(4), cachedToBox300CallsMs: per60fps }
})
console.log(JSON.stringify(r, null, 2))
await b.close()
