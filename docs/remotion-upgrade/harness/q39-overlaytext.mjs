// slice final39: a REAL overlay text layer (headline) with low opacity and a text-shadow through the product composition: live Player preview vs export still, six ratios, fix on / off.
// usage: PORT= CHROMIUM_PATH= node q39-overlaytext.mjs [outDir]
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import fs from 'node:fs'
const outDir = process.argv[2]
if (outDir) fs.mkdirSync(outDir, { recursive: true })
const HIDE = { businessName: { visible: false }, offer: { visible: false }, cta: { visible: false }, tagline: { visible: false }, logo: { visible: false }, productImage: { visible: false }, serviceImage: { visible: false } }
const hd = (typography, extra = {}) => ({ headline: { color: '#ffffff', x: 0.5, y: 0.45, scale: 0.12, visible: true, typography, ...extra }, ...HIDE })
const cases = {
  'textOpacity.5+shadow-soft': hd({ textOpacity: 0.5, shadow: { color: '#000000', distance: 0.05, softness: 0.4 } }),
  'textOpacity.5+shadow-hard': hd({ textOpacity: 0.5, shadow: { color: '#00ff00', distance: 0.1, softness: 0 } }),
  'layerOpacity.5+shadow': hd({ shadow: { color: '#000000', distance: 0.05, softness: 0.4 } }, { opacity: 0.5 }),
  'textOpacity.3+shadow-blur': hd({ textOpacity: 0.3, shadow: { color: '#ff0000', distance: 0.06, softness: 0.8 } }),
  'opaque+shadow(control)': hd({ shadow: { color: '#000000', distance: 0.05, softness: 0.4 } }),
}
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 2700, height: 2100 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${process.env.PORT}/`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
for (const aspect of ['16:9', '9:16', '1:1', '4:5', '4:3', '21:9']) {
  const row = []
  for (const [name, layerPatch] of Object.entries(cases)) {
    const c = { id: name, aspect, playerWidth: { '16:9': 1920, '9:16': 1080, '1:1': 1080, '4:5': 1080, '4:3': 1440, '21:9': 2520 }[aspect], frame: 90, brand: { businessName: '', headline: 'Smith & Sons Plumbing' }, layerPatch }
    await page.evaluate((cc) => window.__mount(cc), c)
    await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(600)
    const m = await page.evaluate(() => { const p = [...document.querySelectorAll('#root div')].find((d) => d.style.aspectRatio); const r = p.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height } })
    const pbuf = await page.screenshot({ clip: { x: m.x, y: m.y, width: m.w, height: m.h } })
    const res = {}
    for (const fix of [false, true]) {
      await page.evaluate((f) => window.__tsFix(f), fix)
      const cap = await page.evaluate((cc) => window.__capture(cc), c)
      if (!cap.ok) { res[fix] = 'ERR'; continue }
      const p = PNG.sync.read(pbuf), e = PNG.sync.read(Buffer.from(cap.png, 'base64'))
      if (p.width !== e.width || p.height !== e.height) { res[fix] = `size ${p.width}x${p.height} vs ${e.width}x${e.height}`; continue }
      let diff = 0; for (let k = 0; k < p.data.length; k += 4) if (Math.abs(p.data[k] - e.data[k]) + Math.abs(p.data[k + 1] - e.data[k + 1]) + Math.abs(p.data[k + 2] - e.data[k + 2]) > 40) diff++
      res[fix] = +(100 * diff / (p.width * p.height)).toFixed(3)
      if (outDir && aspect === '16:9' && fix && /textOpacity.5\+shadow-soft/.test(name)) { fs.writeFileSync(`${outDir}/${name}-169-preview.png`, pbuf); fs.writeFileSync(`${outDir}/${name}-169-export.png`, Buffer.from(cap.png, 'base64')) }
    }
    row.push(`${name}: off ${res[false]} on ${res[true]}`)
  }
  await page.evaluate(() => window.__tsFix(true))
  console.log(aspect.padEnd(5), row.join(' | '))
}
await browser.close()
